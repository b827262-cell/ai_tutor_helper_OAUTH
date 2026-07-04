/**
 * 智能問答 Streaming SSE 端點
 * 複用 tutorRouter ask 的搜尋邏輯，但改用 invokeLLMStream 串流輸出
 * 讓 AI 回答邊生成邊傳給前端，體感等待時間從 15 秒縮短到 1-2 秒
 */
import { Request, Response } from "express";
import { eq, and, like, asc, sql } from "drizzle-orm";
import { getDb, deductUserCredits } from "./db";
import { invokeLLMStream } from "./_core/llm-providers";
import {
  smartBookChapters,
  smartBookUnitQA,
  smartBookSavedMessages,
  tutorChatSessions,
  tutorChatMessages,
  pageAiResponseCache,
  tutorSubjectBooks,
} from "../drizzle/schema";

// 從書本 pageIndex 提取頁面內容
function extractPageContent(
  extractedText: string,
  pageIndex: Array<{ page: number; startChar: number; endChar: number }>,
  pages: number[]
): { content: string; pages: number[] } {
  let content = "";
  const foundPages: number[] = [];
  for (const p of pages) {
    const pi = pageIndex.find((x) => x.page === p);
    if (pi) {
      const text = extractedText.slice(pi.startChar, pi.endChar).trim();
      if (text) {
        content += `\n\n【第 ${p} 頁】\n${text.slice(0, 1500)}`;
        foundPages.push(p);
      }
    }
  }
  return { content, pages: foundPages };
}

export async function handleTutorChatStream(req: Request, res: Response) {
  // SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // Disable nginx/proxy buffering
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.flushHeaders(); // Flush headers immediately so Cloud Run doesn't buffer

  const send = (data: object) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
    if ((res as any).flush) (res as any).flush(); // compression middleware flush
  };

  try {
    const user = (req as any).user;
    if (!user) {
      send({ error: "Unauthorized" });
      res.end();
      return;
    }

    const { bookId, question, sessionId: inputSessionId, subjectId, imageUrls, history, chapterId, isFollowUp, answerMode, currentPage } = req.body;
    const isBriefMode = answerMode === "brief";

    if (!bookId || !question) {
      send({ error: "缺少必要欄位" });
      res.end();
      return;
    }

    const db = await getDb();
    if (!db) {
      send({ error: "資料庫連線失敗" });
      res.end();
      return;
    }

    const { smartBooks, examSetQuestions, examSets } = await import("../drizzle/schema");

    // 1. 取得書本資訊
    const [book] = await db.select().from(smartBooks).where(eq(smartBooks.id, bookId));
    if (!book) {
      send({ error: "書本不存在" });
      res.end();
      return;
    }

    const now = Date.now();

    // 2. 建立或取得 session
    let sessionId = inputSessionId;
    if (!sessionId) {
      const [newSession] = await db
        .insert(tutorChatSessions)
        .values({
          userId: user.id,
          subjectId: subjectId ?? null,
          smartBookId: bookId,
          title: question.slice(0, 100),
          messageCount: 0,
          createdAt: now,
          updatedAt: now,
        })
        .$returningId();
      sessionId = newSession.id;
    }

    // 3. 將 base64 data URL 上傳到 S3，取得公開 URL（Manus API 不接受 data URL）
    let normalizedImageUrls: string[] | null = null;
    if (imageUrls && imageUrls.length > 0) {
      const { storagePut } = await import("./storage.js");
      normalizedImageUrls = await Promise.all(
        imageUrls.map(async (url: string, idx: number) => {
          if (url.startsWith("data:")) {
            const base64Data = url.replace(/^data:[^;]+;base64,/, "");
            const mimeType = url.match(/data:([^;]+);/)?.[1] || "image/png";
            const ext = mimeType.split("/")[1] || "png";
            const buffer = Buffer.from(base64Data, "base64");
            const key = `chat-images/${user.id}/${now}-${idx}.${ext}`;
            const { url: s3Url } = await storagePut(key, buffer, mimeType);
            return s3Url;
          }
          return url; // 已是 https:// URL，直接使用
        })
      );
    }

    // 3. 儲存使用者訊息
    await db.insert(tutorChatMessages).values({
      sessionId,
      userId: user.id,
      role: "user",
      content: question,
      sources: null,
      imageUrls: normalizedImageUrls ?? null,
      createdAt: now,
    });

    // 先回傳 sessionId（讓前端知道 session）
    send({ type: "session", sessionId });

    // 4. 判斷是否為日常問候
    const casualPatterns = [
      /^(你好|您好|hi|hello|哈囉|嗨|早安|午安|晚安|謝謝|感謝|再見|掰掰|bye)/i,
      /^(老師好|你好嗎|最近好嗎|辛苦了|謝謝你|謝謝老師|感謝老師)$/,
      /^[\u4e00-\u9fa5a-zA-Z]{1,4}[好嗎啊呢吧！!？?。.]*$/, // 僅限 4 字以內的超短問候
    ];
    // 排除含有「知道」「了解」「介紹」「是誰」「老師」「作者」等詞的問題，不視為閒聊
    const notCasualKeywords = /知道|了解|介紹|是誰|老師|作者|什麼|如何|為什麼|怎麼|哪裡|幾|多少|請問|解釋|說明|比較|分析|考試|考題|法條|規定|定義|概念|原則/;
    const isCasual = casualPatterns.some((p) => p.test(question.trim())) && !notCasualKeywords.test(question);

    // 5. 精準搜尋書本內容
    let bookContent = "";
    let pageChapterNote = ""; // 頁碼章節對應提示，獨立存放避免被 bookContent 截斷
    const foundSources: Array<{
      bookId: number; bookTitle: string; page: number; snippet: string;
      type: "book" | "exam" | "chapter" | "unitqa" | "chapterqa";
      questionText?: string; options?: Array<{ label: string; text: string; isCorrect?: boolean }>;
      correctAnswer?: string; explanation?: string; answer?: string;
    }> = [];

    if (!isCasual && book.extractedText && book.pageIndex) {
      const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
      const extractedText = book.extractedText;

      // 本地斷詞提取關鍵字
      const q = question;
      // 支援多種頁碼格式：「第786頁」「786頁」「p786」「p.786」「786-788頁」「786到788頁」
      const pageHintMatches = q.match(/第\s*(\d+)\s*[頁pP]|(\d+)\s*[頁]|[pP]\.?\s*(\d+)/g) || [];
      // 跨頁查詢：「786-788頁」「786到788頁」「786~788頁」
      const rangeMatches = q.match(/(\d+)\s*[-到~]​?\s*(\d+)\s*頁/g) || [];
      const rangePages: number[] = [];
      for (const rm of rangeMatches) {
        const nums = rm.match(/\d+/g)?.map(Number) ?? [];
        if (nums.length === 2 && nums[1] > nums[0] && nums[1] - nums[0] <= 10) {
          for (let p = nums[0]; p <= nums[1]; p++) rangePages.push(p);
        }
      }
      const pageHints: number[] = [...new Set([
        ...pageHintMatches.map((m: string) => parseInt(m.replace(/[^\d]/g, ""))).filter((n: number) => !isNaN(n) && n > 0),
        ...rangePages,
      ])];
      if (pageHints.length === 0 && currentPage && Number(currentPage) > 0) {
        pageHints.push(Number(currentPage));
      }
      const rawTokens = q.split(/[\s，。？！、：；,\.?!;\(\)（）「」【】]/).filter((k: string) => k.length >= 2 && k.length <= 10);
      const keywords: string[] = [...new Set(rawTokens)].slice(0, 6);

      if (pageHints.length > 0) {
        // 優先讀取已解析的 Markdown（一鍵建庫結果），沒有才用原始文字
        const mdResults = await db
          .select({ page: pageAiResponseCache.page, response: pageAiResponseCache.response })
          .from(pageAiResponseCache)
          .where(and(
            eq(pageAiResponseCache.bookId, bookId),
            eq(pageAiResponseCache.questionType, 'page_markdown'),
          ));
        const mdMap = new Map(mdResults.map((r: any) => [r.page, r.response]));

        for (const p of pageHints) {
          if (mdMap.has(p)) {
            // 使用已解析的 Markdown（完整內容，不截斷）
            bookContent += `\n\n【第 ${p} 頁（已結構化）】\n${mdMap.get(p)}`;
            foundSources.push({ bookId: book.id, bookTitle: book.title, page: p, snippet: mdMap.get(p)!.slice(0, 200), type: "book" });
          }
        }
        // 對於沒有 MD 的頁面，使用原始文字
        const pagesWithoutMd = pageHints.filter(p => !mdMap.has(p));
        if (pagesWithoutMd.length > 0) {
          const { content, pages } = extractPageContent(extractedText, pageIndex, pagesWithoutMd);
          if (content) {
            bookContent += content;
            for (const p of pages) {
              foundSources.push({
                bookId: book.id, bookTitle: book.title, page: p,
                snippet: extractedText.slice(
                  pageIndex.find((pi) => pi.page === p)?.startChar ?? 0,
                  Math.min((pageIndex.find((pi) => pi.page === p)?.startChar ?? 0) + 200, pageIndex.find((pi) => pi.page === p)?.endChar ?? 0)
                ).trim(),
                type: "book",
              });
            }
          }
        }
        // 查詢頁碼對應的章節，獨立存放在 pageChapterNote 避免被 bookContent 截斷
        try {
          const allChapters = await db
            .select({ id: smartBookChapters.id, title: smartBookChapters.title, chapterNumber: smartBookChapters.chapterNumber, startPage: smartBookChapters.startPage, endPage: smartBookChapters.endPage })
            .from(smartBookChapters)
            .where(and(eq(smartBookChapters.bookId, bookId), eq(smartBookChapters.isEnabled, 1)));
          for (const p of pageHints) {
            const matchedCh = allChapters.find((ch: any) => ch.startPage <= p && ch.endPage >= p);
            if (matchedCh) {
              pageChapterNote += `\n\n❗❗【頁碼章節對應（絕對正確，不可更改）】第${p}頁屬於「${matchedCh.title}」（第${matchedCh.startPage}-${matchedCh.endPage}頁）。回答時必須使用此章節名稱，不可自行猜測或使用其他章節名稱。`;
            }
          }
        } catch { /* 章節查詢失敗不影響主要回答 */ }
      }

      if (keywords.length > 0 && pageIndex.length > 0) {
        // 優先從 MD 快取搜尋（已結構化的解題內容品質更好）
        let mdCacheMap: Map<number, string> = new Map();
        try {
          const allMdResults = await db
            .select({ page: pageAiResponseCache.page, response: pageAiResponseCache.response })
            .from(pageAiResponseCache)
            .where(and(
              eq(pageAiResponseCache.bookId, bookId),
              eq(pageAiResponseCache.questionType, 'page_markdown'),
            ));
          mdCacheMap = new Map(allMdResults.map((r: any) => [r.page, r.response]));
        } catch { /* MD 快取查詢失敗，fallback 到原始文字 */ }

        const matchedPages: Array<{ page: number; score: number; snippet: string; hasMd: boolean }> = [];
        for (const pageInfo of pageIndex) {
          const mdContent = mdCacheMap.get(pageInfo.page);
          // 優先用 MD 內容評分，沒有 MD 才用原始文字
          const pageText = mdContent ?? extractedText.slice(pageInfo.startChar, pageInfo.endChar);
          let score = 0;
          for (const kw of keywords) {
            if (pageText.includes(kw)) score++;
          }
          if (score > 0) {
            matchedPages.push({ page: pageInfo.page, score, snippet: pageText.slice(0, 300).trim(), hasMd: !!mdContent });
          }
        }
        matchedPages.sort((a, b) => b.score - a.score);
        const topPages = matchedPages.slice(0, 3);
        for (const mp of topPages) {
          if (!foundSources.find((s) => s.page === mp.page && s.type === "book")) {
            const mdContent = mdCacheMap.get(mp.page);
            if (mdContent) {
              // 使用已結構化的 MD 內容（完整，不截斷）
              bookContent += `\n\n【第 ${mp.page} 頁（已結構化）】\n${mdContent}`;
              foundSources.push({ bookId: book.id, bookTitle: book.title, page: mp.page, snippet: mdContent.slice(0, 200), type: "book" });
            } else {
              // Fallback：使用原始文字
              const { content } = extractPageContent(extractedText, pageIndex, [mp.page]);
              if (content) {
                bookContent += "\n\n" + content;
                foundSources.push({ bookId: book.id, bookTitle: book.title, page: mp.page, snippet: mp.snippet, type: "book" });
              }
            }
          }
        }
      }
    }

    // 5b. 跨書本 MD 搜尋（當 subjectId 存在時，搜尋該科目下所有書本的 MD 建庫內容）
    if (!isCasual && subjectId) {
      try {
        // 取得該科目下所有書本 ID（排除當前書本，避免重複）
        const subjectBookLinks = await db
          .select({ smartBookId: tutorSubjectBooks.smartBookId })
          .from(tutorSubjectBooks)
          .where(eq(tutorSubjectBooks.subjectId, subjectId));
        const otherBookIds = subjectBookLinks
          .map((r: any) => r.smartBookId)
          .filter((id: number) => id !== bookId);

        if (otherBookIds.length > 0) {
          // 提取關鍵字（複用上方邏輯）
          const rawTokens2 = question.split(/[\s，。？！、：；,\.?!;\(\)（）「」【】]/).filter((k: string) => k.length >= 2 && k.length <= 10);
          const keywords2: string[] = [...new Set(rawTokens2)].slice(0, 6);

          if (keywords2.length > 0) {
            // 批次查詢所有其他書本的 MD 內容（關鍵字全文匹配）
            const { smartBooks: smartBooksTable } = await import("../drizzle/schema");
            const crossMdResults = await db
              .select({
                bookId: pageAiResponseCache.bookId,
                page: pageAiResponseCache.page,
                response: pageAiResponseCache.response,
                bookTitle: smartBooksTable.title,
                bookAuthor: smartBooksTable.author,
              })
              .from(pageAiResponseCache)
              .leftJoin(smartBooksTable, eq(pageAiResponseCache.bookId, smartBooksTable.id))
              .where(
                and(
                  eq(pageAiResponseCache.questionType, 'page_markdown'),
                  sql`${pageAiResponseCache.bookId} IN (${otherBookIds.join(',')})`
                )
              );

            // 對每頁 MD 做關鍵字評分
            const scored: Array<{ bookId: number; bookTitle: string; page: number; response: string; score: number }> = [];
            for (const row of crossMdResults) {
              const md = row.response ?? '';
              let score = 0;
              for (const kw of keywords2) {
                if (md.includes(kw)) score++;
              }
              if (score > 0) {
                scored.push({ bookId: row.bookId!, bookTitle: row.bookTitle ?? '未知書本', page: row.page!, response: md, score });
              }
            }
            // 取最相關的前 3 頁（跨書本）
            scored.sort((a, b) => b.score - a.score);
            const topCross = scored.slice(0, 3);
            for (const item of topCross) {
              bookContent += `\n\n【${item.bookTitle} 第 ${item.page} 頁（跨書本 MD）】\n${item.response.slice(0, 1500)}`;
              foundSources.push({ bookId: item.bookId, bookTitle: item.bookTitle, page: item.page, snippet: item.response.slice(0, 200), type: 'book' });
            }
          }
        }
      } catch { /* 跨書本搜尋失敗不影響主要回答 */ }
    }

    // 5c. 全局 MD 共用搜尋（所有 mdSharedSearch=1 的書本，不限科目，六位助教都可搜尋）
    if (!isCasual) {
      try {
        const { smartBooks: smartBooksTable2 } = await import("../drizzle/schema");
        // 查詢所有開啟共用搜尋的書本（排除當前書本）
        const sharedBooks = await db
          .select({ id: smartBooksTable2.id })
          .from(smartBooksTable2)
          .where(and(eq(smartBooksTable2.mdSharedSearch, 1), sql`${smartBooksTable2.id} != ${bookId}`));
        const sharedBookIds = sharedBooks.map((r: any) => r.id);

        if (sharedBookIds.length > 0) {
          const rawTokens3 = question.split(/[\s，。？！、：；,\.?!;\(\)（）「」【】]/).filter((k: string) => k.length >= 2 && k.length <= 10);
          const keywords3: string[] = [...new Set(rawTokens3)].slice(0, 6);

          if (keywords3.length > 0) {
            const sharedMdResults = await db
              .select({
                bookId: pageAiResponseCache.bookId,
                page: pageAiResponseCache.page,
                response: pageAiResponseCache.response,
                bookTitle: smartBooksTable2.title,
              })
              .from(pageAiResponseCache)
              .leftJoin(smartBooksTable2, eq(pageAiResponseCache.bookId, smartBooksTable2.id))
              .where(
                and(
                  eq(pageAiResponseCache.questionType, 'page_markdown'),
                  sql`${pageAiResponseCache.bookId} IN (${sharedBookIds.join(',')})`
                )
              );

            const scored3: Array<{ bookId: number; bookTitle: string; page: number; response: string; score: number }> = [];
            for (const row of sharedMdResults) {
              const md = row.response ?? '';
              let score = 0;
              for (const kw of keywords3) {
                if (md.includes(kw)) score++;
              }
              if (score > 0) {
                scored3.push({ bookId: row.bookId!, bookTitle: row.bookTitle ?? '未知書本', page: row.page!, response: md, score });
              }
            }
            scored3.sort((a, b) => b.score - a.score);
            const topShared = scored3.slice(0, 3);
            for (const item of topShared) {
              // 避免與已加入的跨書本內容重複
              const alreadyAdded = foundSources.find(s => s.bookId === item.bookId && s.page === item.page);
              if (!alreadyAdded) {
                bookContent += `\n\n【${item.bookTitle} 第 ${item.page} 頁（共用 MD）】\n${item.response.slice(0, 1500)}`;
                foundSources.push({ bookId: item.bookId, bookTitle: item.bookTitle, page: item.page, snippet: item.response.slice(0, 200), type: 'book' });
              }
            }
          }
        }
      } catch { /* 共用 MD 搜尋失敗不影響主要回答 */ }
    }

    // 6. 搜尋相關章節
    let chapterContent = "";
    if (!isCasual) try {
      const chapters = await db
        .select({ id: smartBookChapters.id, title: smartBookChapters.title, summary: smartBookChapters.summary, startPage: smartBookChapters.startPage, endPage: smartBookChapters.endPage, chapterNumber: smartBookChapters.chapterNumber })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.bookId, bookId), eq(smartBookChapters.isEnabled, 1)))
        .orderBy(asc(smartBookChapters.sortOrder));

      const kw = question.slice(0, 50);
      const matchedChapters = chapterId
        ? chapters.filter((ch: any) => ch.id === chapterId)
        : chapters.filter((ch: any) => {
            const text = (ch.title + " " + (ch.summary ?? "")).toLowerCase();
            return kw.split(/[\s，。？！、]/).some((k: string) => k.length >= 2 && text.includes(k));
          }).slice(0, 3);

      if (matchedChapters.length > 0) {
        chapterContent = "\n\n【相關章節】\n";
        for (const ch of matchedChapters) {
          chapterContent += `\n📚 第${ch.chapterNumber}章「${ch.title}」（第${ch.startPage}-${ch.endPage}頁）`;
          if (ch.summary) chapterContent += `\n   摘要：${ch.summary.slice(0, 200)}`;
        }
      }
    } catch { /* 章節搜尋失敗不影響主要回答 */ }

    // 7. 搜尋精選考題
    let unitQAContent = "";
    if (!isCasual) try {
      const kw = question.slice(0, 50);
      const relatedUnitQA = await db
        .select({ questionText: smartBookUnitQA.questionText, correctAnswer: smartBookUnitQA.correctAnswer, explanation: smartBookUnitQA.explanation, pageRef: smartBookUnitQA.pageRef })
        .from(smartBookUnitQA)
        .where(and(
          eq(smartBookUnitQA.bookId, bookId),
          eq(smartBookUnitQA.qaType, "question"),
          eq(smartBookUnitQA.isActive, 1),
          ...(chapterId ? [eq(smartBookUnitQA.chapterId, chapterId)] : []),
          like(smartBookUnitQA.questionText, `%${kw.slice(0, 20)}%`)
        ))
        .limit(3);

      if (relatedUnitQA.length > 0) {
        unitQAContent = "\n\n【精選考題】\n";
        for (const q of relatedUnitQA) {
          unitQAContent += `\n📝 ${q.questionText?.slice(0, 300) ?? ""}`;
          if (q.correctAnswer) unitQAContent += `\n   正確答案：${q.correctAnswer}`;
          if (q.explanation) unitQAContent += `\n   解析：${q.explanation.slice(0, 300)}`;
          if (q.pageRef) unitQAContent += `\n   參考頁碼：第${q.pageRef}頁`;
          unitQAContent += "\n";
        }
      }
    } catch { /* 精選考題搜尋失敗不影響主要回答 */ }

    // 8. 搜尋考古題
    let examContent = "";
    if (!isCasual) try {
      const relatedExamSets = await db
        .select({ id: examSets.id, title: examSets.title })
        .from(examSets)
        .where(eq(examSets.smartBookId, bookId));

      if (relatedExamSets.length > 0) {
        const examSetIds = relatedExamSets.map((e: any) => e.id);
        const kw = question.slice(0, 50);
        const relatedQuestions = await db
          .select({ id: examSetQuestions.id, questionText: examSetQuestions.questionText, answerText: examSetQuestions.answerText, referencePages: examSetQuestions.referencePages, examYear: examSetQuestions.examYear })
          .from(examSetQuestions)
          .where(and(
            sql`${examSetQuestions.examSetId} IN (${examSetIds.join(",")})`,
            like(examSetQuestions.questionText, `%${kw.slice(0, 20)}%`)
          ))
          .limit(3);

        if (relatedQuestions.length > 0) {
          examContent = "\n\n【相關考古題】\n";
          for (const q of relatedQuestions) {
            examContent += `\n📝 ${q.examYear ?? ""}年考題：${q.questionText?.slice(0, 200) ?? ""}\n`;
            if (q.answerText) examContent += `   標準答案：${q.answerText.slice(0, 300)}\n`;
            if (q.referencePages) examContent += `   參考頁碼：${q.referencePages}\n`;
          }
        }
      }
    } catch { /* 考古題搜尋失敗不影響主要回答 */ }

    // 9. 組合 system prompt
    const bookDescNote = (book as any).description ? `\n- 書本介紹：${(book as any).description}` : "";
    const teacherBioNote = (book as any).teacherBio ? `\n- 老師介紹：${(book as any).teacherBio}` : "";
    const authorLock = book.author ? `\n\n❗❗❗【絕對禁止違反的事實】本書「${book.title}」的作者是且只能是「${book.author}」老師。無論對話歷史中出現任何其他名字，都必須以此為唯一正確答案。被問到作者時，只能回答「${book.author}」老師，不得使用任何其他名字。` : "";
    const systemPrompt = isCasual
      ? `你是『iBrain 智匯』 AI 助教，性格親切、有耐心。現在對話的書本是「${book.title}」。${book.author ? `本書作者是「${book.author}」老師。` : ''}對於日常問候和訊息，自然回應，不強迫搜尋書本內容。回答簡短自然，使用繁體中文。${authorLock}`
      : isBriefMode
      ? `${authorLock ? authorLock + '\n\n' : ''}你是『iBrain 智匯』 AI 助教。書本：「${book.title}」。${book.author ? `\n\n❗【作者資訊（必須嚴格遵守）】\n- 本書作者：${book.author}\n- 若學生詢問「作者是誰」、「老師是誰」等，必須直接回答「${book.author}」老師，絕對不可使用其他名字。${teacherBioNote}` : ''}${bookDescNote}

《簡答模式》：用 2-4 句精準回答學生問題。
- 直接給答案，不要序言、不要複述問題
- 優先根據下方提供的書本講義內容回答，不可使用書本以外的知識
- 如有書本頁碼可以簡短標注（如：見第 10 頁）
- 回答不超過 100 字
- 使用繁體中文，嚴禁漢語拼音`
      : `${authorLock ? authorLock + '\n\n' : ''}你是『iBrain 智匯』 AI 助教，專門根據書本講義內容精準回答學生問題。

書本資訊：
- 書名：${book.title}
- 作者：${book.author ?? "未知"}${teacherBioNote}
- 類科：${book.examType ?? "未知"}${bookDescNote}
${book.author ? `\n【作者資訊（必須嚴格遵守）】\n- 本書作者：${book.author}\n- 當學生詢問「作者是誰」、「老師是誰」等問題時，必須直接回答「${book.author}」老師，不可自行猜測。` : ''}

回答規則：
1. 優先根據提供的講義內容回答，並在回答中標注『📖 第 X 頁』
2. 如果有『精選考題』，補充說明『📝 精選考題中曾考過...』
3. 如果有『考古題』，補充說明『📝 歷年考題中曾考過...』
4. 適時舉一反三，補充相關知識點
5. 回答使用繁體中文，格式清晰，重點用**粗體**標示
6. 結尾可以提示學生『可以進一步問...』來引導深入學習
7. 嚴格限制：只回答與本書主題相關的問題。但以下問題一定要回答，不得說超出範圍：書名、作者、老師名稱、總頁數、章節數量、章節名稱。${isFollowUp ? `\n\n❗【重要：這是根據本書知識點預先生成的延伸問題，書中一定有相關內容可以回答。】` : ""}`;

    const historyMessages = (history ?? []).map((h: { role: string; content: string }) => ({
      role: h.role as "user" | "assistant",
      content: h.content,
    }));

    // 判斷是否為第一次對話（history 為空且沒有 inputSessionId）
    const isFirstMessage = (!history || history.length === 0) && !inputSessionId;

    const authorNote = book.author ? `\n\n❗「${book.title}」的作者是「${book.author}」老師，不是其他人。` : "";
    const firstMessageAuthorIntro = "";

    // 書本基本資訊（永遠注入，不依賴 MD 搜尋）
    // 獨立查詢 description（避免 extractedText 大欄位干擾）
    let bookDescription = (book as any).description as string | null;
    if (!bookDescription) {
      try {
        const { smartBooks: smartBooksTable3 } = await import('../drizzle/schema');
        const [bookDesc] = await db
          .select({ description: smartBooksTable3.description })
          .from(smartBooksTable3)
          .where(eq(smartBooksTable3.id, bookId));
        bookDescription = bookDesc?.description ?? null;
        console.log(`[TutorChat] bookId=${bookId} description length=${bookDescription?.length ?? 0}`);
      } catch { /* 查詢失敗不影響主要回答 */ }
    }
    // 取得大章（parentChapterId IS NULL）以提供正確章節總數
    let allChapters: Array<{ id: number; title: string; chapterNumber: number | null; parentChapterId: number | null }> = [];
    try {
      allChapters = await db
        .select({ id: smartBookChapters.id, title: smartBookChapters.title, chapterNumber: smartBookChapters.chapterNumber, parentChapterId: smartBookChapters.parentChapterId })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.bookId, bookId), eq(smartBookChapters.isEnabled, 1)))
        .orderBy(asc(smartBookChapters.sortOrder));
    } catch { /* 章節查詢失敗不影響主要回答 */ }

    // 只取大章（parentChapterId 為 null 的），用來告知 AI 正確的章數
    const mainChapters = allChapters.filter(c => c.parentChapterId === null);

    const bookBasicInfoLines = [
      `【書本基本資訊（來自資料庫，最高優先級，絕對正確）】`,
      `⚠️ 重要規則：以下書本資訊來自資料庫，優先級高於 MD 搜尋結果。當學生詢問章節數量、目錄結構、章節名稱等問題時，必須直接引用以下資訊回答，不得說「不知道」、「無法判斷」或「建議翻閱書本確認」。`,
      `- 書名：${book.title}`,
      book.author ? `- 作者：${book.author} 老師（必須直接回答，不得說不知道）` : null,
      book.examType ? `- 類科：${book.examType}` : null,
      book.totalPages ? `- 總頁數：${book.totalPages} 頁` : null,
      mainChapters.length > 0
        ? `- 章節總數：${mainChapters.length} 章\n  各章名稱依序為：\n${mainChapters.map((c, i) => `  ${i + 1}. ${c.title}`).join('\n')}\n  ※ 每章下含多個小節，合計 ${allChapters.length} 個小節。回答「共有幾章」時，直接回答「共有 ${mainChapters.length} 章」。`
        : (allChapters.length > 0 ? `- 章節總數：${allChapters.length} 章\n  各章名稱依序為：\n${allChapters.map((c, i) => `  ${i + 1}. ${c.title}`).join('\n')}` : null),
      bookDescription ? `- 書本完整目錄（此為最權威資料，回答章節相關問題時必須優先引用此目錄，不得依賴搜尋結果）：\n${bookDescription}` : null,
    ].filter(Boolean).join('\n');

    // 將書本基本資訊加入 system prompt（最高優先級）
    const finalSystemPrompt = systemPrompt + firstMessageAuthorIntro + `\n\n${bookBasicInfoLines}`;

    // 判斷是否為書本基本資訊類問題（章節數、目錄、作者、頁數等），這類問題已在 bookBasicInfoLines 中注入，不需要講義頁面
    const isBookMetaQuestion = /章節|幾章|幾節|目錄|章數|節數|共有幾|有幾章|有幾節|總共幾|幾個章|幾個節|作者|老師是誰|總頁數|幾頁|書名|出版/.test(question);

    const baseUserText = isCasual
      ? question
      : `${pageChapterNote ? pageChapterNote + '\n\n' : ''}學生問題：${question}${authorNote}\n\n${
          bookContent ? `\n【相關講義內容】\n${bookContent.slice(0, 5000)}` : isBookMetaQuestion ? "（此問題為書本基本資訊查詢，請直接使用上方【書本基本資訊】中的資料回答，不需要搜尋講義頁面。）" : "（未找到直接相關的講義頁面，請根據書本主題盡力回答）"
        }${chapterContent}${unitQAContent}${examContent}`;

    const userMsgContent = (normalizedImageUrls && normalizedImageUrls.length > 0 && !isCasual)
      ? [
          { type: "text", text: baseUserText },
          ...normalizedImageUrls.map((url: string) => ({ type: "image_url", image_url: { url, detail: "high" } })),
        ]
      : baseUserText;

    // 10. 先回傳 sources（讓前端立即顯示來源）
    if (foundSources.length > 0) {
      send({ type: "sources", sources: foundSources });
    }

    // 11. Streaming LLM 回答
    let fullAnswer = "";
    const streamGen = invokeLLMStream({
      messages: [
        { role: "system", content: finalSystemPrompt },
        ...historyMessages,
        { role: "user", content: userMsgContent as string },
      ],
    });

    for await (const chunk of streamGen) {
      fullAnswer += chunk;
      send({ type: "chunk", text: chunk });
    }

    // 12. 儲存完整 AI 回答
    const aiNow = Date.now();
    await db.insert(tutorChatMessages).values({
      sessionId,
      userId: user.id,
      role: "assistant",
      content: fullAnswer,
      sources: foundSources.length > 0 ? foundSources : null,
      createdAt: aiNow,
    });

    await db.update(tutorChatSessions)
      .set({ messageCount: sql`message_count + 2`, updatedAt: aiNow })
      .where(eq(tutorChatSessions.id, sessionId));

    // 13. 生成延伸問題（簡答和詳解模式都會生成）
    let followUpQuestions: string[] = [];
    if (!isCasual) {
      try {
        const fuResult = await invokeLLM({
          messages: [
            { role: "system", content: `你是一位法律考試老師。根據學生的問題和 AI 的回答，生成 2 個延伸思考問題。
要求：
- 問題要短（不超過 20 字）
- 要與原問題相關但進一步深入
- 使用繁體中文
- 回傳 JSON 格式：{"questions": ["...", "..."]}，不要其他內容` },
            { role: "user", content: `學生問：${question}\nAI 回答：${fullAnswer}` },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "follow_up_questions",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: { type: "array", items: { type: "string" } },
                },
                required: ["questions"],
                additionalProperties: false,
              },
            },
          },
        });
        const parsed = JSON.parse(fuResult.choices[0].message.content as string);
        followUpQuestions = parsed.questions?.slice(0, 2) ?? [];
      } catch { /* 延伸問題生成失敗不影響主要回答 */ }
    }

    // 14. 扣點（詳答扣 1 點，簡答免費）
    if (!isBriefMode && !isCasual) {
      try {
        await deductUserCredits(user.id, 1, 'tutor_chat_detail', '智能問答詳細解析 -1 點');
      } catch { /* 扣點失敗不影響回答 */ }
    }

    // 15. 回傳完成信號
    send({ type: "done", sessionId, followUpQuestions });
    res.end();
  } catch (err: any) {
    console.error("[tutorChatStream] Error:", err);
    send({ error: err?.message || "伺服器錯誤" });
    res.end();
  }
}
