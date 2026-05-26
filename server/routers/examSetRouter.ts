/**
 * 考古題專區 Router
 * - examSetAdmin: 後台管理（CRUD、PDF 解析）
 * - examSetStudent: 學生端（練習、作答、AI 比對、錯題本、筆記）
 */
import { z } from "zod";
import { router, protectedProcedure, adminProcedure, TRPCError } from "../_core/trpc";
import { getDb } from "../db";
import { examSets, examSetQuestions, examSetSubQuestions, examWrongBook, examNotes, smartBooks, learningMaterialExamSets, learningMaterials } from "../../drizzle/schema";
import { eq, and, desc, asc, inArray, sql } from "drizzle-orm";
import { invokeLLM } from "../_core/llm-providers";
import { storagePut } from "../storage";

// =============================================
// 後台管理 Router
// =============================================
export const examSetAdminRouter = router({

  // 取得某本書的所有考古題集
  listSets: adminProcedure
    .input(z.object({ smartBookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const sets = await db.select().from(examSets)
        .where(eq(examSets.smartBookId, input.smartBookId))
        .orderBy(asc(examSets.sortOrder), desc(examSets.createdAt));
      return sets;
    }),

  // 建立考古題集
  createSet: adminProcedure
    .input(z.object({
      smartBookId: z.number(),
      title: z.string().min(1),
      description: z.string().optional(),
      yearRange: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const now = Date.now();
      await db.insert(examSets).values({
        smartBookId: input.smartBookId,
        title: input.title,
        description: input.description ?? null,
        yearRange: input.yearRange ?? null,
        isPublished: 0,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      });
      const [row] = await db.select().from(examSets)
        .where(eq(examSets.smartBookId, input.smartBookId))
        .orderBy(desc(examSets.createdAt))
        .limit(1);
      return row;
    }),

  // 更新考古題集
  updateSet: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).optional(),
      description: z.string().optional(),
      yearRange: z.string().optional(),
      isPublished: z.boolean().optional(),
      pdfUrl: z.string().optional(),
      pdfKey: z.string().optional(),
      smartBookId: z.number().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { id, ...rest } = input;
      const updateData: Record<string, unknown> = { updatedAt: Date.now() };
      if (rest.title !== undefined) updateData.title = rest.title;
      if (rest.description !== undefined) updateData.description = rest.description;
      if (rest.yearRange !== undefined) updateData.yearRange = rest.yearRange;
      if (rest.isPublished !== undefined) updateData.isPublished = rest.isPublished ? 1 : 0;
      if (rest.pdfUrl !== undefined) updateData.pdfUrl = rest.pdfUrl;
      if (rest.pdfKey !== undefined) updateData.pdfKey = rest.pdfKey;
      if (rest.smartBookId !== undefined) updateData.smartBookId = rest.smartBookId;
      await db.update(examSets).set(updateData).where(eq(examSets.id, id));
      return { success: true };
    }),

  // 取得所有考古題集（不限書本，管理員用）
  listAll: adminProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const sets = await db.select({
        id: examSets.id,
        title: examSets.title,
        description: examSets.description,
        yearRange: examSets.yearRange,
        isPublished: examSets.isPublished,
        smartBookId: examSets.smartBookId,
        sortOrder: examSets.sortOrder,
        createdAt: examSets.createdAt,
        updatedAt: examSets.updatedAt,
        pdfUrl: examSets.pdfUrl,
        pdfKey: examSets.pdfKey,
      }).from(examSets)
        .orderBy(asc(examSets.sortOrder), desc(examSets.createdAt));
      // 為每個考古題集計算題目數量
      const setsWithCount = await Promise.all(sets.map(async (s) => {
        const qs = await db!.select({ id: examSetQuestions.id }).from(examSetQuestions)
          .where(eq(examSetQuestions.examSetId, s.id));
        return { ...s, questionCount: qs.length };
      }));
      return setsWithCount;
    }),

  // 更新考古題集關聯書本
  updateSmartBookLink: adminProcedure
    .input(z.object({
      examSetId: z.number(),
      smartBookId: z.number().nullable(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.update(examSets)
        .set({ smartBookId: input.smartBookId, updatedAt: Date.now() })
        .where(eq(examSets.id, input.examSetId));
      return { success: true };
    }),

  // 取得某份智能解題已關聯的考古題集列表
  getLinkedExamSets: adminProcedure
    .input(z.object({ materialId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得關聯記錄
      const links = await db.select({ examSetId: learningMaterialExamSets.examSetId })
        .from(learningMaterialExamSets)
        .where(eq(learningMaterialExamSets.materialId, input.materialId));
      if (links.length === 0) return [];
      const examSetIds = links.map(l => l.examSetId);
      // 取得考古題集詳細資訊
      const sets = await db.select({
        id: examSets.id,
        title: examSets.title,
        smartBookId: examSets.smartBookId,
        isPublished: examSets.isPublished,
        yearRange: examSets.yearRange,
      }).from(examSets).where(inArray(examSets.id, examSetIds));
      // 加入書本名稱
      const setsWithBook = await Promise.all(sets.map(async (s) => {
        let bookTitle = null;
        if (s.smartBookId) {
          const [book] = await db!.select({ title: smartBooks.title }).from(smartBooks).where(eq(smartBooks.id, s.smartBookId)).limit(1);
          bookTitle = book?.title ?? null;
        }
        return { ...s, bookTitle };
      }));
      return setsWithBook;
    }),

  // 新增關聯（支援多選）
  linkMaterial: adminProcedure
    .input(z.object({
      materialId: z.number(),
      examSetIds: z.array(z.number()).min(1),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得已存在的關聯，避免重複
      const existing = await db.select({ examSetId: learningMaterialExamSets.examSetId })
        .from(learningMaterialExamSets)
        .where(eq(learningMaterialExamSets.materialId, input.materialId));
      const existingIds = new Set(existing.map(e => e.examSetId));
      const newIds = input.examSetIds.filter(id => !existingIds.has(id));
      if (newIds.length > 0) {
        await db.insert(learningMaterialExamSets).values(
          newIds.map(examSetId => ({
            materialId: input.materialId,
            examSetId,
            createdAt: Date.now(),
          }))
        );
      }
      return { success: true, added: newIds.length };
    }),

  // 移除關聯
  unlinkMaterial: adminProcedure
    .input(z.object({
      materialId: z.number(),
      examSetId: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.delete(learningMaterialExamSets)
        .where(and(
          eq(learningMaterialExamSets.materialId, input.materialId),
          eq(learningMaterialExamSets.examSetId, input.examSetId),
        ));
      return { success: true };
    }),

  // 刪除考古題集（連同題目）
  deleteSet: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 先取得所有題目 ID
      const questions = await db.select({ id: examSetQuestions.id })
        .from(examSetQuestions).where(eq(examSetQuestions.examSetId, input.id));
      if (questions.length > 0) {
        const qIds = questions.map(q => q.id);
        await db.delete(examSetSubQuestions).where(inArray(examSetSubQuestions.questionId, qIds));
        await db.delete(examWrongBook).where(inArray(examWrongBook.questionId, qIds));
        await db.delete(examNotes).where(inArray(examNotes.questionId, qIds));
        await db.delete(examSetQuestions).where(eq(examSetQuestions.examSetId, input.id));
      }
      await db.delete(examSets).where(eq(examSets.id, input.id));
      return { success: true };
    }),

  // 取得某考古題集的所有題目
  listQuestions: adminProcedure
    .input(z.object({ examSetId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db.select().from(examSetQuestions)
        .where(eq(examSetQuestions.examSetId, input.examSetId))
        .orderBy(asc(examSetQuestions.sortOrder), asc(examSetQuestions.id));
      // 取得子題
      if (questions.length === 0) return [];
      const qIds = questions.map(q => q.id);
      const subQs = await db.select().from(examSetSubQuestions)
        .where(inArray(examSetSubQuestions.questionId, qIds))
        .orderBy(asc(examSetSubQuestions.sortOrder));
      return questions.map(q => ({
        ...q,
        subQuestions: subQs.filter(s => s.questionId === q.id),
      }));
    }),

  // 新增題目
  createQuestion: adminProcedure
    .input(z.object({
      examSetId: z.number(),
      questionNo: z.string().optional(),
      questionType: z.enum(["choice", "essay"]).default("essay"),
      questionText: z.string().min(1),
      sourceYear: z.string().optional(),
      sourceExam: z.string().optional(),
      hasAnswer: z.boolean().default(false),
      answerText: z.string().optional(),
      referencePages: z.string().optional(),
      explanation: z.string().optional(),
      sortOrder: z.number().default(0),
      subQuestions: z.array(z.object({
        subNo: z.string(),
        questionText: z.string().optional(),
        answerText: z.string().optional(),
        points: z.number().default(0),
        sortOrder: z.number().default(0),
      })).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const now = Date.now();
      await db.insert(examSetQuestions).values({
        examSetId: input.examSetId,
        questionNo: input.questionNo ?? null,
        questionType: input.questionType,
        questionText: input.questionText,
        sourceYear: input.sourceYear ?? null,
        sourceExam: input.sourceExam ?? null,
        hasAnswer: input.hasAnswer ? 1 : 0,
        answerText: input.answerText ?? null,
        referencePages: input.referencePages ?? null,
        explanation: input.explanation ?? null,
        sortOrder: input.sortOrder,
        createdAt: now,
        updatedAt: now,
      });
      const [q] = await db.select().from(examSetQuestions)
        .where(eq(examSetQuestions.examSetId, input.examSetId))
        .orderBy(desc(examSetQuestions.createdAt)).limit(1);
      // 插入子題
      if (input.subQuestions && input.subQuestions.length > 0) {
        await db.insert(examSetSubQuestions).values(
          input.subQuestions.map((s, i) => ({
            questionId: q.id,
            subNo: s.subNo,
            questionText: s.questionText ?? null,
            answerText: s.answerText ?? null,
            points: s.points,
            sortOrder: s.sortOrder ?? i,
          }))
        );
      }
      return q;
    }),

  // 更新題目
  updateQuestion: adminProcedure
    .input(z.object({
      id: z.number(),
      questionNo: z.string().optional(),
      questionType: z.enum(["choice", "essay"]).optional(),
      questionText: z.string().optional(),
      sourceYear: z.string().optional(),
      sourceExam: z.string().optional(),
      hasAnswer: z.boolean().optional(),
      answerText: z.string().optional(),
      referencePages: z.string().optional(),
      explanation: z.string().optional(),
      sortOrder: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { id, ...rest } = input;
      const updateData: Record<string, unknown> = { updatedAt: Date.now() };
      if (rest.questionNo !== undefined) updateData.questionNo = rest.questionNo;
      if (rest.questionType !== undefined) updateData.questionType = rest.questionType;
      if (rest.questionText !== undefined) updateData.questionText = rest.questionText;
      if (rest.sourceYear !== undefined) updateData.sourceYear = rest.sourceYear;
      if (rest.sourceExam !== undefined) updateData.sourceExam = rest.sourceExam;
      if (rest.hasAnswer !== undefined) updateData.hasAnswer = rest.hasAnswer ? 1 : 0;
      if (rest.answerText !== undefined) updateData.answerText = rest.answerText;
      if (rest.referencePages !== undefined) updateData.referencePages = rest.referencePages;
      if (rest.explanation !== undefined) updateData.explanation = rest.explanation;
      if (rest.sortOrder !== undefined) updateData.sortOrder = rest.sortOrder;
      await db.update(examSetQuestions).set(updateData).where(eq(examSetQuestions.id, id));
      return { success: true };
    }),

  // 刪除題目
  deleteQuestion: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.delete(examSetSubQuestions).where(eq(examSetSubQuestions.questionId, input.id));
      await db.delete(examWrongBook).where(eq(examWrongBook.questionId, input.id));
      await db.delete(examNotes).where(eq(examNotes.questionId, input.id));
      await db.delete(examSetQuestions).where(eq(examSetQuestions.id, input.id));
      return { success: true };
    }),

  // AI 解析 PDF 成題目（傳入 PDF URL）
  parsePdfToQuestions: adminProcedure
    .input(z.object({
      pdfUrl: z.string().url(),
      examSetId: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 呼叫 AI 解析 PDF（保持原本題型，正確識別選擇題和簡答題）
      const prompt = `你是一個考題解析專家。請解析以下考古題 PDF 的內容，將所有題目拆解成結構化 JSON 格式。

【題型判斷規則 - 非常重要，必須嚴格遵守】
- questionType = "choice"：PDF 中原本就有完整的 (A)(B)(C)(D) 四個選項文字的選擇題。必須同時滿足：1) 有題目文字 2) 緊接著有 (A)... (B)... (C)... (D)... 四個選項
- questionType = "essay"：所有申論題、簡答題、問答題、計算題、說明題。只要題目沒有完整的 ABCD 四個選項，一律設為 "essay"

【特別注意】
- 「請說明...」「請問...」「試述...」「請解釋...」「說明...」「試說明...」等開頭的題目，幾乎都是申論題，應設為 "essay"
- 題目中出現 (A)(B) 等只是子題編號，不是選項，這種題目應設為 "essay"
- 只有 PDF 中明確有 (A)(B)(C)(D) 四個完整選項文字，才能設為 "choice"
- 若不確定，一律設為 "essay"

每道題目需包含：
- questionNo: 題號（如「一」「二」「1」，若無則留空）
- questionType: "choice" 或 "essay"（依照 PDF 原本題型嚴格判斷）
- questionText: 完整題目文字（選擇題不含選項，申論題含完整題目）
- options: 【僅選擇題填寫】選項陣列，如 [{"key":"A","text":"..."},...]；申論題留空陣列 []
- sourceYear: 來源年份（如「112年」，若無則留空）
- sourceExam: 來源考試（如「高考二級資訊處理類資訊管理與資通安全研究」），請盡量完整填寫，若無則留空
- hasAnswer: 是否有答案（true/false）
- answerText: 【非常重要！必須提取！】
  - 這類解題全書的格式：每道選擇題的正確答案會標示在題目右側，用括號包住，如 (A)、(B)、(C)、(D)
  - 例如：題目文字... (A) ← 這個 (A) 就是正確答案，必須提取為 "A"
  - 若 PDF 中有標準答案，選擇題填選項代號（A/B/C/D），申論題填完整答案文字
  - 若無答案則留空字串
- referencePages: 參考講義頁碼（如「P. 1-36」），若無則留空
- explanation: 【非常重要！必須提取！】
  - 這類解題全書的格式：每道題目的解析會在選項之後，以 ➡ 或 → 或 ⇒ 箭頭符號開頭
  - 例如：➡ 因為是應付帳款，所以應選起運點交貨... ← 箭頭後的完整文字就是解析
  - 解析可能包含多行文字、計算過程、表格等，請完整提取
  - 若無解析則留空字串
- subQuestions: 若申論題有子題（如(A)(B)小題要分別回答），拆解為子題陣列；否則留空陣列 []

【重要規則】
1. 不可自行創造選項，只保留 PDF 中原本就有的選項
2. answerText 放完整答案文字，explanation 放解析說明，兩者不可混淆
3. 保持原始題目文字的完整性，不要省略任何內容
4. sourceExam 盡量填寫完整考試名稱
5. 申論題的子題（如(A)(B)）放入 subQuestions，不要放入 options
6. 解析（explanation）非常重要，請務必提取 ➡ 箭頭後的所有文字

請回傳 JSON 格式：{"questions": [...]}`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: [
            { type: "text", text: "請解析這份考古題 PDF：" },
            { type: "file_url", file_url: { url: input.pdfUrl, mime_type: "application/pdf" } }
          ]}
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "exam_questions",
            strict: true,
            schema: {
              type: "object",
              properties: {
                questions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      questionNo: { type: "string" },
                      questionType: { type: "string", enum: ["choice", "essay"] },
                      questionText: { type: "string" },
                      sourceYear: { type: "string" },
                      sourceExam: { type: "string" },
                      hasAnswer: { type: "boolean" },
                      answerText: { type: "string", description: "標準答案文字，若有答案必須填入此欄位" },
                      referencePages: { type: "string", description: "參考講義頁碼，若無則為空字串" },
                      explanation: { type: "string", description: "解析說明，對答案的補充解釋，不可放入答案文字" },
                      subQuestions: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            subNo: { type: "string" },
                            questionText: { type: "string" },
                            answerText: { type: "string" },
                          },
                          required: ["subNo", "questionText", "answerText"],
                          additionalProperties: false,
                        }
                      }
                    },
                    required: ["questionNo", "questionType", "questionText", "sourceYear", "sourceExam", "hasAnswer", "answerText", "referencePages", "explanation", "subQuestions"],
                    additionalProperties: false,
                  }
                }
              },
              required: ["questions"],
              additionalProperties: false,
            }
          }
        }
      });

      const content = response.choices?.[0]?.message?.content;
      if (!content) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 解析失敗" });

      let parsed: { questions: Array<{
        questionNo: string; questionType: "choice" | "essay"; questionText: string;
        options?: Array<{ key: string; text: string }>;
        sourceYear: string; sourceExam: string; hasAnswer: boolean; answerText: string;
        referencePages: string; explanation: string;
        subQuestions: Array<{ subNo: string; questionText: string; answerText: string }>;
      }> };
      try {
        parsed = typeof content === "string" ? JSON.parse(content) : content;
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 回傳格式錯誤" });
      }

      // 儲存解析結果到資料庫
      const now = Date.now();
      let savedCount = 0;
      for (let i = 0; i < parsed.questions.length; i++) {
        const q = parsed.questions[i];
        // 將 options 陣列序列化為 JSON 字串
        const optionsJson = q.options && q.options.length > 0 ? JSON.stringify(q.options) : null;
        const insertResult = await db.insert(examSetQuestions).values({
          examSetId: input.examSetId,
          questionNo: q.questionNo || null,
          questionType: q.questionType || 'essay',
          questionText: q.questionText,
          options: optionsJson,
          sourceYear: q.sourceYear || null,
          sourceExam: q.sourceExam || null,
          hasAnswer: q.hasAnswer ? 1 : 0,
          answerText: q.answerText || null,
          referencePages: q.referencePages || null,
          explanation: q.explanation || null,
          sortOrder: i,
          createdAt: now + i, // 給每題不同的時間戳避免衝突
          updatedAt: now + i,
        });
        // 用 insertId 正確取得剛新增的題目 ID
        const newId = (insertResult as any).insertId ?? (insertResult as any)[0]?.insertId;
        if (q.subQuestions && q.subQuestions.length > 0 && newId) {
          await db.insert(examSetSubQuestions).values(
            q.subQuestions.map((s, j) => ({
              questionId: newId,
              subNo: s.subNo,
              questionText: s.questionText || null,
              answerText: s.answerText || null,
              points: 0,
              sortOrder: j,
            }))
          );
        }
        savedCount++;
      }
      return { success: true, count: savedCount };
    }),

  // AI 為題目生成解析（根據題目內容和參考頁碼）
  generateExplanation: adminProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [q] = await db.select().from(examSetQuestions).where(eq(examSetQuestions.id, input.questionId));
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });

      const prompt = `你是一位專業的考試解析老師。請為以下考題提供詳細的解析說明。

題目：${q.questionText}
${q.answerText ? `答案：${q.answerText}` : ""}
${q.referencePages ? `參考頁碼：${q.referencePages}` : ""}

請提供：
1. 解題思路
2. 重點概念說明
3. 答案解析（為何這個答案是正確的）
4. 相關延伸知識

請用繁體中文回答，格式清晰易懂。`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: "你是一位專業的考試解析老師，擅長提供清晰的解題說明。" },
          { role: "user", content: prompt }
        ]
      });

      const explanation = response.choices?.[0]?.message?.content;
      if (!explanation) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 生成失敗" });

      await db.update(examSetQuestions)
        .set({ explanation: explanation as string, updatedAt: Date.now() })
        .where(eq(examSetQuestions.id, input.questionId));

      return { success: true, explanation };
    }),

  // 從講義參考頁碼自動生成答案
  generateAnswerFromBook: adminProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得題目
      const [q] = await db.select().from(examSetQuestions).where(eq(examSetQuestions.id, input.questionId));
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      if (!q.referencePages || q.referencePages.trim() === '') {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此題目沒有參考頁碼，無法自動查找講義內容" });
      }

      // 取得考古題集和書本
      const [examSet] = await db.select().from(examSets).where(eq(examSets.id, q.examSetId));
      if (!examSet) throw new TRPCError({ code: "NOT_FOUND", message: "考古題集不存在" });

      const [book] = await db.select({
        extractedText: smartBooks.extractedText,
        pdfUrl: smartBooks.pdfUrl,
        pageIndex: smartBooks.pageIndex,
        totalPages: smartBooks.totalPages,
      }).from(smartBooks).where(eq(smartBooks.id, examSet.smartBookId));

      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

      let bookContent = '';

      // 將參考頁碼字串解析為頁碼範圍（支援格式如 "P.1-36", "1-36", "P.1~36", "P.36" 等）
      const refPages = q.referencePages.trim();
      const pageRangeMatch = refPages.match(/(\d+)[~\-](\d+)/) || refPages.match(/P\.?(\d+)/);

      if (book.extractedText) {
        // 有全文：嘗試從全文中定位對應頁碼範圍的內容
        const fullText = book.extractedText;
        const pageIndex = book.pageIndex as Array<{ page: number; charOffset: number }> | null;

        if (pageIndex && pageIndex.length > 0 && pageRangeMatch) {
          const startPage = parseInt(pageRangeMatch[1]);
          const endPage = pageRangeMatch[2] ? parseInt(pageRangeMatch[2]) : startPage + 2;

          // 尋找對應頁碼的 charOffset
          const startEntry = pageIndex.find(p => p.page >= startPage) ?? pageIndex[0];
          const endEntry = pageIndex.find(p => p.page > endPage);

          const startOffset = startEntry.charOffset;
          const endOffset = endEntry ? endEntry.charOffset : Math.min(startOffset + 8000, fullText.length);
          bookContent = fullText.slice(startOffset, endOffset).slice(0, 6000); // 限制內容長度
        } else {
          // 沒有 pageIndex，取全文前 6000 字元
          bookContent = fullText.slice(0, 6000);
        }
      }

      // 構建提示
      const contentSection = bookContent
        ? `\n\n以下是講義中參考頁碼 ${refPages} 的相關內容：\n---\n${bookContent}\n---`
        : `\n\n（講義內容無法定位，請根據題目內容推斷答案）`;

      const prompt = `你是一位專業的考試老師。請根據以下講義內容，為考古題提供標準答案。

題目：${q.questionText}
參考頁碼：${refPages}${contentSection}

請根據講義內容，用繁體中文提供清晰簡潔的標準答案。若題目有小题（如(A)(B)），請分別回答。不要加入额外的解析說明，只要提供答案本身。`;

      const response = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一位專業的考試老師，擅長根據講義內容提供標準答案。' },
          { role: 'user', content: prompt },
        ],
      });

      const answerText = response?.choices?.[0]?.message?.content;
      if (!answerText) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 生成失敗" });

      await db.update(examSetQuestions)
        .set({ answerText: answerText as string, hasAnswer: 1, updatedAt: Date.now() })
        .where(eq(examSetQuestions.id, input.questionId));

      return { success: true, answerText };
    }),

  // 簡答題轉換為選擇題（AI 自動生成 4 個選項）
  convertToChoice: adminProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const [q] = await db.select().from(examSetQuestions).where(eq(examSetQuestions.id, input.questionId));
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });

      const prompt = `你是一位出題專家。請將以下簡答題轉換為單選題格式，生成 4 個選項（A/B/C/D）。

原題目：${q.questionText}
${q.answerText ? `原答案：${q.answerText}` : ''}

要求：
1. 其中一個選項必須是正確答案（根據原答案或題目內容）
2. 其他三個選項必須是合理的干擾選項（相似但不正確）
3. 選項長度相近，避免明顯的長短差異
4. 正確答案位置隨機（不要固定在 A）

請以 JSON 格式回展，格式如下：
{
  "options": [
    {"key": "A", "text": "選項內容"},
    {"key": "B", "text": "選項內容"},
    {"key": "C", "text": "選項內容"},
    {"key": "D", "text": "選項內容"}
  ],
  "correctKey": "A"
}`;

      const response = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一位出題專家，擅長將簡答題轉換為選擇題格式。必須回展有效的 JSON。' },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
      });

      const raw = response?.choices?.[0]?.message?.content;
      if (!raw) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 生成失敗" });

      let parsed: { options: Array<{ key: string; text: string }>; correctKey: string };
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 回展格式錯誤" });
      }

      if (!parsed.options || parsed.options.length !== 4 || !parsed.correctKey) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 生成的選項格式不正確" });
      }

      // 將選項存入 options 欄位（JSON 字串），更新題型為選擇題，正確答案為選項 key
      const optionsJson = JSON.stringify(parsed.options);
      const correctAnswer = parsed.correctKey;

      await db.update(examSetQuestions)
        .set({
          questionType: 'choice',
          options: optionsJson,
          answerText: correctAnswer,
          hasAnswer: 1,
          updatedAt: Date.now(),
        })
        .where(eq(examSetQuestions.id, input.questionId));

      return { success: true, options: parsed.options, correctKey: parsed.correctKey };
    }),

  // 一鍵批次為某考古題集所有無解析的題目生成解析
  batchGenerateExplanations: adminProcedure
    .input(z.object({ examSetId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得所有無解析的題目（explanation 為 null 或空字串）
      const allQuestions = await db.select().from(examSetQuestions)
        .where(eq(examSetQuestions.examSetId, input.examSetId))
        .orderBy(asc(examSetQuestions.sortOrder), asc(examSetQuestions.id));

      const noExplanationQs = allQuestions.filter(q => !q.explanation || q.explanation.trim() === "");

      if (noExplanationQs.length === 0) {
        return { success: true, total: 0, done: 0, message: "所有題目已有解析" };
      }

      let done = 0;
      let failed = 0;
      for (const q of noExplanationQs) {
        try {
          const prompt = `你是一位專業的考試解析老師。請為以下考題提供詳細的解析說明。

題目：${q.questionText}
${q.answerText ? `標準答案：${q.answerText}` : ""}
${q.referencePages ? `參考頁碼：${q.referencePages}` : ""}

請提供：
1. 解題思路與重點概念說明
2. 答案解析（為何這個答案是正確的，或該如何作答）
3. 相關延伸知識

請用繁體中文回答，格式清晰易懂。`;

          const response = await invokeLLM({
            messages: [
              { role: "system", content: "你是一位專業的考試解析老師，擅長提供清晰的解題說明。" },
              { role: "user", content: prompt }
            ]
          });

          const explanation = response.choices?.[0]?.message?.content;
          if (explanation) {
            await db.update(examSetQuestions)
              .set({ explanation: explanation as string, updatedAt: Date.now() })
              .where(eq(examSetQuestions.id, q.id));
            done++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      }

      return { success: true, total: noExplanationQs.length, done, failed };
    }),

  // 一鍵批次從講義生成答案（有參考頁碼但無答案的題目）
  batchGenerateAnswersFromBook: adminProcedure
    .input(z.object({ examSetId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得所有有參考頁碼但無答案的題目
      const allQuestions = await db.select().from(examSetQuestions)
        .where(eq(examSetQuestions.examSetId, input.examSetId))
        .orderBy(asc(examSetQuestions.sortOrder), asc(examSetQuestions.id));

      const targetQs = allQuestions.filter(q => !q.hasAnswer && q.referencePages && q.referencePages.trim() !== '');

      if (targetQs.length === 0) {
        return { success: true, total: 0, done: 0, message: "沒有需要從講義生成答案的題目" };
      }

      // 取得考古題集和書本
      const [examSet] = await db.select().from(examSets).where(eq(examSets.id, input.examSetId));
      if (!examSet) throw new TRPCError({ code: "NOT_FOUND", message: "考古題集不存在" });

      const [book] = await db.select({
        extractedText: smartBooks.extractedText,
        pageIndex: smartBooks.pageIndex,
      }).from(smartBooks).where(eq(smartBooks.id, examSet.smartBookId));

      let done = 0;
      let failed = 0;
      for (const q of targetQs) {
        try {
          const refPages = (q.referencePages ?? '').trim();
          let bookContent = '';

          if (book?.extractedText) {
            const fullText = book.extractedText;
            const pageIndex = book.pageIndex as Array<{ page: number; charOffset: number }> | null;
            const pageRangeMatch = refPages.match(/(\d+)[~\-](\d+)/) || refPages.match(/P\.?(\d+)/);

            if (pageIndex && pageIndex.length > 0 && pageRangeMatch) {
              const startPage = parseInt(pageRangeMatch[1]);
              const endPage = pageRangeMatch[2] ? parseInt(pageRangeMatch[2]) : startPage + 2;
              const startEntry = pageIndex.find(p => p.page >= startPage) ?? pageIndex[0];
              const endEntry = pageIndex.find(p => p.page > endPage);
              const startOffset = startEntry.charOffset;
              const endOffset = endEntry ? endEntry.charOffset : Math.min(startOffset + 8000, fullText.length);
              bookContent = fullText.slice(startOffset, endOffset).slice(0, 4000);
            } else {
              bookContent = fullText.slice(0, 4000);
            }
          }

          const contentSection = bookContent
            ? `\n\n講義參考頁碼 ${refPages} 的內容：\n---\n${bookContent}\n---`
            : `\n\n（請根據題目內容推斷答案）`;

          const prompt = `你是一位專業的考試老師。請根據以下講義內容，為考古題提供標準答案。

題目：${q.questionText}
參考頁碼：${refPages}${contentSection}

請用繁體中文提供清晰簡潔的標準答案。若題目有小題（如(A)(B)），請分別回答。只提供答案本身，不要加入額外解析。`;

          const response = await invokeLLM({
            messages: [
              { role: 'system', content: '你是一位專業的考試老師，擅長根據講義內容提供標準答案。' },
              { role: 'user', content: prompt },
            ],
          });

          const answerText = response?.choices?.[0]?.message?.content;
          if (answerText) {
            await db.update(examSetQuestions)
              .set({ answerText: answerText as string, hasAnswer: 1, updatedAt: Date.now() })
              .where(eq(examSetQuestions.id, q.id));
            done++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      }

      return { success: true, total: targetQs.length, done, failed };
    }),

  // 一鍵批次將所有簡答題轉換為選擇題
  batchConvertToChoice: adminProcedure
    .input(z.object({ examSetId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const allQuestions = await db.select().from(examSetQuestions)
        .where(and(eq(examSetQuestions.examSetId, input.examSetId), eq(examSetQuestions.questionType, 'essay')))
        .orderBy(asc(examSetQuestions.sortOrder), asc(examSetQuestions.id));

      if (allQuestions.length === 0) {
        return { success: true, total: 0, done: 0, message: "沒有需要轉換的簡答題" };
      }

      // 取得考古題隸所屬書本，取得 extractedText 和 pageIndex
      const [examSetRow] = await db.select().from(examSets).where(eq(examSets.id, input.examSetId)).limit(1);
      let bookExtractedText: string | null = null;
      let bookPageIndex: Array<{ page: number; startChar: number; endChar: number; text?: string }> | null = null;
      if (examSetRow?.smartBookId) {
        const [bookRow] = await db.select({
          extractedText: smartBooks.extractedText,
          pageIndex: smartBooks.pageIndex,
        }).from(smartBooks).where(eq(smartBooks.id, examSetRow.smartBookId)).limit(1);
        if (bookRow) {
          bookExtractedText = bookRow.extractedText ?? null;
          bookPageIndex = bookRow.pageIndex as typeof bookPageIndex ?? null;
        }
      }

      // 解析參考頁碼字串，回傳頁碼陣列，如 "P. 1-10~11" => [10, 11]
      function parseReferencePages(ref: string | null | undefined): number[] {
        if (!ref) return [];
        const pages: number[] = [];
        // 匹配如 1-10~11, 1-10, 1-10~12, P.1-10~11 等格式
        const match = ref.match(/(\d+)-(\d+)(?:~(\d+))?/);
        if (match) {
          const start = parseInt(match[2]);
          const end = match[3] ? parseInt(match[3]) : start;
          for (let p = start; p <= end; p++) pages.push(p);
        }
        return pages;
      }

      // 從 pageIndex 和 extractedText 提取指定頁碼的文字
      function getPageText(pages: number[]): string {
        if (!bookExtractedText || !bookPageIndex || pages.length === 0) return '';
        const relevant = bookPageIndex.filter(p => pages.includes(p.page));
        if (relevant.length === 0) return '';
        const startChar = Math.min(...relevant.map(p => p.startChar));
        const endChar = Math.max(...relevant.map(p => p.endChar));
        return bookExtractedText.substring(startChar, Math.min(endChar, startChar + 3000));
      }

      let done = 0;
      let failed = 0;
      for (const q of allQuestions) {
        try {
          // 從講義提取對應頁碼內容
          const refPages = parseReferencePages(q.referencePages);
          const lectureContent = getPageText(refPages);

          const prompt = `你是一位專業的考試出題專家。請根據以下講義內容，將原申論題改寫為單選題格式。

【原申論題】
${q.questionText}

${lectureContent ? `【講義內容（第 ${refPages.join('~')} 頁）】
${lectureContent}
` : ''}
【要求】
1. 將申論題改寫為適合單選的題目文字（如「下列何者正確？」格式）
2. 生成 4 個選項（A/B/C/D），正確答案必須來自講義內容
3. 其他三個選項是合理的干擾選項（相似但不正確）
4. 選項長度相近，避免明顯長短差異
5. 正確答案位置隨機（不要固定在 A）

請以 JSON 格式回傳：
{
  "questionText": "改寫後的選擇題題目",
  "options": [{"key": "A", "text": "..."}, {"key": "B", "text": "..."}, {"key": "C", "text": "..."}, {"key": "D", "text": "..."}],
  "correctKey": "正確選項代號"
}`;

          const response = await invokeLLM({
            messages: [
              { role: 'system', content: '你是一位專業的考試出題專家，擅長根據講義內容將申論題改寫為選擇題。正確答案必須來自講義內容。必須回傳有效的 JSON。' },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_object' },
          });

          const raw = response?.choices?.[0]?.message?.content;
          if (!raw) { failed++; continue; }

          let parsed: { questionText?: string; options: Array<{ key: string; text: string }>; correctKey: string };
          try { parsed = JSON.parse(raw); } catch { failed++; continue; }

          if (!parsed.options || parsed.options.length !== 4 || !parsed.correctKey) { failed++; continue; }

          await db.update(examSetQuestions)
            .set({
              questionType: 'choice',
              questionText: parsed.questionText || q.questionText,
              options: JSON.stringify(parsed.options),
              answerText: parsed.correctKey,
              hasAnswer: 1,
              updatedAt: Date.now(),
            })
            .where(eq(examSetQuestions.id, q.id));
          done++;
        } catch {
          failed++;
        }
      }

      return { success: true, total: allQuestions.length, done, failed };
    }),
});

// =============================================
// 學生端 Router
// =============================================
export const examSetStudentRouter = router({

  // 取得某本書已發布的考古題集列表
  listSets: protectedProcedure
    .input(z.object({ smartBookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const sets = await db.select().from(examSets)
        .where(and(eq(examSets.smartBookId, input.smartBookId), eq(examSets.isPublished, 1)))
        .orderBy(asc(examSets.sortOrder), desc(examSets.createdAt));
      // 為每個考古題集計算題目數量
      const setsWithCount = await Promise.all(sets.map(async (s) => {
        const qs = await db.select({ id: examSetQuestions.id }).from(examSetQuestions)
          .where(eq(examSetQuestions.examSetId, s.id));
        return { ...s, questionCount: qs.length };
      }));
      return setsWithCount;
    }),

  // 取得某考古題集的題目（學生練習用）
  listQuestions: protectedProcedure
    .input(z.object({ examSetId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 學生端只顯示選擇題（簡答題在「精選簡答」區練習）
      const questions = await db.select().from(examSetQuestions)
        .where(and(eq(examSetQuestions.examSetId, input.examSetId), eq(examSetQuestions.questionType, 'choice')))
        .orderBy(asc(examSetQuestions.sortOrder), asc(examSetQuestions.id));
      if (questions.length === 0) return [];
      const qIds = questions.map(q => q.id);
      const subQs = await db.select().from(examSetSubQuestions)
        .where(inArray(examSetSubQuestions.questionId, qIds))
        .orderBy(asc(examSetSubQuestions.sortOrder));
      // 取得該學生的錯題本記錄
      const wrongRecords = await db.select().from(examWrongBook)
        .where(and(eq(examWrongBook.userId, ctx.user.id), inArray(examWrongBook.questionId, qIds)));
      // 取得筆記
      const notes = await db.select().from(examNotes)
        .where(and(eq(examNotes.userId, ctx.user.id), inArray(examNotes.questionId, qIds)));

      return questions.map(q => ({
        ...q,
        subQuestions: subQs.filter(s => s.questionId === q.id),
        wrongRecord: wrongRecords.find(w => w.questionId === q.id) ?? null,
        note: notes.find(n => n.questionId === q.id) ?? null,
      }));
    }),

  // 學生提交答案（AI 比對分析）
  submitAnswer: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      userAnswer: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [q] = await db.select().from(examSetQuestions).where(eq(examSetQuestions.id, input.questionId));
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });

      let isCorrect = false;
      let feedback = "";

      if (q.questionType === "choice") {
        // 選擇題：直接比對答案
        const correct = (q.answerText ?? "").trim().toUpperCase();
        const userAns = input.userAnswer.trim().toUpperCase();
        isCorrect = correct === userAns;
        if (isCorrect) {
          feedback = `✅ 答對了！正確答案是 **${correct}**。\n\n${q.explanation ?? ""}`;
        } else {
          feedback = `❌ 答錯了。你選了 **${userAns}**，正確答案是 **${correct}**。\n\n${q.explanation ?? "請參考講義相關章節複習。"}`;
        }
      } else {
        // 簡答題：AI 比對分析
        const hasStandardAnswer = q.hasAnswer && q.answerText;
        const systemPrompt = `你是一位嚴謹但有溫度的考試評閱老師。請比較學生的答案與標準答案，給出詳細的分析回饋。

請用繁體中文回答，格式如下：
## 答題分析
（說明學生答案與標準答案的比較，哪些地方答對了、哪些地方遺漏了、哪些地方有誤）

## 重點提醒
（補充學生需要加強的概念）`;

        const userPrompt = hasStandardAnswer
          ? `題目：${q.questionText}\n\n標準答案：${q.answerText}\n\n學生答案：${input.userAnswer}\n\n請分析學生答案與標準答案的差異。`
          : `題目：${q.questionText}\n\n${q.referencePages ? `（參考講義${q.referencePages}）` : ""}\n\n學生答案：${input.userAnswer}\n\n請根據題目要求評估學生答案的完整性和正確性。`;

        const response = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ]
        });
        feedback = (response.choices?.[0]?.message?.content as string) ?? "AI 分析失敗，請稍後再試。";

        // 簡答題根據 AI 判斷是否正確（預設為需複習）
        isCorrect = false;
      }

      // 更新錯題本
      const now = Date.now();
      const [existing] = await db.select().from(examWrongBook)
        .where(and(eq(examWrongBook.userId, ctx.user.id), eq(examWrongBook.questionId, input.questionId)));

      if (!isCorrect) {
        if (existing) {
          await db.update(examWrongBook)
            .set({ wrongCount: existing.wrongCount + 1, lastAnswer: input.userAnswer, lastAnsweredAt: now, isResolved: 0 })
            .where(eq(examWrongBook.id, existing.id));
        } else {
          await db.insert(examWrongBook).values({
            userId: ctx.user.id,
            questionId: input.questionId,
            examSetId: q.examSetId,
            wrongCount: 1,
            lastAnswer: input.userAnswer,
            lastAnsweredAt: now,
            isResolved: 0,
            createdAt: now,
          });
        }
      } else if (existing && !existing.isResolved) {
        // 答對了，標記為已掌握
        await db.update(examWrongBook)
          .set({ isResolved: 1, resolvedAt: now, lastAnswer: input.userAnswer, lastAnsweredAt: now })
          .where(eq(examWrongBook.id, existing.id));
      }

      return { isCorrect, feedback };
    }),

  // 取得學生的錯題本
  getWrongBook: protectedProcedure
    .input(z.object({
      smartBookId: z.number().optional(),
      includeResolved: z.boolean().default(false),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const conditions = [eq(examWrongBook.userId, ctx.user.id)];
      if (!input.includeResolved) conditions.push(eq(examWrongBook.isResolved, 0));

      const wrongRecords = await db.select().from(examWrongBook)
        .where(and(...conditions))
        .orderBy(desc(examWrongBook.lastAnsweredAt));

      if (wrongRecords.length === 0) return [];

      const qIds = wrongRecords.map(w => w.questionId);
      const questions = await db.select().from(examSetQuestions)
        .where(inArray(examSetQuestions.id, qIds));

      // 若有指定書本，過濾
      let filteredRecords = wrongRecords;
      if (input.smartBookId) {
        const setIds = await db.select({ id: examSets.id }).from(examSets)
          .where(eq(examSets.smartBookId, input.smartBookId));
        const setIdSet = new Set(setIds.map(s => s.id));
        filteredRecords = wrongRecords.filter(w => setIdSet.has(w.examSetId));
      }

      // 取得筆記
      const notes = await db.select().from(examNotes)
        .where(and(eq(examNotes.userId, ctx.user.id), inArray(examNotes.questionId, qIds)));

      return filteredRecords.map(w => ({
        ...w,
        question: questions.find(q => q.id === w.questionId) ?? null,
        note: notes.find(n => n.questionId === w.questionId) ?? null,
      }));
    }),

  // 標記錯題為已掌握
  resolveWrong: protectedProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.update(examWrongBook)
        .set({ isResolved: 1, resolvedAt: Date.now() })
        .where(and(eq(examWrongBook.userId, ctx.user.id), eq(examWrongBook.questionId, input.questionId)));
      return { success: true };
    }),

  // 儲存/更新筆記
  saveNote: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      noteText: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const now = Date.now();
      const [existing] = await db.select().from(examNotes)
        .where(and(eq(examNotes.userId, ctx.user.id), eq(examNotes.questionId, input.questionId)));
      if (existing) {
        await db.update(examNotes)
          .set({ noteText: input.noteText, updatedAt: now })
          .where(eq(examNotes.id, existing.id));
      } else {
        await db.insert(examNotes).values({
          userId: ctx.user.id,
          questionId: input.questionId,
          noteText: input.noteText,
          createdAt: now,
          updatedAt: now,
        });
      }
      return { success: true };
    }),

  // 刪除筆記
  deleteNote: protectedProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.delete(examNotes)
        .where(and(eq(examNotes.userId, ctx.user.id), eq(examNotes.questionId, input.questionId)));
      return { success: true };
    }),

  // 取得書本下所有已發布考古題集的簡答題（對應「歷屆考題簡答」 Tab）
  listEssayQuestions: protectedProcedure
    .input(z.object({ smartBookId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得所有已發布的考古題集
      const sets = await db.select().from(examSets)
        .where(and(eq(examSets.smartBookId, input.smartBookId), eq(examSets.isPublished, 1)));
      if (sets.length === 0) return [];

      const setIds = sets.map(s => s.id);
      // 只取簡答題
      const questions = await db.select().from(examSetQuestions)
        .where(and(
          inArray(examSetQuestions.examSetId, setIds),
          eq(examSetQuestions.questionType, 'essay')
        ))
        .orderBy(asc(examSetQuestions.sortOrder), asc(examSetQuestions.id));

      if (questions.length === 0) return [];

      // 加入考古題集資訊
      return questions.map(q => ({
        ...q,
        examSetTitle: sets.find(s => s.id === q.examSetId)?.title ?? '',
        examSetYearRange: sets.find(s => s.id === q.examSetId)?.yearRange ?? '',
      }));
    }),

  // 手動加入錯題本（不需提交答案，直接標記為需要複習）
  addToWrongBook: protectedProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [q] = await db.select().from(examSetQuestions).where(eq(examSetQuestions.id, input.questionId));
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      const now = Date.now();
      const [existing] = await db.select().from(examWrongBook)
        .where(and(eq(examWrongBook.userId, ctx.user.id), eq(examWrongBook.questionId, input.questionId)));
      if (existing) {
        await db.update(examWrongBook)
          .set({ wrongCount: existing.wrongCount + 1, lastAnsweredAt: now, isResolved: 0 })
          .where(eq(examWrongBook.id, existing.id));
      } else {
        await db.insert(examWrongBook).values({
          userId: ctx.user.id,
          questionId: input.questionId,
          examSetId: q.examSetId,
          wrongCount: 1,
          lastAnswer: '',
          lastAnsweredAt: now,
          isResolved: 0,
          createdAt: now,
        });
      }
      return { success: true };
    }),

  // 考點趨勢分析（AI 分析所有考古題集的題目）
  analyzeTrend: protectedProcedure
    .input(z.object({ smartBookId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得所有已發布的考古題集
      const sets = await db.select().from(examSets)
        .where(and(eq(examSets.smartBookId, input.smartBookId), eq(examSets.isPublished, 1)));
      if (sets.length === 0) return { analysis: '目前尚未有已發布的考古題集，無法進行分析。' };

      const setIds = sets.map(s => s.id);
      const questions = await db.select({
        id: examSetQuestions.id,
        questionText: examSetQuestions.questionText,
        sourceYear: examSetQuestions.sourceYear,
        sourceExam: examSetQuestions.sourceExam,
        questionType: examSetQuestions.questionType,
        referencePages: examSetQuestions.referencePages,
      }).from(examSetQuestions)
        .where(inArray(examSetQuestions.examSetId, setIds))
        .orderBy(asc(examSetQuestions.sourceYear));

      if (questions.length === 0) return { analysis: '考古題集內尚無題目，無法進行分析。' };

      // 整理題目資訊給 AI（最多取 200 題避免 token 超限）
      const sample = questions.slice(0, 200);
      const questionSummary = sample.map((q, i) =>
        `[${i + 1}] 年份:${q.sourceYear ?? '不明'} 考試:${q.sourceExam ?? '不明'} 題型:${q.questionType === 'choice' ? '選擇題' : '簡答題'} 題目:${(q.questionText ?? '').slice(0, 80)}`
      ).join('\n');

      const prompt = `以下是一本考試用書的考古題列表（共 ${questions.length} 道，以下為前 ${sample.length} 道範例）：

${questionSummary}

請以繁體中文分析並輸出以下內容：

## 📊 年份分布
列出每年的出題數量和占比。

## 🔥 高頻考點 TOP 10
列出出現頻率最高的 10 個考點主題，說明出現次數和對應年份。

## 💡 複習建議
根據趨勢分析，建護學生優先複習哪些主題，以及常見的出題角度。`;

      const response = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一位考試趨勢分析專家，擅長從大量考古題中挖揘考點趨勢和高頻考點。' },
          { role: 'user', content: prompt },
        ],
      });

      const analysis = response?.choices?.[0]?.message?.content ?? '分析失敗，請稍後再試。';
      return { analysis };
    }),
});
