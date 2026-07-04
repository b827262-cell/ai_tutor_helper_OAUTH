import { Request, Response } from "express";
import { invokeLLM, invokeLLMStream } from "./_core/llm-providers";
import * as db from "./db";
import { calcDaysSince, formatDaysSince } from "./utils/dateUtils";
// import { webSearch, formatSearchResultsForLLM } from "./webSearch"; // 已停用：所有 AI 功能目前不自動上網查詢
import { getRuleCost, getConversationLimit } from "./creditRulesService";
import { getDb } from "./db";
import { eq, and, sql, inArray } from "drizzle-orm";

/**
 * Stream message endpoint for Server-Sent Events (SSE)
 * This endpoint handles streaming AI responses
 */
export async function streamMessageHandler(req: Request, res: Response) {
  try {
    // Set SSE headers
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no"); // Disable nginx/proxy buffering
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.flushHeaders(); // Flush headers immediately so Cloud Run doesn't buffer

    const { conversationId, content, aiModel: _aiModelFromClient = "gemma4", teachingMode = "socratic", chatStyle, hintLevel, attachments, knowledgeCategories, imageQuestionCount, forceWebSearch = false, extraPointCost = 0, extraPointReason = '' } = req.body;
    // 從後台 system_settings 讀取 AI 模型設定（後台優先，預設 gemma4）
    const systemAiModel = await db.getSystemSetting('ai_model') || 'gemma4';
    const aiModel = systemAiModel; // 後台設定優先，忽略前端傳來的值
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

    // ==================== 點數扣除邏輯（暫時停用，所有問答免費）====================
    // const imageRule = await getRuleCost('image_upload'); // 已停用
    console.log(`[Credits] 點數扣除已停用，所有問答免費`);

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

        // 第二層：人名背景判斷（網路搜尋已停用，一律用 LLM 知識回答）
        if (classify.is_person_query === true) {
          // 不論是否為知名學者，一律繼續正常回答流程，由 LLM 自行判斷
          console.log(`[streamMessage] 人名查詢，直接用 LLM 知識回答`);
        }

        // 記錄分類結果（need_web_search 已停用，不再觸發搜尋）
        (req as any)._classifyResult = { ...classify, need_web_search: false };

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
        } else {
          // RAG 無結果：直接用 LLM 自身知識回答（網路搜尋功能已停用）
          console.log(`[streamMessage] RAG 無結果，直接用 LLM 知識回答`);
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
    const commonWarnings = `\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 【主題限制 - 最高優先級】你是專門協助學習考試的 AI 助教。判斷問題是否與學習相關的核心原則：**看問題的目的，而不是看人名**。\n   ✅ 就算問題中有明星名字，只要問的是法律、學科、考試知識，就必須回答（例：「劉德華的著作權」「張學友唱他人的歌違反著作權法」「劉德華的民法責任」）\n   ❌ 下列問題才拒絕（純娛樂、與學習完全無關）：\n   - 明星的娛樂資訊、八卦、歌曲、電影評論\n   - 體育賽事結果、球員私事\n   - 政治人物的個人評論（非法律性問題）\n   - 股票投資、財經八卦\n   - 任何與學習完全無關的閒聊或娛樂話題\n   拒絕時說：「同學，這個問題超出我的學習輔助範圍喔！我是專門幫你備考的 AI 助教，如果有任何學科、考試、法條或證照的問題，儘管提出來！」\n5. 對於基本的社交問候（例如：你好、嗨、晚安等），請簡短友善地回應，然後引導用戶提出學習問題。\n6. 【對於不確定或不知道的資訊】：若對某學科知識不確定，請誠實說明「這部分我不太確定，建議你向老師確認或查閱教科書」，切勿猜測或捏造資訊。絕對不可建議學生「上網搜尋」或「自行搜尋網路」，因為本系統不提供網路搜尋功能。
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

    // Gemma4 模式：放寬問題限制，合理問題都回答
    if (aiModel === 'gemma4') {
      systemPrompt = systemPrompt + `

【Gemma4 模式 - 放寬回答規則】
以下規則在此模式下優先適用，覆蓋上方的限制：
1. 【語言限制解除】：可以回答所有語言的學習問題，包括日文、韓文、法文、西班牙文、德文等各種語言的學習問題，不限於英文。
2. 【主題範圍放寬】：只要是合理的學習、知識、生活常識問題，都應該盡力回答。不要過度拒絕。
3. 【拒絕標準】：只拒絕明顯有害、違法、或完全無意義的問題。對於任何有學習價值或知識性的問題，一律回答。
4. 【友善回應】：對於一般問候、閒聊，可以友善互動，不需要強制引導回學習話題。
5. 【誠實原則】：若不確定某個知識，誠實說明，但不要因為「不確定是否在學習範圍內」就拒絕回答。`;
    }

    // ==================== 助教擅長科目限制（從 personaSettings 讀取 specialty）====================
    try {
      const db2 = await getDb();
      if (db2 && effectiveChatStyle) {
        const { personaSettings } = await import('../drizzle/schema');
        const [setting] = await db2
          .select({ specialty: personaSettings.specialty, title: personaSettings.title })
          .from(personaSettings)
          .where(eq(personaSettings.chatStyle, effectiveChatStyle))
          .limit(1);
        if (setting?.specialty && setting.specialty.trim()) {
          const specialtyText = setting.specialty.trim();
          systemPrompt = systemPrompt + `

【科目範圍限制 - 最高優先級】
你是「${setting.title || effectiveChatStyle}」，擅長科目描述如下：
${specialtyText}

根據以上擅長科目，你只能回答與此範圍相關的問題。
如果學生詢問超出此範圍的科目（例如：你是會計助教，學生問刑法），請婉拒並說：
「同學，我是專門負責${setting.title || '本科目'}的助教，刑法（或其他超出範圍的科目）不在我的服務範圍內喔！建議你找專門的老師或助教詢問。」
請根據擅長科目描述判斷問題是否在範圍內，超出範圍一律婉拒。`;
          console.log(`[streamMessage] 助教科目限制已注入：${setting.title}，specialty: ${specialtyText.slice(0, 50)}`);
        }
      }
    } catch (specialtyErr) {
      console.warn('[streamMessage] 助教 specialty 查詢失敗（不影響回答）:', specialtyErr);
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
    // ==================== 助教書本 MD 搜尋（根據 chatStyle 綁定的書本）====================
    let bookSelectDirectReply: string | null = null; // 多本書未指定書名時的直接回傳旗標
    try {
      const effectiveChatStyleForMd = chatStyle || (userInfo as any)?.chatStyle || '';
      if (effectiveChatStyleForMd) {
        const db2 = await getDb();
        if (db2) {
          const { personaBookBindings, pageAiResponseCache, smartBooks: smartBooksTable } = await import("../drizzle/schema");
          const bindings = await db2
            .select({ bookId: personaBookBindings.bookId })
            .from(personaBookBindings)
            .where(and(
              eq(personaBookBindings.chatStyle, effectiveChatStyleForMd),
              eq(personaBookBindings.isActive, 1)
            ));
          const boundBookIds = bindings.map(b => b.bookId).filter(Boolean);
          if (boundBookIds.length > 0) {
            // 直接從 smart_books 查詢所有綁定書本的書名（不依賴 MD 建庫）
            const allBoundBooksInfo = await db2
              .select({ id: smartBooksTable.id, title: smartBooksTable.title })
              .from(smartBooksTable)
              .where(inArray(smartBooksTable.id, boundBookIds));
            const allBoundBookTitlesDirect = allBoundBooksInfo.map(b => b.title).filter(Boolean) as string[];
            console.log(`[streamMessage DEBUG] allBoundBookTitlesDirect=${JSON.stringify(allBoundBookTitlesDirect)}, boundBookIds=${JSON.stringify(boundBookIds)}`);

            const mdPages = await db2
              .select({
                page: pageAiResponseCache.page,
                response: pageAiResponseCache.response,
                bookId: pageAiResponseCache.bookId,
                bookTitle: smartBooksTable.title,
              })
              .from(pageAiResponseCache)
              .leftJoin(smartBooksTable, eq(pageAiResponseCache.bookId, smartBooksTable.id))
              .where(and(
                eq(pageAiResponseCache.questionType, 'page_markdown'),
                inArray(pageAiResponseCache.bookId, boundBookIds)
              ));
            if (mdPages.length > 0 || allBoundBookTitlesDirect.length > 0) {
              // ===== LLM 意圖解析（方案 B）=====
              // 先用 LLM 理解學生問題意圖，提取頁碼、書名、關鍵字
              let requestedPage: number | null = null;
              let matchedBookTitles: string[] = [];
              let keywords: string[] = [];
              
              try {
                // 加入最近 3 則對話上下文，讓 LLM 能理解「原文」「這頁」等指代上文的問法
                const recentContextForIntent = context.slice(-3).map((m: any) => `${m.role === 'user' ? '學生' : 'AI'}: ${m.content.slice(0, 300)}`).join('\n');
                const intentUserContent = recentContextForIntent
                  ? `上下文（最近對話）：\n${recentContextForIntent}\n\n學生最新訊息：${content}`
                  : content;
                const intentPrompt = [
                  { role: 'system' as const, content: `你是一個意圖解析助手。請分析學生的問題（可參考上下文），從中提取以下資訊並以 JSON 格式回答：
1. page_number: 學生想查詢的頁碼（數字）。如果學生說「原文」「這頁」「該頁」等，請從上下文中找出對應的頁碼。如果實在找不到則為 null
2. book_title: 學生提到的書本名稱（從以下清單中選擇最匹配的），如果沒有提到則為 null。可用書本：${allBoundBookTitlesDirect.join('、')}
3. keywords: 學生問題中的重要關鍵字陣列（2-4個，用於搜尋相關內容）

範例輸入：「12頁講的是甚麼」
範例輸出：{"page_number": 12, "book_title": null, "keywords": ["12頁"]}

範例輸入：「第一章會計定義是什麼」
範例輸出：{"page_number": null, "book_title": null, "keywords": ["會計定義", "第一章"]}

範例輸入：「中級會計學霸上冊第20頁」
範例輸出：{"page_number": 20, "book_title": "中級會計學霸(上)", "keywords": ["第20頁"]}

範例輸入：上下文中 AI 就「第12頁」回答了，學生說「原文」
範例輸出：{"page_number": 12, "book_title": null, "keywords": ["原文"]}

只回傳 JSON，不要有其他文字。` },
                  { role: 'user' as const, content: intentUserContent }
                ];
                const intentResp = await invokeLLM({
                  messages: intentPrompt,
                  response_format: { type: 'json_schema', json_schema: { name: 'query_intent', strict: true, schema: { type: 'object', properties: { page_number: { type: ['integer', 'null'] }, book_title: { type: ['string', 'null'] }, keywords: { type: 'array', items: { type: 'string' } } }, required: ['page_number', 'book_title', 'keywords'], additionalProperties: false } } }
                });
                const intentJson = JSON.parse(intentResp.choices[0].message.content || '{}');
                requestedPage = intentJson.page_number ?? null;
                keywords = intentJson.keywords || [];
                const intentBookTitle = intentJson.book_title;
                // 書名匹配：從 LLM 解析的書名找到對應的完整書名
                const bookTitlesInContent = Array.from(new Set(mdPages.map(p => p.bookTitle).filter(Boolean))) as string[];
                if (intentBookTitle) {
                  matchedBookTitles = bookTitlesInContent.filter(t => t.includes(intentBookTitle) || intentBookTitle.includes(t) || t === intentBookTitle);
                  if (matchedBookTitles.length === 0) {
                    // fallback：用原始內容偵測書名
                    matchedBookTitles = bookTitlesInContent.filter(t => content.includes(t) || (t && t.length > 4 && content.includes(t.slice(0, t.length - 1))));
                  }
                } else {
                  matchedBookTitles = bookTitlesInContent.filter(t => content.includes(t) || (t && t.length > 4 && content.includes(t.slice(0, t.length - 1))));
                }
                console.log(`[streamMessage] LLM 意圖解析結果：page=${requestedPage}, book=${intentBookTitle}, keywords=${JSON.stringify(keywords)}, matchedBooks=${JSON.stringify(matchedBookTitles)}`);
              } catch (intentErr) {
                // 意圖解析失敗時 fallback 到正則
                console.warn(`[streamMessage] LLM 意圖解析失敗，fallback 到正則：`, intentErr);
                const cleanContent = content.replace(/[？?！!。，,]/g, ' ');
                keywords = cleanContent.split(/\s+/).filter((k: string) => k.length >= 2);
                const cnNumMapMd: Record<string, number> = { '零':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,'十一':11,'十二':12,'十三':13,'十四':14,'十五':15,'十六':16,'十七':17,'十八':18,'十九':19,'二十':20,'二十一':21,'二十二':22,'二十三':23,'二十四':24,'二十五':25,'二十六':26,'二十七':27,'二十八':28,'二十九':29,'三十':30 };
                const convertCnNumMd = (s: string): number | null => {
                  if (/^\d+$/.test(s)) return parseInt(s);
                  if (cnNumMapMd[s] !== undefined) return cnNumMapMd[s];
                  const tenMatch = s.match(/^十([一二三四五六七八九])?$/);
                  if (tenMatch) return 10 + (tenMatch[1] ? cnNumMapMd[tenMatch[1]] : 0);
                  const tensMatch = s.match(/^([二三四五六七八九])十([一二三四五六七八九])?$/);
                  if (tensMatch) return cnNumMapMd[tensMatch[1]] * 10 + (tensMatch[2] ? cnNumMapMd[tensMatch[2]] : 0);
                  return null;
                };
                const pageNumMatch = content.match(/第\s*([\d一二三四五六七八九十百]+)\s*頁/) ||
                  content.match(/(?:^|[\s，,。？?！!])([\d一二三四五六七八九十百]+)\s*頁(?:[講的是內容]|$|[\s，,。？?！!])/) ||
                  content.match(/(?:p\.?|page\s*)(\d+)/i);
                requestedPage = pageNumMatch ? convertCnNumMd(pageNumMatch[1].trim()) : null;
                const bookTitlesInContent = Array.from(new Set(mdPages.map(p => p.bookTitle).filter(Boolean))) as string[];
                matchedBookTitles = bookTitlesInContent.filter(t => content.includes(t) || (t && t.length > 4 && content.includes(t.slice(0, t.length - 1))));
              }
              
              const scored = mdPages.map(p => {
                const text = (p.response || '').toLowerCase();
                let score = keywords.reduce((s: number, k: string) => s + (text.includes(k.toLowerCase()) ? 1 : 0), 0);
                // 書名匹配加分
                if (matchedBookTitles.some(t => p.bookTitle === t)) score += 3;
                // 頁碼精確匹配大幅加分
                if (requestedPage !== null && p.page === requestedPage) score += 10;
                return { ...p, score };
              });
              
              // 取得所有綁定書本的不重複書名列表（優先用直接查詢的 allBoundBookTitlesDirect，確保即使某書無 MD 建庫也能列出）
              const allBoundBookTitlesFromMd = Array.from(new Set(mdPages.map(p => p.bookTitle).filter(Boolean))) as string[];
              // 合併：MD 建庫有的書名 + 直接從 smart_books 查到的書名，去重
              const allBoundBookTitles = Array.from(new Set([...allBoundBookTitlesDirect, ...allBoundBookTitlesFromMd]));
              console.log(`[streamMessage DEBUG] requestedPage=${requestedPage}, allBoundBookTitles=${JSON.stringify(allBoundBookTitles)}, allBoundBookTitlesDirect=${JSON.stringify(allBoundBookTitlesDirect)}, matchedBookTitles=${JSON.stringify(matchedBookTitles)}, mdPages.length=${mdPages.length}`);

              let finalScored: typeof scored;
              if (requestedPage !== null) {
                // 有指定頁碼
                if (matchedBookTitles.length > 0) {
                  // 已指定書名：直接取該書第 X 頁
                  const exactPages = scored.filter((p: any) => p.page === requestedPage && matchedBookTitles.some(t => p.bookTitle === t));
                  const relatedPages = scored.filter((p: any) => p.page !== requestedPage && p.score > 0).sort((a: any, b: any) => b.score - a.score).slice(0, 2);
                  finalScored = [...exactPages, ...relatedPages].slice(0, 5);
                } else if (allBoundBookTitles.length > 1) {
                  // 未指定書名且有多本書：直接回傳固定詢問訊息，不呼叫 LLM
                  const bookSelectTag = '[BOOK_SELECT:' + requestedPage + ':' + allBoundBookTitles.join('|') + ']';
                  bookSelectDirectReply = `同學，請問你說的是哪本書的第 ${requestedPage} 頁呢？\n\n${bookSelectTag}`;
                  finalScored = [];
                  console.log(`[streamMessage] 多本書未指定書名，直接回傳書本選擇訊息: ${bookSelectTag}`);
                } else {
                  // 只有一本書：直接取第 X 頁
                  const exactPages = scored.filter((p: any) => p.page === requestedPage);
                  const relatedPages = scored.filter((p: any) => p.page !== requestedPage && p.score > 0).sort((a: any, b: any) => b.score - a.score).slice(0, 2);
                  finalScored = [...exactPages, ...relatedPages].slice(0, 5);
                }
              } else if (matchedBookTitles.length > 0) {
                // 有書名匹配：取該書 score 最高的前5頁（至少 score > 0 或書名匹配）
                finalScored = scored.filter((p: any) => p.score > 0).sort((a: any, b: any) => b.score - a.score).slice(0, 5);
                // 若無關鍵字命中，取書名匹配的前3頁
                if (finalScored.length === 0) {
                  finalScored = scored.filter((p: any) => matchedBookTitles.some(t => p.bookTitle === t)).slice(0, 3);
                }
              } else {
                // 一般關鍵字搜尋
                finalScored = scored.filter((p: any) => p.score > 0).sort((a: any, b: any) => b.score - a.score).slice(0, 5);
              }
              
              if (finalScored.length > 0) {
                // 如果有精準命中的頁碼，額外查詢原文（page_raw_text）
                let rawTextMap: Record<string, string> = {};
                if (requestedPage !== null) {
                  const exactBookIds = finalScored
                    .filter((p: any) => p.page === requestedPage)
                    .map((p: any) => p.bookId)
                    .filter(Boolean);
                  if (exactBookIds.length > 0) {
                    const rawRows = await db2
                      .select({ bookId: pageAiResponseCache.bookId, page: pageAiResponseCache.page, response: pageAiResponseCache.response })
                      .from(pageAiResponseCache)
                      .where(and(
                        eq(pageAiResponseCache.questionType, 'page_raw_text'),
                        inArray(pageAiResponseCache.bookId, exactBookIds),
                        eq(pageAiResponseCache.page, requestedPage)
                      ));
                    for (const row of rawRows) {
                      rawTextMap[`${row.bookId}_${row.page}`] = row.response || '';
                    }
                  }
                }

                const mdBlock = finalScored.map((p: any) => {
                  const rawKey = `${p.bookId}_${p.page}`;
                  const rawText = rawTextMap[rawKey];
                  const mdContent = (p.response || '').slice(0, 1200);
                  if (rawText) {
                    return `【書本：${p.bookTitle || ''}，第 ${p.page} 頁】\n《原文》\n${rawText.slice(0, 2000)}\n\n《 MD 整理版》\n${mdContent}`;
                  }
                  return `【書本：${p.bookTitle || ''}，第 ${p.page} 頁】\n${mdContent}`;
                }).join('\n\n---\n\n');

                const hasRawText = Object.keys(rawTextMap).length > 0;
                const rawTextNote = hasRawText ? '《原文》是書本的完整原始文字，《 MD 整理版》是 AI 整理的結構化版本。請優先引用《原文》內容。' : '';
                messages[0].content = messages[0].content + `\n\n【助教知識庫（書本內容，必須直接引用）】\n${mdBlock}\n\n⚠️ 重要指示：${rawTextNote}以上是書本的內容，你必須直接根據這些內容來回答，不得說「沒有資料」或「手邊沒有內容」。請完整引用並說明內容，並在回答末尾標注「📚 資料來源：${finalScored.map((p: any) => `《${p.bookTitle}》第 ${p.page} 頁`).join('、')}」。`;
                console.log(`[streamMessage] 助教 MD 搜尋命中：${finalScored.length} 頁（書名匹配：${matchedBookTitles.join(',')}，頁碼：${requestedPage}，原文命中：${Object.keys(rawTextMap).length}）`);
              } else {
                // 完全沒有命中：告知 AI 有綁定書本但找不到相關內容
                const bookNames = Array.from(new Set(mdPages.map(p => p.bookTitle).filter(Boolean))).join('、');
                messages[0].content = messages[0].content + `\n\n【助教知識庫提示】此助教已綁定書本（${bookNames}），但在 MD 建庫中找不到與「${content.slice(0, 50)}」直接相關的內容。請根據你的知識回答，並誠實說明知識庫中無直接相關資料。`;
                console.log(`[streamMessage] 助教 MD 搜尋無命中，已告知 AI 有綁定書本`);
              }
            }
          }
        }
      }
    } catch (mdErr) {
      console.error('[streamMessage] \u52a9\u6559 MD \u641c\u5c0b\u5931\u6557\uff08\u4e0d\u5f71\u97ff\u56de\u7b54\uff09:', mdErr);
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
    
    // ==================== 書本選擇直接回傳（多本書未指定書名時）====================
    if (bookSelectDirectReply) {
      // 直接發送固定訊息，不呼叫 LLM
      fullResponse = bookSelectDirectReply;
      // 以串流方式發送（模擬逐字顯示）
      const chunkSize = 5;
      for (let i = 0; i < bookSelectDirectReply.length; i += chunkSize) {
        const chunk = bookSelectDirectReply.substring(i, i + chunkSize);
        res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
        await new Promise(resolve => setTimeout(resolve, 15));
      }
      // 儲存到資料庫
      await db.createMessage({ conversationId, role: "assistant", content: fullResponse });
      res.write(`data: [DONE]\n\n`);
      res.end();
      return;
    }
    
    // ==================== Gemma4 Ollama 串流（ngrok）====================
    async function* streamGemma4(msgs: any[]): AsyncGenerator<string> {
      const ngrokUrl = await db.getSystemSetting('ollama_url') || process.env.OLLAMA_NGROK_URL || 'https://lillian-idealess-bewilderedly.ngrok-free.dev';
      const model = 'gemma4:e4b';
      console.log(`[Gemma4] 使用 ngrok URL: ${ngrokUrl}`);
      // 轉換 messages 格式，支援多模態（圖片以 base64 傳入 Ollama images 欄位）
      const ollamaMsgs: any[] = [];
      for (const m of msgs) {
        if (typeof m.content === 'string') {
          ollamaMsgs.push({ role: m.role, content: m.content });
        } else if (Array.isArray(m.content)) {
          // 取出文字內容
          const textParts = m.content.filter((p: any) => p.type === 'text').map((p: any) => p.text).join(' ');
          // 取出圖片 URL，下載為 base64
          const imageParts = m.content.filter((p: any) => p.type === 'image_url');
          const images: string[] = [];
          for (const imgPart of imageParts) {
            try {
              const imgUrl = imgPart.image_url?.url;
              if (imgUrl) {
                const imgResp = await fetch(imgUrl);
                const imgBuf = await imgResp.arrayBuffer();
                const b64 = Buffer.from(imgBuf).toString('base64');
                images.push(b64);
                console.log(`[Gemma4] 圖片已轉換為 base64，大小: ${b64.length} chars`);
              }
            } catch (imgErr: any) {
              console.error(`[Gemma4] 圖片下載失敗:`, imgErr.message);
            }
          }
          const msg: any = { role: m.role, content: textParts };
          if (images.length > 0) msg.images = images;
          ollamaMsgs.push(msg);
        } else {
          ollamaMsgs.push({ role: m.role, content: String(m.content) });
        }
      }
      const response = await fetch(`${ngrokUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
        body: JSON.stringify({ model, messages: ollamaMsgs, stream: true }),
      });
      if (!response.ok || !response.body) throw new Error(`Gemma4 API error: ${response.status}`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value);
          for (const line of text.split('\n').filter(l => l.trim())) {
            try {
              const data = JSON.parse(line);
              if (data.message?.content) yield data.message.content;
            } catch {}
          }
        }
      } finally { reader.releaseLock(); }
    }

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
      } else if (aiModel === 'gemma4') {
        // 使用本地 Gemma4（ngrok Ollama）——失敗時自動 fallback 到 Manus AI
        console.log(`[streamMessage] 使用 Gemma4 (ngrok Ollama) 回答`);
        let gemma4Failed = false;
        try {
          for await (const chunk of streamGemma4(messages)) {
            fullResponse += chunk;
            res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
          }
        } catch (gemma4Err: any) {
          console.error(`[Gemma4] 連線失敗，自動 fallback 到 Manus AI:`, gemma4Err.message);
          gemma4Failed = true;
          fullResponse = '';
        }
        if (gemma4Failed) {
          // Fallback 到 Manus AI
          console.log(`[streamMessage] Fallback 到 Manus AI`);
          for await (const chunk of invokeLLMStream({ messages })) {
            fullResponse += chunk;
            res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
          }
        }
      } else {
        // 未命中快取，調用 Manus LLM 生成回答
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
      // 延伸服務扣點已停用（所有延伸服務免費）
      console.log(`[Credits] 延伸服務免費，用戶 ${userId}，${extraPointReason}`);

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
