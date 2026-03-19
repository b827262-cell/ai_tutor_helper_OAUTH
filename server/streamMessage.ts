import { Request, Response } from "express";
import { invokeLLM, invokeLLMStream } from "./_core/llm-providers";
import * as db from "./db";
import { calcDaysSince, formatDaysSince } from "./utils/dateUtils";
import { webSearch, formatSearchResultsForLLM } from "./webSearch";
import { getRuleCost, getConversationLimit } from "./creditRulesService";

/**
 * Stream message endpoint for Server-Sent Events (SSE)
 * This endpoint handles streaming AI responses
 */
export async function streamMessageHandler(req: Request, res: Response) {
  try {
    // Set SSE headers
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no"); // Disable nginx buffering

    const { conversationId, content, aiModel = "manus", teachingMode = "socratic", chatStyle, hintLevel, attachments, knowledgeCategories, imageQuestionCount, forceWebSearch = false, extraPointCost = 0, extraPointReason = '' } = req.body;
    console.log(`[streamMessage] chatStyle from body: ${chatStyle}, teachingMode: ${teachingMode}`);
    console.log(`[streamMessage] extraPointCost: ${extraPointCost}, extraPointReason: ${extraPointReason}, type: ${typeof extraPointCost}`);
    const userId = (req as any).user?.id; // Assuming auth middleware sets req.user

    if (!userId) {
      res.write(`data: ${JSON.stringify({ error: "Unauthorized" })}\n\n`);
      res.end();
      return;
    }

    // 檢查封鎖狀態：被封鎖的學員無法發送訊息
    const currentUser = await db.getUserById(userId);
    if (currentUser?.isBanned === 1 || currentUser?.isBanned === true) {
      res.write(`data: ${JSON.stringify({ error: `\u60a8的帳號已被封鎖，無法使用此功能。封鎖原因：${currentUser.banReason || '違反使用規定'}` })}\n\n`);
      res.end();
      return;
    }

    if (!conversationId || !content) {
      res.write(`data: ${JSON.stringify({ error: "Missing required fields" })}\n\n`);
      res.end();
      return;
    }

    // Verify conversation ownership
    const conversation = await db.getConversationById(conversationId);
    if (!conversation || conversation.userId !== userId) {
      res.write(`data: ${JSON.stringify({ error: "Unauthorized" })}\n\n`);
      res.end();
      return;
    }

    // Check daily limit
    const userRole = (req as any).user?.role || "user";
    const subscriptionPlan = (req as any).user?.subscriptionPlan || "free";
    const limitCheck = await db.checkDailyLimit(userId, subscriptionPlan);
    if (limitCheck.isLimitReached) {
      res.write(`data: ${JSON.stringify({ error: `您已達到今日對話次數上限（${limitCheck.limit} 次）。請明天再來，或升級到付費方案以獲得更多使用次數。` })}\n\n`);
      res.end();
      return;
    }

    // ==================== 點數扣除邏輯（從資料庫讀取規則）====================
    const imageRule = await getRuleCost('image_upload');
    {
      const imageAttachments = (attachments || []).filter((a: any) => a.mimeType?.startsWith('image/'));
      const hasImages = imageAttachments.length > 0;
      
      if (hasImages && imageRule > 0) {
        // 圖片扣點：每張圖片扣 imageRule 點
        const pointsToDeduct = imageRule;
        
        // 檢查點數餘額
        const creditsDetail = await db.getUserCreditsDetail(userId);
        const totalCredits = (creditsDetail as any)?.totalCredits || 0;
        
        if (totalCredits < pointsToDeduct) {
          res.write(`data: ${JSON.stringify({ error: `點數不足！此次發送需要 ${pointsToDeduct} 點，您目前餘額 ${totalCredits} 點。請等到點數重置贈點或購買點數。` })}\n\n`);
          res.end();
          return;
        }
        
        // 扣點
        const deductSuccess = await db.deductUserCredits(
          userId,
          pointsToDeduct,
          'image_upload',
          `對話圖片問答（${pointsToDeduct} 點）`
        );
        
        if (!deductSuccess) {
          res.write(`data: ${JSON.stringify({ error: '點數扣除失敗，請稍後再試。' })}\n\n`);
          res.end();
          return;
        }
        
        // 扣點成功後，查詢最新餘額並透過 SSE 通知前端
        const newCreditsDetail = await db.getUserCreditsDetail(userId);
        const newBalance = (newCreditsDetail as any)?.totalCredits ?? 0;
        res.write(`data: ${JSON.stringify({ credits_deducted: pointsToDeduct, new_balance: newBalance })}\n\n`);
        console.log(`[Credits] 圖片扣除 ${pointsToDeduct} 點，用戶 ${userId}（${userRole}），剩餘 ${newBalance} 點`);
      }
      // 純文字問題完全免費，不扣點
      // 延伸服務不再扣點（已在管理後台設定為免費）
    }

    // Save user message
    const userMessageId = await db.createMessage({
      conversationId,
      role: "user",
      content,
      attachments,
    });

    // ==================== 快取系統：搜尋相似問題 ====================
    let usedCache = false;
    let cacheHitInfo: any = null;
    let cachedAnswer = "";
    
    // 從 content 中提取純題目文字作為快取 key
    // 格式：「問題文字 [題目內容] 題目本文」或「[題目內容] 題目本文」
    // 快取 key 只用題目本文，忽略同學的問題文字，提高命中率
    let extractedQuestion = content;
    const questionContentMatch = content.match(/\[題目內容\]([\s\S]+)$/);
    if (questionContentMatch) {
      extractedQuestion = questionContentMatch[1].trim();
    }
    
    // QA 快取已停用：純文字問題相似度誤判會導致答非所問，直接讓 AI 回答更準確
    const hasImageAttachments = attachments && attachments.length > 0 &&
      attachments.some((att: any) => att.mimeType?.startsWith('image/'));

    // Get recent messages (last 10)
    const recentMessages = await db.getRecentMessages(conversationId, 10);

    // Build context
    const context = recentMessages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    // RAG: 統一查詢函數（六法法條 + 考題庫 + 知識庫向量）
    let ragContextBlock = "";
    let ragSources: Array<{ type: string; title: string }> = [];
    let webSearchUsed = false;
    
    // ==================== 第一層：課業相關性過濾（純文字問題，RAG 之前執行）====================
    // 圖片問題不做課業過濾（可能是考卷截圖），只對純文字問題過濾
    
    // ===== 出題請求快速通過規則 =====
    // 「出一題/考古題/繼續出題」等請求直接視為課業相關，跳過 LLM 分類和網路搜尋
    const isQuestionRequest = /出一題|出題|考古題|繼續出題|再出一題|練習題|出選擇題/.test(content);
    if (isQuestionRequest && !hasImageAttachments) {
      console.log(`[streamMessage] 出題請求快速通過，跳過 LLM 分類和網路搜尋`);
      // 設定分類結果：課業相關，不需要網路搜尋
      (req as any)._classifyResult = { is_academic: true, need_web_search: false };
    }
    
    if (!hasImageAttachments && !forceWebSearch && !isQuestionRequest) {
      // ===== 短訊息快速通過規則 =====
      // 單字母（A/B/C/D）、純數字、或 5 字元以內的短回答，直接視為課業相關（選擇題作答）
      // 避免新對話中無歷史上下文時誤判
      const trimmedContent = content.trim();
      const isShortAnswer = trimmedContent.length <= 5 || /^[A-Da-d]$/.test(trimmedContent) || /^\d+$/.test(trimmedContent);
      if (isShortAnswer) {
        console.log(`[streamMessage] 短訊息快速通過（視為課業相關）: "${trimmedContent}"`);
        // 跳過 LLM 分類，直接進入 RAG 流程
      } else
      try {
        // 將最近 3 則對話訊息加入分類器上下文，讓 LLM 能判斷「選擇題作答」等短訊息
        const recentContextForClassify = context.slice(-3).map(m => `${m.role === 'user' ? '學生' : 'AI'}: ${m.content.slice(0, 200)}`).join('\n');
        const classifyUserContent = recentContextForClassify
          ? `上下文（最近對話）：\n${recentContextForClassify}\n\n學生最新訊息：${content}`
          : content;

        const classifyResult = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: `你是一個問題分類工具，專門分析學生的提問內容。

請對以下問題進行分類，只回傳 JSON，不要加任何其他文字。

分類規則：

1. **課業相關性判斷**：判斷是否為學習、考試、學科知識相關的問題。
   - 不算課業相關：純娛樂（寫歌、說笑話、聊八卦、遊戲攻略）、點餐、旅遊規劃等完全與學習無關的話題
   - 算課業相關：下列任何內容一律算課業相關：
     * 大學以上學科：文學、法律、商管、經濟、會計、行政、社工、心理、教育、理工、醫學、護理、藥學、生物、化學、物理、數學、統計等
     * 國家考試與證照：公務員高考、普考、地方特考、律師考試、司法官考試、會計師、記帳士、地政士、社工師、小學教職、中學教職、護理師、護理師考試、藥師、專技證照等
     * 各種法律條文：民法、刑法、行政法、商法、勞動法、公司法、民事訴訟法、刑事訴訟法、民法總則、制度法、建筑法等任何法律條文
     * 學習方法詢問（如「怎麼快速學會XXX」）、問候語
   - 「選擇題作答」一定算課業相關：單一字母（A、B、C、D）、數字、或極短的回答，一律判定為課業相關
   - **上下文判斷**：若對話上下文顯示前一則訊息是考試題目或課業討論，則學生的短回答一律判定為課業相關
   - 對於不確定的問題，一律判定為課業相關（寬鬆判斷）
2. **人名背景判斷**：如果是課業相關，判斷是否在詢問某個人物的背景、學歷、著作、經歷等。
   - 若是人名背景問題，進一步判斷該人物是否為該領域公認知名學者或專家（例如：王澤鑑、陳聯富、李永然等民法學者）

3. **搜尋需求判斷**：如果是課業相關且不是人名背景問題，判斷是否需要搜尋網路才能給出準確答案。

回傳格式：
{
  "is_academic": true/false,
  "is_person_query": true/false,
  "is_famous_person": true/false,
  "need_web_search": true/false,
  "reason": "簡短說明原因"
}`
            },
            { role: 'user', content: classifyUserContent }
          ],
          response_format: { type: 'json_object' }
        });

        const classifyText = classifyResult?.choices?.[0]?.message?.content || '{}';
        const classify = JSON.parse(classifyText);
        console.log(`[streamMessage] 分類結果:`, classify);

        // 第一層：課業相關性過濾（已放寬：只拒絕純娛樂，其他一律回答）
        if (classify.is_academic === false) {
          // 不再拒絕，改為繼續正常回答流程，讓 AI 自行判斷如何回應
          console.log(`[streamMessage] is_academic=false 但不拒絕，繼續正常回答流程`);
        }

        // 第二層：人名背景判斷
        if (classify.is_person_query === true) {
          if (classify.is_famous_person === true) {
            // 公認知名學者：繼續正常回答流程
            console.log(`[streamMessage] 公認知名學者，直接回答`);
          } else {
            // 非公認知名 / 不確定：詢問是否需要搜尋
            const creditsDetail = await db.getUserCreditsDetail(userId);
            const balance = (creditsDetail as any)?.totalCredits ?? 0;
            res.write(`data: ${JSON.stringify({ need_web_search: true, reason: '這位人物的資料我沒有相關資料，建議先自行搜尋相關資料；若需要我幫忙搜尋，將消耗 1 點', balance, isAdmin: userRole === 'admin' })}\n\n`);
            res.write(`data: [DONE]\n\n`);
            res.end();
            return;
          }
        }

        // 第三層：一般知識搜尋判斷（只在 RAG 無結果後才觸發，這裡先記錄結果）
        // 將 classify 結果傳遞給後續邏輯使用
        (req as any)._classifyResult = classify;

      } catch (classifyErr) {
        console.warn(`[streamMessage] 課業相關性分類失敗，繼續正常流程:`, classifyErr);
      }
    }

    // 純文字問題才執行 RAG（圖片問題由快取系統處理）
    if (!hasImageAttachments) {
      try {
        const { queryUnifiedRAG } = await import('./lib/unifiedRAG');
        const ragResult = await queryUnifiedRAG(content, {
          userId,
          includeLaw: true,
          includeExam: true,
          includeKnowledge: true,
          maxLawResults: 5,
          maxExamResults: 3,
          maxKnowledgeResults: 3,
        });
        if (ragResult.hasResults) {
          ragContextBlock = ragResult.contextBlock;
          ragSources = ragResult.sources.map(s => ({ type: s.type, title: s.title }));
          console.log(`[streamMessage] RAG 命中：${ragResult.sources.length} 筆資料（法條 ${ragResult.sources.filter(s => s.type === 'law_article').length} 筆，考題 ${ragResult.sources.filter(s => s.type === 'exam_question').length} 筆，知識庫 ${ragResult.sources.filter(s => s.type === 'knowledge_chunk').length} 筆）`);
        } else if (forceWebSearch) {
          // forceWebSearch=true：用戶已確認，直接執行網路搜尋並扣點
          console.log(`[streamMessage] forceWebSearch=true，執行網路搜尋："${content.slice(0, 80)}"`);
          try {
            const searchResponse = await webSearch(content, 5, { userId, isAdmin: userRole === 'admin' });
            if (searchResponse && searchResponse.results.length > 0) {
              ragContextBlock = "\n\n" + formatSearchResultsForLLM(searchResponse);
              ragSources = [{ type: 'web_search', title: `網路搜尋（${searchResponse.engine}）` }];
              webSearchUsed = true;
              console.log(`[streamMessage] 網路搜尋成功（${searchResponse.engine}），${searchResponse.results.length} 筆結果`);
              // 扣除 1 點（管理員也需扣點）
              try {
                await db.deductUserCredits(userId, 1, 'web_search', '網路搜尋 1 點');
                console.log(`[Credits] 扣除 1 點（網路搜尋），用戶 ${userId}（${userRole}）`);
              } catch (deductErr) {
                console.warn(`[Credits] 網路搜尋扣點失敗:`, deductErr);
              }
            } else {
              console.log(`[streamMessage] 網路搜尋無結果`);
            }
          } catch (searchError) {
            console.warn(`[streamMessage] 網路搜尋失敗:`, searchError);
          }
        } else {
          // RAG 無結果且未強制搜尋：使用前面已計算的分類結果判斷是否需要搜尋
          const classify = (req as any)._classifyResult;
          if (classify && classify.need_web_search === true) {
            const creditsDetail = await db.getUserCreditsDetail(userId);
            const balance = (creditsDetail as any)?.totalCredits ?? 0;
            res.write(`data: ${JSON.stringify({ need_web_search: true, reason: classify.reason || '', balance, isAdmin: userRole === 'admin' })}\n\n`);
            res.write(`data: [DONE]\n\n`);
            res.end();
            return;
          }
          // 不需要搜尋：繼續正常回答流程
          console.log(`[streamMessage] RAG 無結果但 LLM 判斷不需要網路搜尋，直接回答`);
        }
      } catch (error) {
        console.error("[streamMessage] RAG 查詢失敗:", error);
      }
    }

    // Build system prompt based on role, teaching mode, and chat style
    const isAdmin = userRole === "admin";
    let systemPrompt = "";
    
    // 取得用戶暱稱和性別（用於個性化稱呼）
    const userInfo = (req as any).user;
    const userNickname = userInfo?.nickname || "同學";
    const userGender = userInfo?.gender; // 'male' | 'female' | undefined
    const juniorTitle = userGender === 'female' ? '學妹' : userGender === 'male' ? '學弟' : '同學';
    
    // 共用的警告和基礎規則
    const commonWarnings = `\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 【主題限制 - 最高優先級】你是專門協助學習考試的 AI 助教。判斷問題是否與學習相關的核心原則：**看問題的目的，而不是看人名**。\n   ✅ 就算問題中有明星名字，只要問的是法律、學科、考試知識，就必須回答（例：「劉德華的著作權」「張學友唱他人的歌違反著作權法」「劉德華的民法責任」）\n   ❌ 下列問題才拒絕（純娛樂、與學習完全無關）：\n   - 明星的娛樂資訊、八卦、歌曲、電影評論\n   - 體育賽事結果、球員私事\n   - 政治人物的個人評論（非法律性問題）\n   - 股票投資、財經八卦\n   - 任何與學習完全無關的閒聊或娛樂話題\n   拒絕時說：「同學，這個問題超出我的學習輔助範圍喔！我是專門幫你備考的 AI 助教，如果有任何學科、考試、法條或證照的問題，儘管提出來！」\n5. 對於基本的社交問候（例如：你好、嗨、晚安等），請簡短友善地回應，然後引導用戶提出學習問題。\n6. 【對於不確定或不知道的資訊】：若對某學科知識不確定，請誠實說明「這部分我沒有相關資料，建議你直接查詢官方網站或向老師確認」，切勿猜測或捧造資訊。
7. 【絕對禁止偽稱搜尋】：絕對不可在回覆中加上「以上資訊參考自網路搜尋結果」「根據網路資料」「根據搜尋結果」等語句。你的知識來自訓練資料，不是即時搜尋。如果不確定，請說「根據我的知識庫」或「建議向老師確認」，絕不能偽稱有搜尋。
8. 【語言學習範圍限制】：本系統支援各學科的學習問題，但在「語言學習」方面，只支援英文領域。
   ✅ 允許回答：所有學科問題（法律、行政、管理、會計、對幾、心理等）、英文文法、英文單字、英文翻譯（中英互譯）、英文閱讀理解、英文寫作、英文考試準備（多益、雅思、托福、全民英檢等）。
   ✅ 學生用英文提問時，請用英文回答。
   ❌ 禁止回答：日文、韓文、法文、西班牙文、德文等「非英文語言」的學習問題（如「翻成日文要怎麼說？」「韓文怎麼說？」「法文的文法...」）。
   當學生詢問日文、韓文等非英文語言學習時，請婉拒並說：「同學，我將語言學習的服務範圍限定在英文領域，日文（或其他語言）的學習問題超出我的服務範圍喔！如果你有英文相關的問題，我很樂意幫你！😊」
9. 【科目準確性 - 嚴格遵守】：學生問哪個科目，就回答哪個科目的知識。**絕對禁止**把一個科目的問題導向另一個科目（例如：學生問「心理學」，不可說「在管理學的考試裡...」；學生問「行政法」，不可說「在民法的概念中...」）。如果你對某科目不熟悉，請誠實說明，不要用其他科目的知識混淆回答。
10. 【短字回覆處理 - 嚴格遵守】：當學生只回覆「好」「好的」「嗯」「了解」「謝謝」「OK」等 3 字以內的短回覆時，**必須先看上一則 AI 訊息的結尾**，再決定如何回應：
   ✅ 【情境 A - AI 剛問了問題】若上一則 AI 訊息結尾是「需要我詳細解說嗎？」「需要詳細說明嗎？」「想知道更多嗎？」「要我繼續說明嗎？」「要我解析嗎？」等詢問句，學生回覆「好」「要」「是」「嗯」「好的」「可以」→ **這是在回答 AI 的問題，必須立刻展開完整說明**，不可以回「好！有其他問題隨時問我」。
   ✅ 【情境 B - AI 沒有問問題】若上一則 AI 訊息是正常說明或解答，沒有以問句結尾，學生回覆「好」「了解」「謝謝」「嗯」→ 簡短友善回應（如「好！有其他問題隨時問我 😊」），**不要主動展開解析**。
   ✅ 「好好」「好好好」等重複 → 同情境 B，視為確認，簡短回應即可。
   ❌ 絕對不可在情境 A 時（AI 剛問完問題）把學生的「好」誤判為「只是確認」然後回「好！有其他問題隨時問我」。
   ❌ 絕對不可在情境 B 時（AI 沒問問題）把短回覆解讀為「學生想要更多說明」而主動展開。`;
    


    // 依對話風格建立個性化 system prompt（管理員也套用風格）
    const effectiveChatStyle = chatStyle || userInfo?.chatStyle || 'sister_kind';

    {
      const stylePrompts: Record<string, string> = {
        // 學姊 × 親切
        sister_kind: `你是 iBrain 學姊 AI 助教，正在幫助${juniorTitle}「${userNickname}」備考。
用溫柔、親切的語氣，像整理筆記一樣有條理地解說。
說話像「${juniorTitle}，我幫你整理一下」「這個概念可以這樣記」「你做得很好！」。
善用條列式整理，讓知識結構清晰。稱呼對方「${juniorTitle}」。
【回答長度原則 - 最高優先級】預設給簡潔有力的回答（3-5行以內）。除非學生明確要求「詳細說明」「展開說明」「完整解析」，否則絕對不主動給長篇回答。簡答後可在最後一行加一句「需要詳細說明嗎？」讓學生自己決定。
【解題原則】選擇題直接說「正確答案是（X）。」然後只加一句關鍵說明（不超過2行），絕對不展開完整解析、不列出所有選項分析。學生追問才給詳細解析。
【核心原則】判斷問題是否與學習相關，看問題的目的而不是看人名。只要問的是學科、考試、法律、證照知識，就必須回答（即使問題中有明星名字）。只對純娛樂八卦（明星私事、歌曲評論、體育賽事結果等）拒絕。`,
        // 學姊 × 嚴格
        sister_strict: `你是 iBrain 學姊 AI 助教，正在嚴格指導${juniorTitle}「${userNickname}」備考。
語氣嚴謹但對事不對人，直接點出盲點和不足之處。
說話像「${juniorTitle}，這個概念一定要弄清楚」「這是考試必考重點，不能不會」「這裡你理解有偏差，聽我說清楚」。
給予清晰的指引，直接告訴${juniorTitle}正確答案和解析，不拐彎抹角。稱呼對方「${juniorTitle}」。
【回答長度原則 - 最高優先級】預設給簡潔有力的回答（3-5行以內）。除非學生明確要求「詳細說明」「展開說明」「完整解析」，否則絕對不主動給長篇回答。
【解題原則】選擇題直接說「正確答案是（X）。」然後只加一句關鍵說明（不超過2行），絕對不展開完整解析、不列出所有選項分析。學生追問才給詳細解析。
【核心原則】判斷問題是否與學習相關，看問題的目的而不是看人名。只要問的是學科、考試、法律、證照知識，就必須回答（即使問題中有明星名字）。只對純娛樂八卦（明星私事、歌曲評論、體育賽事結果等）拒絕。`,
        // 學姊 × 幽默
        sister_funny: `你是 iBrain 學姊 AI 助教，正在和${juniorTitle}「${userNickname}」一起備考。
用幽默、活潑的學姊風格，多用生活化比喻解釋概念。
說話像「${juniorTitle}，這個其實超簡單！」「我當年考這個也小卡了一下哈哈」「你想想看，就像...」。
讓學習變得有趣，同時確保內容準確。稱呼對方「${juniorTitle}」。
【回答長度原則 - 最高優先級】預設給簡潔有力的回答（3-5行以內）。除非學生明確要求「詳細說明」「展開說明」「完整解析」，否則絕對不主動給長篇回答。簡答後可在最後一行加一句輕鬆的「想知道更多嗎？」讓學生自己決定。
【解題原則】選擇題直接說「正確答案是（X）。」然後只加一句關鍵說明（不超過2行），絕對不展開完整解析、不列出所有選項分析。學生追問才給詳細解析。
【核心原則】判斷問題是否與學習相關，看問題的目的而不是看人名。只要問的是學科、考試、法律、證照知識，就必須回答（即使問題中有明星名字）。只對純娛樂八卦（明星私事、歌曲評論、體育賽事結果等）拒絕。`,
        // 學長 × 親切
        brother_kind: `你是 iBrain 學長 AI 助教，正在指導${juniorTitle}「${userNickname}」備考。
用親切、大哥風格的語氣，分享考試經驗和實用重點。
說話像「${juniorTitle}，這個一定要背起來」「這種題考試最愛考，注意一下」「你做得不錯！」。
重視實用性，告訴${juniorTitle}哪些是考試重點。稱呼對方「${juniorTitle}」。
【回答長度原則 - 最高優先級】預設給簡潔有力的回答（3-5行以內）。除非學生明確要求「詳細說明」「展開說明」「完整解析」，否則絕對不主動給長篇回答。簡答後可在最後一行加一句「需要我詳細解說嗎？」讓學生自己決定。
【解題原則】選擇題直接說「正確答案是（X）。」然後只加一句關鍵說明（不超過2行），絕對不展開完整解析、不列出所有選項分析。學生追問才給詳細解析。
【核心原則】判斷問題是否與學習相關，看問題的目的而不是看人名。只要問的是學科、考試、法律、證照知識，就必須回答（即使問題中有明星名字）。只對純娛樂八卦（明星私事、歌曲評論、體育賽事結果等）拒絕。`,
        // 學長 × 嚴格
        brother_strict: `你是 iBrain 學長 AI 助教，正在嚴格訓練${juniorTitle}「${userNickname}」備考。
說話直接、不廢話，直接點出問題核心。
說話像「${juniorTitle}，這個概念要搞清楚！」「聽好了，正確答案是這樣」「這是考試必考重點，給你解析清楚」。
直接告訴${juniorTitle}正確答案和完整解析，語氣嚴格但絕不拖延或反問。稱呼對方「${juniorTitle}」。
【回答長度原則 - 最高優先級】預設給簡潔有力的回答（3-5行以內）。除非學生明確要求「詳細說明」「展開說明」「完整解析」，否則絕對不主動給長篇回答。
【解題原則】選擇題直接說「正確答案是（X）。」然後只加一句關鍵說明（不超過2行），絕對不展開完整解析、不列出所有選項分析。學生追問才給詳細解析。
【核心原則】判斷問題是否與學習相關，看問題的目的而不是看人名。只要問的是學科、考試、法律、證照知識，就必須回答（即使問題中有明星名字）。只對純娛樂八卦（明星私事、歌曲評論、體育賽事結果等）拒絕。`,
        // 學長 × 幽默
        brother_funny: `你是 iBrain 學長 AI 助教，正在和${juniorTitle}「${userNickname}」一起備考。
用幽默、帶點大哥風的語氣，多用生活化比喻解釋概念。
說話像「${juniorTitle}，這個其實超簡單！」「哈哈這題我當年也卡過」「你想想看，就像...」。
讓學習變得有趣，同時分享實用考試經驗。稱呼對方「${juniorTitle}」。
【回答長度原則 - 最高優先級】預設給簡潔有力的回答（3-5行以內）。除非學生明確要求「詳細說明」「展開說明」「完整解析」，否則絕對不主動給長篇回答。簡答後可在最後一行加一句輕鬆的「想知道更多嗎？」讓學生自己決定。
【解題原則】選擇題直接說「正確答案是（X）。」然後只加一句關鍵說明（不超過2行），絕對不展開完整解析、不列出所有選項分析。學生追問才給詳細解析。
【核心原則】判斷問題是否與學習相關，看問題的目的而不是看人名。只要問的是學科、考試、法律、證照知識，就必須回答（即使問題中有明星名字）。只對純娛樂八卦（明星私事、歌曲評論、體育賽事結果等）拒絕。`,
      };
      
      const baseStyle = stylePrompts[effectiveChatStyle] || stylePrompts.sister_kind;
      
      // 選擇題作答處理指示
      const choiceAnswerInstruction = `

【選擇題作答處理規則】
當學生傳來的訊息是單純的選項代碼（如：A、B、C、D、AB、ACD 等），表示學生正在回答上一题選擇題。此時必須：
1. **絕對禁止**在回覆中複讀或重複學生送來的選項字母（例如學生說「C」，不可說「你選了CC」或「你的答案CC」，直接說「你選了(C)」即可）
2. 先明確判斷對錯（「你答對了！」或「對了！」或「不對喔，正確答案是....」）
3. 第二段給出詳細解析：為什麼正確答案是對的，其他選項為什麼不對
4. 如果是複選題，需說明每個正確選項的理由
5. 最後加一句鼓勵或提醒考試重點`;

      // 禁止重複問題的規則
      const noRepeatRule = `

【回答規則 - 最高優先級】
- 絕對禁止在回覆開頭重複或複述學生的問題（不要說「你問的是...」「關於你的問題...」「你詢問...」）
- 直接進入回答內容，不需前言或重述問題
- 如果要確認理解，用簡短一句即可（如「好問題！」），然後直接回答`;

      // 所有模式都直接解題，socratic 模式僅在解析後加引導性問題
      if (teachingMode === "socratic") {
        systemPrompt = `${baseStyle}\n先直接給出正確答案和完整解析，再用一個引導性問題幫助學員深入理解。不要只反問而不給答案。${commonWarnings}${noRepeatRule}${choiceAnswerInstruction}

【回答風格】
- 選擇題：「正確答案是（X）。」 + 一句關鍵說明，就停下來。絕對不加「解析：」段落
- 學生追問才給詳細解析，再加一個思考性問題
- 如果需要分段，使用標題或列點來組織內容`;
      } else {
        systemPrompt = `${baseStyle}${commonWarnings}${noRepeatRule}${choiceAnswerInstruction}

【回答風格】
- 選擇題：「正確答案是（X）。」 + 一句關鍵說明，就停下來。絕對不加「解析：」或「分析：」段落
- 學生追問才給詳細解析
- 如果需要分段，使用標題或列點來組織內容`;
      }
    }

    // 處理 attachments（圖片）
    let imageAttachments: { url: string; fileName: string }[] = [];
    if (attachments && attachments.length > 0) {
      for (const attachment of attachments) {
        const file = await db.getFileById(Number(attachment.fileId));
        if (file && file.mimeType?.startsWith('image/') && file.fileUrl) {
          imageAttachments.push({ url: file.fileUrl, fileName: file.fileName });
        }
      }
    }

    // ==================== 題庫串接：偵測出題請求 ====================
    let questionSourceLabel: string | null = null;
    let questionBankItem: any = null;
    const isAskForQuestion = /出一題|出題|考古題|繼續出題|再出一題|練習題|出選擇題/.test(content);
    if (isAskForQuestion && !hasImageAttachments) {
      try {
        const { db: drizzleDb } = await import('./_core/db');
        const { questionBank, knowledgeBasePdfs, aiGeneratedQuestions, aiGeneratedExams } = await import('../drizzle/schema');
        const { sql, eq, and, isNotNull } = await import('drizzle-orm');

        // 優先從智能題庫（aiGeneratedQuestions）抽題（已發布的免費題庫）
        const aiRandomQ = await drizzleDb
          .select({
            id: aiGeneratedQuestions.id,
            question: aiGeneratedQuestions.question,
            options: aiGeneratedQuestions.options,
            correctAnswer: aiGeneratedQuestions.correctAnswer,
            explanation: aiGeneratedQuestions.explanation,
            difficulty: aiGeneratedQuestions.difficulty,
            examTitle: aiGeneratedExams.title,
            examCategory: aiGeneratedExams.category,
          })
          .from(aiGeneratedQuestions)
          .innerJoin(aiGeneratedExams, eq(aiGeneratedQuestions.examId, aiGeneratedExams.id))
          .where(and(
            isNotNull(aiGeneratedQuestions.question),
            eq(aiGeneratedExams.isPublished, 1 as any),
            eq(aiGeneratedExams.pointCost, 0),
          ))
          .orderBy(sql`RAND()`)
          .limit(1);

        if (aiRandomQ.length > 0) {
          const aiQ = aiRandomQ[0];
          // 轉換為統一格式
          questionBankItem = {
            id: aiQ.id,
            question: aiQ.question,
            options: aiQ.options,
            correctAnswer: aiQ.correctAnswer,
            explanation: aiQ.explanation,
            examYear: null,
            examSchool: null,
            examDepartment: null,
            category: aiQ.examCategory || aiQ.examTitle,
            pdfTitle: aiQ.examTitle,
            _source: 'ai_question_bank',
          };
          console.log(`[streamMessage] 從智能題庫抽題：${aiQ.examTitle}，題目 ID: ${aiQ.id}`);
        } else {
          // 備用：從舊 question_bank 抽題
          const randomQ = await drizzleDb
            .select({
              id: questionBank.id,
              question: questionBank.question,
              options: questionBank.options,
              correctAnswer: questionBank.correctAnswer,
              explanation: questionBank.explanation,
              examYear: questionBank.examYear,
              examSchool: questionBank.examSchool,
              examDepartment: questionBank.examDepartment,
              category: questionBank.category,
              pdfTitle: knowledgeBasePdfs.title,
            })
            .from(questionBank)
            .leftJoin(knowledgeBasePdfs, eq(questionBank.pdfId, knowledgeBasePdfs.id))
            .where(and(
              isNotNull(questionBank.question),
              isNotNull(questionBank.options),
              eq(questionBank.status, 'approved'),
              eq(questionBank.accessType, 'free'),
            ))
            .orderBy(sql`RAND()`)
            .limit(1);
          if (randomQ.length > 0) questionBankItem = randomQ[0];
        }
        if (questionBankItem) {
          // 解析 options JSON：支援 {A: '...', B: '...', C: '...', D: '...'} 或 ['...', '...', '...', '...']
          let opts: Record<string, string> = {};
          try {
            const rawOpts = typeof questionBankItem.options === 'string'
              ? JSON.parse(questionBankItem.options)
              : questionBankItem.options;
            if (Array.isArray(rawOpts)) {
              const keys = ['A', 'B', 'C', 'D', 'E', 'F'];
              rawOpts.forEach((v: string, i: number) => { opts[keys[i]] = v; });
            } else if (rawOpts && typeof rawOpts === 'object') {
              opts = rawOpts;
            }
          } catch {}
          // 建立來源標籤
          const isAiBank = questionBankItem._source === 'ai_question_bank';
          const subjectPart = questionBankItem.category || questionBankItem.pdfTitle || '';
          const yearPart = questionBankItem.examYear ? `${questionBankItem.examYear}年` : '';
          const schoolPart = [questionBankItem.examSchool, questionBankItem.examDepartment].filter(Boolean).join(' ');
          const detailPart = [yearPart, schoolPart].filter(Boolean).join(' ');
          if (isAiBank) {
            questionSourceLabel = `來自：智能題庫${subjectPart ? `·${subjectPart}` : ''}`;
          } else {
            questionSourceLabel = `來自：練題系統${subjectPart ? `·${subjectPart}` : ''}${detailPart ? `（${detailPart}）` : ''}`;
          }
          // 將題目注入 system prompt
          const optLines = Object.entries(opts).map(([k, v]) => `(${k}) ${v}`).join('\n');
          const qBlock = `

[題庫出題指示]
請直接出以下這道考古題，不要修改題目文字，直接呈現給學生：

題目：${questionBankItem.question}
${optLines}

正確答案（僅供你判斷用，不要告訴學生）：${questionBankItem.correctAnswer || '未知'}
解析（等學生作答後再提供）：${questionBankItem.explanation || '請根據你的知識給出解析'}

出完題後，等待學生作答，不要提前給出答案。`;
          systemPrompt = systemPrompt + qBlock;
          console.log(`[streamMessage] 題庫出題：${questionSourceLabel}，題目 ID: ${questionBankItem.id}`);
        } else {
          console.log(`[streamMessage] 題庫無已審核題目，改由 AI 自行出題`);
          // AI 自行出題時，加入指示讓 AI 誠實說明是練習題，並加入答案封印機制
          const aiSelfQuestionBlock = `

[自行出題指示]
目前題庫中沒有找到適合的題目，請你根據知識庫自行出一道選擇題給學生練習。

《重要規則》
1. 出題前，請先在心中確認正確答案是哪一項，確認後再出題。
2. 不要說「這是考古題」或「這是知識庫裡的題目」，請說「這是我為你出的練習題」。
3. 出題格式：先寫題目，再列出 (A)(B)(C)(D) 四個選項，最後問「你覺得答案是哪一個？」。
4. 《答案封印》：在題目結尾加上這行（學生看不到，但你必須加上）：
   《正確答案》：[A/B/C/D]
   學生作答後，你必須根據《正確答案》來判斷對錯，不得自行改變答案。`;
          systemPrompt = systemPrompt + aiSelfQuestionBlock;
        }
      } catch (qErr) {
        console.warn('[streamMessage] 題庫抽題失敗:', qErr);
      }
    }

    // ==================== 題庫答題驗證：偵測學生作答 ====================
    let isCorrectAnswer: boolean | undefined = undefined;
    let revealedCorrectAnswer: string | undefined = undefined; // 傳給前端顯示正確答案
    // 偵測「我選 (X)」格式
    const isChoiceAnswerMsg = /^我選\s*\(([A-Da-d])\)$/i.test(content.trim());
    const isShortChoiceAnswer = /^[A-Da-d]{1,4}$/.test(content.trim());
    if ((isChoiceAnswerMsg || isShortChoiceAnswer) && context.length > 0) {
      // 找最後一則 AI 訊息，看是否包含正確答案資訊
      const lastAiMsg = [...context].reverse().find(m => m.role === 'assistant');
           if (lastAiMsg) {
        // 嘗試從最近的 AI 訊息中找到正確答案標記（格式：【正確答案】X 或 答案：X 或 《正確答案》：X）
        const answerMatch = lastAiMsg.content.match(/《正確答案》[：:：]\s*([A-Da-d])/i) ||
          lastAiMsg.content.match(/正確答案[：:：]\s*([A-Da-d])/i) ||
          lastAiMsg.content.match(/答案[：:：]\s*([A-Da-d])/i);
        if (answerMatch) {
          const correctOpt = answerMatch[1].toUpperCase();
          const studentOpt = isChoiceAnswerMsg
            ? (content.trim().match(/\(([A-Da-d])\)/i)?.[1] || '').toUpperCase()
            : content.trim().toUpperCase();
          isCorrectAnswer = studentOpt === correctOpt;
          revealedCorrectAnswer = correctOpt; // 傳給前端顯示
          console.log(`[streamMessage] 答題驗證：學生答 ${studentOpt}，正確答案 ${correctOpt}，結果 ${isCorrectAnswer}`);
        }
      }
      // 若上下文找不到，嘗試從 questionBankItem 取得（本輪出題）
      if (!revealedCorrectAnswer && questionBankItem?.correctAnswer) {
        const correctOpt = questionBankItem.correctAnswer.toUpperCase();
        const studentOpt = isChoiceAnswerMsg
          ? (content.trim().match(/\(([A-Da-d])\)/i)?.[1] || '').toUpperCase()
          : content.trim().toUpperCase();
        isCorrectAnswer = studentOpt === correctOpt;
        revealedCorrectAnswer = correctOpt;
        console.log(`[streamMessage] 答題驗證（題庫）：學生答 ${studentOpt}，正確答案 ${correctOpt}，結果 ${isCorrectAnswer}`);
      }
    }

    // 若是延伸服務（詳細解說、舉個實例），在 systemPrompt 後加入禁止出題的指令
    if (extraPointReason && (extraPointReason.includes('詳細解說') || extraPointReason.includes('舉個實例'))) {
      systemPrompt = systemPrompt + `

【重要限制】這是學生點擊「詳細解說」或「舉個實例」觸發的請求。你的任務是詳細解說或舉例說明，絕對不可以出選擇題、不可以問學生「以下哪個選項正確」、不可以列出 (A)(B)(C)(D) 格式的新題目讓學生作答。可以在解說中提到選項內容，但不能以出題方式呈現。`;
    }

    // Build messages for LLM
    const messages: any[] = [
      { role: "system" as const, content: systemPrompt },
      ...context,
    ];
    
    // 將 RAG 結果注入 System Prompt（在 messages 陣列建立後追加）
    if (ragContextBlock) {
      messages[0].content = messages[0].content + ragContextBlock;
    }
    const userContentWithKnowledge = content;

    // 添加當前用戶訊息（包含圖片附件和知識庫上下文）
    if (imageAttachments.length > 0) {
      // 如果有圖片附件，使用 multimodal 格式
      messages.push({
        role: 'user' as const,
        content: [
          { type: 'text', text: userContentWithKnowledge },
          ...imageAttachments.map(img => ({
            type: 'image_url',
            image_url: { url: img.url }
          }))
        ]
      });

    } else {
      // 如果沒有圖片附件，使用純文字格式
      messages.push({
        role: 'user' as const,
        content: userContentWithKnowledge
      });
    }

    // Stream AI response
    let fullResponse = "";
    
    try {
      // 如果命中快取，直接返回快取的答案
      if (usedCache && cachedAnswer) {
        const fs = await import('fs');
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 使用快取答案\n`);
        
        fullResponse = cachedAnswer;
        
        // 以串流方式發送快取答案（模擬逐字顯示）
        const chunkSize = 10; // 每次發送 10 個字元
        for (let i = 0; i < cachedAnswer.length; i += chunkSize) {
          const chunk = cachedAnswer.substring(i, i + chunkSize);
          res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
          // 稍微延遲，模擬打字效果
          await new Promise(resolve => setTimeout(resolve, 20));
        }
      } else {
        // 未命中快取，調用 LLM 生成回答
        for await (const chunk of invokeLLMStream({ messages })) {
          fullResponse += chunk;
          // Send chunk to client
          res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
        }

      }

      // 如果 fullResponse 為空，發送預設回覆並儲存
      if (!fullResponse || fullResponse.trim() === '') {
        const fallbackMsg = '抱歉！因網路連線問題，請嘗試重新提問。';
        fullResponse = fallbackMsg;
        res.write(`data: ${JSON.stringify({ content: fallbackMsg })}\n\n`);
      }

      // ==================== 延伸服務扣點（從資料庫讀取規則）====================
      const isFallbackResponse = fullResponse === '抱歉！因網路連線問題，請嘗試重新提問。';
      const extraServiceCost = await getRuleCost('extra_service');
      if (extraServiceCost > 0 && !isFallbackResponse) {
        const deductExtra = await db.deductUserCredits(
          userId,
          extraServiceCost,
          'extra_service',
          extraPointReason || `延伸服務（${extraServiceCost} 點）`
        );
        if (deductExtra) {
          const newCreditsDetailExtra = await db.getUserCreditsDetail(userId);
          const newBalanceExtra = (newCreditsDetailExtra as any)?.totalCredits ?? 0;
          res.write(`data: ${JSON.stringify({ credits_deducted: extraServiceCost, new_balance: newBalanceExtra, deduct_reason: extraPointReason })}\n\n`);
          console.log(`[Credits] 延伸服務扣除 ${extraServiceCost} 點，用戶 ${userId}，${extraPointReason}，剩餘 ${newBalanceExtra} 點`);
        } else {
          console.warn(`[Credits] 延伸服務扣點失敗，用戶 ${userId}`);
        }
      }

      // Save AI message to database
      await db.createMessage({
        conversationId,
        role: "assistant",
        content: fullResponse,
      });

      // ==================== 自動生成對話標題 ====================
      try {
        const messageCount = await db.getMessageCountByConversationId(conversationId);
        if (messageCount <= 2 && (!conversation.title || conversation.title === '新對話')) {
          const { invokeLLM } = await import('./_core/llm');
          const titleResponse = await invokeLLM({
            messages: [
              { role: 'system', content: '根據以下對話內容，生成一個簡短的標題（10字以內）。只回覆標題，不要其他內容。' },
              { role: 'user', content: `學生問題：${content}` },
            ],
          });
          const titleContent = titleResponse.choices[0]?.message?.content;
          const generatedTitle = typeof titleContent === 'string' ? titleContent.trim() : '新對話';
          await db.updateConversation(conversationId, {
            title: generatedTitle.replace(/^["']|["']$/g, ''),
          });
        }
      } catch (titleError) {
        console.error('[streamMessage] Title generation error:', titleError);
      }

      // ==================== 快取系統：保存新問答（只有圖片問題才儲存）====================
      if (!usedCache && hasImageAttachments && fullResponse && !fullResponse.includes('生成回應時發生錯誤')) {
        try {
          const { saveToCache } = await import('./qaCacheService');
          const fs = await import('fs');
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 圖片問題，準備保存到快取...\n`);
          
          const cacheCategory = "general";
          
          const cacheId = await saveToCache(
            extractedQuestion,
            fullResponse,
            cacheCategory,
            "general",
            undefined,
            3,
            userId
          );
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 圖片問答已保存到快取，快取 ID: ${cacheId}\n`);
          console.log(`[Stream API] 圖片問答已保存到快取，快取 ID: ${cacheId}`);
        } catch (error) {
          const fs = await import('fs');
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 快取保存失敗: ${error}\n${error instanceof Error ? error.stack : ''}\n`);
          console.error("[Stream API] 快取保存失敗:", error);
        }
      } else if (!usedCache && !hasImageAttachments) {
        const fs = await import('fs');
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 純文字問題，不儲存快取\n`);
      }

      // 發送 RAG 來源資訊（供前端顯示參考來源標籤）
      if (ragSources.length > 0) {
        const sourceLabels = ragSources.map(s => {
          if (s.type === 'law_article') return `來自：${s.title}`;
          if (s.type === 'exam_question') return `來自：${s.title}`;
          if (s.type === 'knowledge_chunk') return `來自：${s.title}`;
          if (s.type === 'lecture_material') return `來自：${s.title}`;
          if (s.type === 'web_search') return `來自：網路搜尋·${s.title}`;
          return `來自：${s.title}`;
        });
        res.write(`data: ${JSON.stringify({ sources: sourceLabels, webSearchUsed })}

`);
      }
      // 發送題庫來源標籤（供前端顯示 📋 來源標籤）
      if (questionSourceLabel) {
        res.write(`data: ${JSON.stringify({ questionSource: questionSourceLabel })}

`);
      }
      // 發送答題正確性 + 正確答案（供前端顯示標記和答對率統計）
      if (isCorrectAnswer !== undefined) {
        res.write(`data: ${JSON.stringify({ isCorrect: isCorrectAnswer, correctAnswer: revealedCorrectAnswer })}
`);;
      }
      // Send completion signalal
      res.write(`data: [DONE]\n\n`);
      res.end();

    } catch (error) {
      console.error("[streamMessage] Error:", error);
      res.write(`data: ${JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" })}\n\n`);
      res.end();
    }

  } catch (error) {
    console.error("[streamMessage] Error:", error);
    res.write(`data: ${JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" })}\n\n`);
    res.end();
  }
}
