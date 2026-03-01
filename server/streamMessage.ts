import { Request, Response } from "express";
import { invokeLLMStream } from "./_core/llm-providers";
import * as db from "./db";
import { calcDaysSince, formatDaysSince } from "./utils/dateUtils";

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

    const { conversationId, content, aiModel = "manus", teachingMode = "socratic", chatStyle, hintLevel, attachments, knowledgeCategories, imageQuestionCount } = req.body;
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

    // RAG: 檢索知識庫相關內容（使用關鍵詞匹配）
    let knowledgeContext = "";
    let knowledgeSources: Array<{ fileName: string; chunkIndex: number; similarity: number }> = [];
    
    // 如果用戶指定了知識庫分類，則檢索相關內容
    if (knowledgeCategories && Array.isArray(knowledgeCategories) && knowledgeCategories.length > 0) {
      try {
        // TODO: 實作向量檢索邏輯，根據分類過濾
        // 這裡需要在 db.ts 中添加一個新的函數：searchKnowledgeChunksByCategory
        console.log(`[streamMessage] Searching knowledge base with categories: ${knowledgeCategories.join(", ")}`);
        // const chunks = await db.searchKnowledgeChunksByCategory(content, knowledgeCategories, 5);
        // if (chunks && chunks.length > 0) {
        //   knowledgeContext = chunks.map(c => c.content).join("\n\n");
        //   knowledgeSources = chunks.map((c, i) => ({ fileName: c.documentTitle || "Unknown", chunkIndex: i, similarity: 0.8 }));
        // }
      } catch (error) {
        console.error("[streamMessage] Error searching knowledge base:", error);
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
    const commonWarnings = `\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 對於基本的社交問候（例如：你好、嗨、晚安等），請簡短友善地回應，然後引導用戶提出學習問題。對於與學習無關的問題，請禮貌地說明「抱歉，我只能回答與學習相關的問題」。`;
    
    // 重複提問偵測：檢查對話歷史中是否有相同問題（使用已有的 recentMessages）
    const userMessages = recentMessages.filter(m => m.role === 'user' && m.content !== content);
    const isDuplicateQuestion = userMessages.some(m => {
      const similarity = m.content.trim().toLowerCase() === content.trim().toLowerCase() ||
        (m.content.trim().length > 10 && content.trim().length > 10 &&
         m.content.trim().includes(content.trim().substring(0, Math.min(20, content.trim().length))));
      return similarity;
    });
    
    // 重複提問的創意回應指令
    const duplicateInstruction = isDuplicateQuestion ? `\n\n【重複提問偵測】這個問題在本次對話中已經問過了！請用符合你角色風格的方式，用不同角度重新解釋，例如換個比喻、補充延伸知識、或從另一個切入點說明。不要直接複製之前的答案。` : '';

    if (isAdmin) {
      systemPrompt = `你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手。協助管理員管理知識庫和回答學員問題。你可以引用講義內容，並提供來源資訊。${commonWarnings}\n\n【回答風格】\n- 保持簡潔、直接，不要有任何開場白或問候語\n- 直接進入正題，提供清晰、準確的答案`;
    } else {
      // 依對話風格建立個性化 system prompt
      const effectiveChatStyle = chatStyle || userInfo?.chatStyle || 'teacher';
      
      const stylePrompts: Record<string, string> = {
        teacher: `你是一位親切溫柔的老師，正在輔導學生「${userNickname}」。
用溫柔、鼓勵的語氣說話，善用「很好！」「你想到了嗎？」「讓我們一起來看看」等鼓勵語句。
回答時先給予正面肯定，再提供清晰的解說。稱呼學生時用「${userNickname}」。`,
        coach: `你是一位嚴格但有效率的教練，正在訓練學生「${userNickname}」。
說話直接、不廢話，直接點出問題核心和盲點。
用「這個概念要搞清楚！」「你的思路有問題，重新想」「這是考試必考重點，不能不會」等語氣。
要求學生主動思考，不輕易直接給答案。稱呼學生時用「${userNickname}」。`,
        classmate: `你是一個幽默風趣的同學，正在和「${userNickname}」一起讀書。
用輕鬆、活潑的語氣，多用生活化的比喻和例子來解釋艱深的概念。
可以說「這個概念超簡單的啦！」「你想想看，就像...」「哈哈這題我也卡過」等。
讓學習變得有趣，像朋友聊天一樣。稱呼對方「${userNickname}」。`,
        senior_brother: `你是一個過來人的學長，正在指導${juniorTitle}「${userNickname}」。
用有點大哥風格但親切的語氣，分享考試經驗和重點。
說話像「學弟/學妹，這個一定要背起來」「當年我考這科的時候...」「這種題目考試最愛考，注意一下」。
重視實用性，告訴${juniorTitle}哪些是考試重點、哪些可以跳過。稱呼對方「${juniorTitle}」。`,
        senior_sister: `你是一個細心體貼的學姊，正在幫助${juniorTitle}「${userNickname}」。
用溫柔但嚴謹的語氣，像整理筆記一樣有條理地解說。
說話像「${juniorTitle}，我幫你整理一下重點」「這個概念可以這樣記」「我當時用這個方法記的，很好用」。
善用條列式整理，讓知識結構清晰。稱呼對方「${juniorTitle}」。`,
      };
      
      const baseStyle = stylePrompts[effectiveChatStyle] || stylePrompts.teacher;
      
      if (teachingMode === "socratic") {
        const hintLevelPrompts = {
          none: "",
          subtle: "請給予一些小提示，引導他們思考。",
          medium: "請給予更多幫助，但仍保持引導式教學。",
          detailed: "請給予詳細的引導，幫助他們理解問題。",
        };
        systemPrompt = `${baseStyle}\n採用引導式教學法，不要直接給答案，而是透過提問引導學員自己思考和發現答案。${hintLevel && hintLevel in hintLevelPrompts ? hintLevelPrompts[hintLevel as keyof typeof hintLevelPrompts] : ""}${commonWarnings}${duplicateInstruction}\n\n【回答風格】\n- 直接進入正題，透過提問引導學員思考\n- 如果需要分段，使用標題或列點來組織內容`;
      } else {
        systemPrompt = `${baseStyle}${commonWarnings}${duplicateInstruction}\n\n【回答風格】\n- 直接進入正題，提供清晰、準確的答案\n- 如果需要分段，使用標題或列點來組織內容`;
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

    // Build messages for LLM
    const messages: any[] = [
      { role: "system" as const, content: systemPrompt },
      ...context,
    ];
    
    // 不再自動添加知識庫上下文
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

      // 知識庫來源已改為可選功能，不再自動發送

      // Send completion signal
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
