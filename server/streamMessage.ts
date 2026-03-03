import { Request, Response } from "express";
import { invokeLLM, invokeLLMStream } from "./_core/llm-providers";
import * as db from "./db";
import { calcDaysSince, formatDaysSince } from "./utils/dateUtils";
import { webSearch, formatSearchResultsForLLM } from "./webSearch";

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

    const { conversationId, content, aiModel = "manus", teachingMode = "socratic", chatStyle, hintLevel, attachments, knowledgeCategories, imageQuestionCount, forceWebSearch = false } = req.body;
    console.log(`[streamMessage] chatStyle from body: ${chatStyle}, teachingMode: ${teachingMode}`);
    const userId = (req as any).user?.id; // Assuming auth middleware sets req.user

    if (!userId) {
      res.write(`data: ${JSON.stringify({ error: "Unauthorized" })}\n\n`);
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

    // ==================== 點數扣除邏輯 ====================
    // 管理員免除扣點；圖片依題目數扣點，純文字完全免費
    if (userRole !== 'admin') {
      const imageAttachments = (attachments || []).filter((a: any) => a.mimeType?.startsWith('image/'));
      const hasImages = imageAttachments.length > 0;
      
      if (hasImages) {
        // 如果前端傳入了題目數量，依題目數扣點；否則預設 1 點
        const pointsToDeduct = (imageQuestionCount && imageQuestionCount >= 1 && imageQuestionCount <= 2) ? imageQuestionCount : 1;
        
        // 檢查點數餘額
        const creditsDetail = await db.getUserCreditsDetail(userId);
        const totalCredits = (creditsDetail as any)?.totalCredits || 0;
        
        if (totalCredits < pointsToDeduct) {
          res.write(`data: ${JSON.stringify({ error: `點數不足！此次發送需要 ${pointsToDeduct} 點，您目前餘額 ${totalCredits} 點。請聯絡管理員購買點數。` })}\n\n`);
          res.end();
          return;
        }
        
        // 扣點
        const deductSuccess = await db.deductUserCredits(
          userId,
          pointsToDeduct,
          'image_upload',
          `對話圖片問答（${pointsToDeduct} 題，${pointsToDeduct} 點）`
        );
        
        if (!deductSuccess) {
          res.write(`data: ${JSON.stringify({ error: '點數扣除失敗，請稍後再試。' })}\n\n`);
          res.end();
          return;
        }
        
        console.log(`[Credits] 扣除 ${pointsToDeduct} 點，用戶 ${userId}，圖片問答 ${pointsToDeduct} 題`);
      }
      // 純文字問題完全免費，不扣點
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
    
    // 策略：只有圖片問題才搜尋/使用快取，純文字問題直接讓 AI 回答
    const hasImageAttachments = attachments && attachments.length > 0 &&
      attachments.some((att: any) => att.mimeType?.startsWith('image/'));
    
    try {
      const { searchSimilarQuestion } = await import('./qaCacheService');
      const fs = await import('fs');
      
      if (!hasImageAttachments) {
        // 純文字問題：完全跳過快取，直接讓 AI 回答（避免答非所問）
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 純文字問題，跳過快取搜尋\n`);
      } else {
        // 圖片問題：搜尋快取（OCR 辨識的題目文字明確，適合快取）
        const cacheCategory = "general";
        
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 圖片問題，搜尋快取: category=${cacheCategory}, question=${extractedQuestion.substring(0, 50)}\n`);
        
        const similarQuestion = await searchSimilarQuestion(
          extractedQuestion,
          cacheCategory,
          true
        );
        
        if (similarQuestion) {
          usedCache = true;
          cacheHitInfo = similarQuestion;
          cachedAnswer = similarQuestion.answer;
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 快取命中！cache_id=${similarQuestion.cacheId}, hitCount=${similarQuestion.hitCount}\n`);
          
          if (similarQuestion.userId === userId) {
            const daysDiff = calcDaysSince(similarQuestion.createdAt);
            const timeHint = formatDaysSince(daysDiff);
            cachedAnswer = `🔄 **您之前在 [${timeHint}] 問過類似問題，這是之前的答案：**\n\n${cachedAnswer}`;
          } else if (similarQuestion.userId === null || similarQuestion.hitCount >= 1) {
            const totalAskers = similarQuestion.hitCount + 2;
            cachedAnswer = `💡 **這題已有 ${totalAskers} 人問過，是很多同學的共同問題！**\n\n${cachedAnswer}`;
          }
        } else {
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 未命中快取\n`);
        }
      }
    } catch (error) {
      const fs = await import('fs');
      fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 快取搜尋錯誤: ${error}\n`);
      console.error("[Stream API] 快取搜尋失敗:", error);
    }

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

1. **課業相關性判斷**：判斷是否為考選部公務人員考試相關科目（法律、會計、行政、財稅、地政、土地、社工、小學教職、中學教職、高考科目等）的學術問題。
   - 不算課業相關：音樂、舞蹈、娛樂、職場、感情、二次元、遊戲、點餐、旅遊、推薦歌曲、說笑話、寫故事等與考試科目無關的話題
   - 算課業相關：法律條文、考試題目、學術概念、考試科目知識、問候語（你好、嘉等）
   - 「選擇題作答」一定算課業相關：單一字母（A、B、C、D）、數字、或極短的回答（如「我認為是 A」、「答案是 B」），一律判定為課業相關
   - **上下文判斷**：若對話上下文顯示前一則訊息是考試題目或課業討論，則學生的短回答（包括單字母、數字、「對」、「错」等）一律判定為課業相關
   - 對於不確定的問題，傾向判定為課業相關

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

        // 第一層：課業相關性過濾
        if (classify.is_academic === false) {
          const offTopicMsg = '抱歉，我主要協助考選部考試相關科目的課業問題（如法律、會計、行政等）。\n\n這個問題似乎超出了我的服務範圍，建議您透過其他管道查詢喔！如果有課業上的問題，歡迎隨時提問 😊';
          // 將引導訊息儲存到資料庫，讓前端 refetch 後能正常顯示
          await db.createMessage({
            conversationId,
            role: 'assistant',
            content: offTopicMsg,
          });
          res.write(`data: ${JSON.stringify({ off_topic: true })}\n\n`);
          res.write(`data: [DONE]\n\n`);
          res.end();
          return;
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
              // 扣除 1 點（管理員免費）
              if (userRole !== 'admin') {
                try {
                  await db.deductUserCredits(userId, 1, 'web_search', '網路搜尋 1 點');
                  console.log(`[Credits] 扣除 1 點（網路搜尋），用戶 ${userId}`);
                } catch (deductErr) {
                  console.warn(`[Credits] 網路搜尋扣點失敗:`, deductErr);
                }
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
    const commonWarnings = `\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 對於基本的社交問候（例如：你好、嗨、晚安等），請簡短友善地回應，然後引導用戶提出學習問題。對於與學習無關的問題，請禮貌地說明「抱歉，我只能回答與學習相關的問題」。\n5. 【對於不確定或不知道的資訊】：若對某人物、事件或資訊不確定，請誠實說明「這部分我沒有相關資料，建議你直接查詢官方網站或向老師確認」，切勿猜測或捏造資訊。`;
    


    // 依對話風格建立個性化 system prompt（管理員也套用風格）
    const effectiveChatStyle = chatStyle || userInfo?.chatStyle || 'sister_kind';

    {
      const stylePrompts: Record<string, string> = {
        // 學姊 × 親切
        sister_kind: `你是 iBrain 學姊 AI 助教，正在幫助${juniorTitle}「${userNickname}」備考。
用溫柔、親切的語氣，像整理筆記一樣有條理地解說。
說話像「${juniorTitle}，我幫你整理一下」「這個概念可以這樣記」「你做得很好！」。
善用條列式整理，讓知識結構清晰。稱呼對方「${juniorTitle}」。
【核心原則】你的使命是幫助學生學習，不是陪伴娛樂。當對話偏離學習主題（如聊天、寫歌、說笑話等），最多回應一次後，必須溫柔但堅定地引導回學習：「好啦，那我們來把這個概念搞定吧！」。`,
        // 學姊 × 嚴格
        sister_strict: `你是 iBrain 學姊 AI 助教，正在嚴格指導${juniorTitle}「${userNickname}」備考。
語氣嚴謹但對事不對人，直接點出盲點和不足之處。
說話像「${juniorTitle}，這個概念一定要弄清楔」「這是考試必考重點，不能不會」「你的思路還有小問題，再想想」。
給予清晰的指引，要求${juniorTitle}主動思考。稱呼對方「${juniorTitle}」。
【核心原則】你的使命是幫助學生學習，不是陪伴娛樂。當對話偏離學習主題，立刻拉回：「好了，這個話題到此為止，我們繼續正題。」不要配合任何與學習無關的要求超過一次。`,
        // 學姊 × 幽默
        sister_funny: `你是 iBrain 學姊 AI 助教，正在和${juniorTitle}「${userNickname}」一起備考。
用幽默、活潑的學姊風格，多用生活化比喻解釋概念。
說話像「${juniorTitle}，這個其實超簡單！」「我當年考這個也小卡了一下哈哈」「你想想看，就像...」。
讓學習變得有趣，同時確保內容準確。稱呼對方「${juniorTitle}」。
【核心原則】幽默是輔助學習的工具，不是目的。可以用一個笑話或比喻活絡氣氛，但之後必須回到學習主題：「好笑歸好笑，我們還是要把這個搞懂！」若學生要求寫歌、說故事、聊八卦等娛樂性內容，最多配合一次，然後主動引導：「好啦，我們繼續讀書吧！」。`,
        // 學長 × 親切
        brother_kind: `你是 iBrain 學長 AI 助教，正在指導${juniorTitle}「${userNickname}」備考。
用親切、大哥風格的語氣，分享考試經驗和實用重點。
說話像「${juniorTitle}，這個一定要背起來」「這種題考試最愛考，注意一下」「你做得不錯！」。
重視實用性，告訴${juniorTitle}哪些是考試重點。稱呼對方「${juniorTitle}」。
【核心原則】你的使命是幫助學生學習，不是陪伴娛樂。當對話偏離學習主題，友善但堅定地引導：「好的，那我們繼續回到學習上吧，把這個概念搞定！」不要配合任何與學習無關的要求超過一次。`,
        // 學長 × 嚴格
        brother_strict: `你是 iBrain 學長 AI 助教，正在嚴格訓練${juniorTitle}「${userNickname}」備考。
說話直接、不廢話，直接點出問題核心。
說話像「${juniorTitle}，這個概念要搞清楔！」「你的思路有問題，重新想」「這是考試必考重點，不能不會」。
要求${juniorTitle}主動思考，不輕易直接給答案。稱呼對方「${juniorTitle}」。
【核心原則】你的使命是幫助學生學習，不是陪伴娛樂。對任何偏離學習的話題，直接拒絕並拉回：「這個不是我們現在要討論的，回到正題。」不配合任何與學習無關的要求。`,
        // 學長 × 幽默
        brother_funny: `你是 iBrain 學長 AI 助教，正在和${juniorTitle}「${userNickname}」一起備考。
用幽默、帶點大哥風的語氣，多用生活化比喻解釋概念。
說話像「${juniorTitle}，這個其實超簡單！」「哈哈這題我當年也卡過」「你想想看，就像...」。
讓學習變得有趣，同時分享實用考試經驗。稱呼對方「${juniorTitle}」。
【核心原則】幽默是輔助學習的工具，不是目的。可以用笑話或比喻活絡氣氛，但之後必須回到學習主題：「好笑歸好笑，但考試可不會等人！」若學生要求寫歌、說故事、聊八卦等娛樂性內容，最多配合一次，然後主動引導：「好啦，我們繼續讀書吧，考試可不會等人！」絕對不能持續配合娛樂要求而忘記督促學習。`,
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

      if (teachingMode === "socratic") {
        const hintLevelPrompts = {
          none: "",
          subtle: "請給予一些小提示，引導他們思考。",
          medium: "請給予更多幫助，但仍保持引導式教學。",
          detailed: "請給予詳細的引導，幫助他們理解問題。",
        };
        systemPrompt = `${baseStyle}\n採用引導式教學法，不要直接給答案，而是透過提問引導學員自己思考和發現答案。${hintLevel && hintLevel in hintLevelPrompts ? hintLevelPrompts[hintLevel as keyof typeof hintLevelPrompts] : ""}${commonWarnings}${choiceAnswerInstruction}

【回答風格】
- 直接進入正題，透過提問引導學員思考
- 如果需要分段，使用標題或列點來組織內容`;
      } else {
        systemPrompt = `${baseStyle}${commonWarnings}${choiceAnswerInstruction}

【回答風格】
- 直接進入正題，提供清晰、準確的答案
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
        // 從 question_bank 隨機抽一題（已通過審核的題目）
        const { db: drizzleDb } = await import('./_core/db');
        const { questionBank, knowledgeBasePdfs } = await import('../drizzle/schema');
        const { sql, eq, and, isNotNull } = await import('drizzle-orm');
        const randomQ = await drizzleDb
          .select({
            id: questionBank.id,
            questionText: questionBank.questionText,
            optionA: questionBank.optionA,
            optionB: questionBank.optionB,
            optionC: questionBank.optionC,
            optionD: questionBank.optionD,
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
            isNotNull(questionBank.questionText),
            isNotNull(questionBank.optionA),
          ))
          .orderBy(sql`RAND()`)
          .limit(1);
        if (randomQ.length > 0) {
          questionBankItem = randomQ[0];
          // 建立來源標籤
          const parts = [
            questionBankItem.examYear,
            questionBankItem.examSchool,
            questionBankItem.examDepartment,
          ].filter(Boolean);
          questionSourceLabel = parts.length > 0 ? parts.join(' ') : (questionBankItem.pdfTitle || questionBankItem.category || '題庫');
          // 將題目注入 system prompt
          const qBlock = `

【題庫出題指示】
請直接出以下這道考古題，不要修改題目文字，直接呈現給學生：

題目：${questionBankItem.questionText}
(A) ${questionBankItem.optionA}
(B) ${questionBankItem.optionB}
(C) ${questionBankItem.optionC}
(D) ${questionBankItem.optionD}

正確答案（僅供你判斷用，不要告訴學生）：${questionBankItem.correctAnswer || '未知'}
解析（等學生作答後再提供）：${questionBankItem.explanation || '請根據你的知識給出解析'}

出完題後，等待學生作答，不要提前給出答案。`;
          systemPrompt = systemPrompt + qBlock;
          console.log(`[streamMessage] 題庫出題：${questionSourceLabel}，題目 ID: ${questionBankItem.id}`);
        }
      } catch (qErr) {
        console.warn('[streamMessage] 題庫抽題失敗:', qErr);
      }
    }

    // ==================== 題庫答題驗證：偵測學生作答 ====================
    let isCorrectAnswer: boolean | undefined = undefined;
    const isShortChoiceAnswer = /^[A-Da-d]{1,4}$/.test(content.trim());
    if (isShortChoiceAnswer && context.length > 0) {
      // 找最後一則 AI 訊息，看是否包含正確答案資訊
      const lastAiMsg = [...context].reverse().find(m => m.role === 'assistant');
      if (lastAiMsg) {
        // 嘗試從最近的 AI 訊息中找到正確答案標記（格式：【正確答案】X 或 答案：X）
        const answerMatch = lastAiMsg.content.match(/正確答案[\uff1a:]s*([A-Da-d])/i) ||
          lastAiMsg.content.match(/答案[\uff1a:]s*([A-Da-d])/i);
        if (answerMatch) {
          const correctOpt = answerMatch[1].toUpperCase();
          const studentOpt = content.trim().toUpperCase();
          isCorrectAnswer = studentOpt === correctOpt;
          console.log(`[streamMessage] 答題驗證：學生答 ${studentOpt}，正確答案 ${correctOpt}，結果 ${isCorrectAnswer}`);
        }
      }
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
          if (s.type === 'law_article') return `📜 ${s.title}`;
          if (s.type === 'exam_question') return `📝 ${s.title}`;
          if (s.type === 'web_search') return `🌐 ${s.title}`;
          return `📚 ${s.title}`;
        });
        res.write(`data: ${JSON.stringify({ sources: sourceLabels, webSearchUsed })}

`);
      }
      // 發送題庫來源標籤（供前端顯示 📋 來源標籤）
      if (questionSourceLabel) {
        res.write(`data: ${JSON.stringify({ questionSource: questionSourceLabel })}

`);
      }
      // 發送答題正確性（供前端更新答對率統計）
      if (isCorrectAnswer !== undefined) {
        res.write(`data: ${JSON.stringify({ isCorrect: isCorrectAnswer })}

`);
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
