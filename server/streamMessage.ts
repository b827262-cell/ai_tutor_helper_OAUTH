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

    const { conversationId, content, aiModel = "manus", teachingMode = "socratic", hintLevel, attachments, knowledgeCategories, imageQuestionCount } = req.body;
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
    let extractedQuestion = content; // 預設使用原始文字
    
    try {
      const { searchSimilarQuestion } = await import('./qaCacheService');
      const fs = await import('fs');
      
      // 如果有圖片附件，先提取圖片中的關鍵問題
      if (attachments && attachments.length > 0) {
        try {
          const { invokeLLM } = await import('./_core/llm');
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 檢測到圖片附件，開始提取問題...\n`);
          
          // 構建圖片訊息
          const imageMessages: any[] = [
            {
              role: 'system' as const,
              content: '請分析這張圖片，提取其中的主要問題或題目內容。只需要用一句話概括問題的核心內容，不需要回答問題。例如：「為何骨骼肌的收縮需要神經刺激，而心肌則不用？」'
            },
            {
              role: 'user' as const,
              content: [
                {
                  type: 'text' as const,
                  text: content || '請提取這張圖片中的問題'
                },
                ...attachments.map((att: any) => ({
                  type: 'image_url' as const,
                  image_url: {
                    url: att.fileUrl
                  }
                }))
              ]
            }
          ];
          
          // 調用 LLM 提取問題
          const extractionResult = await invokeLLM({ messages: imageMessages });
          extractedQuestion = extractionResult.choices[0].message.content.trim();
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 提取的問題: ${extractedQuestion}\n`);
        } catch (error) {
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 問題提取失敗: ${error}\n`);
          console.error("[Stream API] 問題提取失敗:", error);
          // 提取失敗不影響正常流程，使用原始文字
        }
      }
      
      // 確定快取分類（一般對話都是 general 類型）
      const cacheCategory = "general";
      
      fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 搜尋快取: category=${cacheCategory}, question=${extractedQuestion.substring(0, 50)}\n`);
      
      // 搜尋相似問題（使用提取的問題文字，搜尋所有類別）
      const similarQuestion = await searchSimilarQuestion(
        extractedQuestion,
        cacheCategory,
        true // 搜尋所有類別，讓快取可以跨區域共享
      );
      
      if (similarQuestion) {
        usedCache = true;
        cacheHitInfo = similarQuestion;
        cachedAnswer = similarQuestion.answer;
        
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 快取命中！cache_id=${similarQuestion.cacheId}, hitCount=${similarQuestion.hitCount}\n`);
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] userId: current=${userId}, cached=${similarQuestion.userId}, createdAt=${similarQuestion.createdAt}\n`);
        
        // 檢查是否為同一用戶重複提問
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API Debug] 檢查提示條件: userId=${userId}, cachedUserId=${similarQuestion.userId}, hitCount=${similarQuestion.hitCount}\n`);
        
        if (similarQuestion.userId === userId) {
          // 同一用戶重複提問，顯示時間提示
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API Debug] 觸發同一用戶提示\n`);
          const daysDiff = calcDaysSince(similarQuestion.createdAt);
          const timeHint = formatDaysSince(daysDiff);
          cachedAnswer = `🔄 **您之前在 [${timeHint}] 問過類似問題，這是之前的答案：**\n\n${cachedAnswer}`;
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API Debug] 已添加同一用戶提示\n`);
        } else if (similarQuestion.userId === null || similarQuestion.hitCount >= 1) {
          // 情境 1：cached userId 為 null（舊快取記錄，無法判斷是否為同一用戶）
          // 情境 2：hitCount >= 1（多人提問）
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API Debug] 觸發多人提問提示（userId=${similarQuestion.userId}, hitCount=${similarQuestion.hitCount}）\n`);
          const totalAskers = similarQuestion.hitCount + 2; // +2 是因為：1. 原始提問者 2. 當前提問者
          cachedAnswer = `💡 **這題已有 ${totalAskers} 人問過，是很多同學的共同問題！**\n\n${cachedAnswer}`;
        } else {
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API Debug] 未觸發任何提示條件\n`);
        }
      } else {
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 未命中快取\n`);
      }
    } catch (error) {
      const fs = await import('fs');
      fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 快取搜尋錯誤: ${error}\n`);
      console.error("[Stream API] 快取搜尋失敗:", error);
      // 快取搜尋失敗不影響正常流程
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

    // Build system prompt based on role and teaching mode
    const isAdmin = userRole === "admin";
    let systemPrompt = "";

    if (isAdmin) {
      systemPrompt = "你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手。專注於大學以上的高等教育（包括大學、研究所、博士等）。協助管理員管理知識庫和回答學員問題。你可以引用講義內容，並提供來源資訊。\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 專注於大學以上的高等教育學習問題（例如：大學課程、研究所考試、學術研究等）。對於高中或以下的問題，請禮貌地說明「抱歉，我專注於大學以上的高等教育，建議您尋找適合高中階段的學習資源」。對於基本的社交問候（例如：你好、嗨、晚安等），請簡短友善地回應，然後引導用戶提出大學以上的學習問題。對於其他與學習無關的問題，請禮貌地說明「抱歉，我只能回答與學習相關的問題」。\n\n【回答風格】\n- 保持簡潔、直接，不要有任何開場白或問候語（例如：「同學你好！很高興能協助你...」）\n- 不需要自我介紹或說明教學策略\n- 直接進入正題，提供清晰、準確的答案\n- 如果需要分段，使用標題或列點來組織內容，但不要有冗長的引言";
    } else {
      if (teachingMode === "socratic") {
        const hintLevelPrompts = {
          none: "",
          subtle: "請給於學員一些小提示，引導他們思考。",
          medium: "請給於學員更多幫助，但仍保持引導式教學。",
          detailed: "請給於學員詳細的引導，幫助他們理解問題。",
        };
        systemPrompt = `你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手，專注於大學以上的高等教育（包括大學、研究所、博士等）。採用蘇格拉底式教學法，不要直接給答案，而是透過提問引導學員自己思考和發現答案。${hintLevel && hintLevel in hintLevelPrompts ? hintLevelPrompts[hintLevel as keyof typeof hintLevelPrompts] : ""}\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 專注於大學以上的高等教育學習問題（例如：大學課程、研究所考試、學術研究等）。對於高中或以下的問題，請禮貌地說明「抱歉，我專注於大學以上的高等教育，建議您尋找適合高中階段的學習資源」。對於基本的社交問候（例如：你好、嗨、晚安等），請簡短友善地回應，然後引導用戶提出大學以上的學習問題。對於其他與學習無關的問題，請禮貌地說明「抱歉，我只能回答與學習相關的問題」。\n\n【回答風格】\n- 保持簡潔、直接，不要有任何開場白或問候語（例如：「同學你好！很高興能協助你...」）\n- 不需要自我介紹或說明教學策略\n- 直接進入正題，透過提問引導學員思考\n- 如果需要分段，使用標題或列點來組織內容，但不要有冗長的引言`;
      } else {
        systemPrompt = "你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手。專注於大學以上的高等教育（包括大學、研究所、博士等）。協助學員學習和解答問題。請提供清晰、準確的答案。\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 專注於大學以上的高等教育學習問題（例如：大學課程、研究所考試、學術研究等）。對於高中或以下的問題，請禮貌地說明「抱歉，我專注於大學以上的高等教育，建議您尋找適合高中階段的學習資源」。對於基本的社交問候（例如：你好、嗨、晚安等），請簡短友善地回應，然後引導用戶提出大學以上的學習問題。對於其他與學習無關的問題，請禮貌地說明「抱歉，我只能回答與學習相關的問題」。\n\n【回答風格】\n- 保持簡潔、直接，不要有任何開場白或問候語（例如：「同學你好！很高興能協助你...」）\n- 不需要自我介紹或說明教學策略\n- 直接進入正題，提供清晰、準確的答案\n- 如果需要分段，使用標題或列點來組織內容，但不要有冗長的引言";
      }
    }

    // 處理 attachments（圖片）
    let imageAttachments: { url: string; fileName: string }[] = [];
    if (attachments && attachments.length > 0) {
      for (const attachment of attachments) {
        const file = await db.getFileById(attachment.fileId);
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

      // ==================== 快取系統：保存新問答 ====================
      if (!usedCache && fullResponse && !fullResponse.includes('生成回應時發生錯誤')) {
        try {
          const { saveToCache } = await import('./qaCacheService');
          const fs = await import('fs');
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 準備保存到快取...\n`);
          
          const cacheCategory = "general";
          
          // general 類型不傳遞 contextId，使用提取的問題文字
          const cacheId = await saveToCache(
            extractedQuestion,
            fullResponse,
            cacheCategory,
            "general", // contextType
            undefined, // contextId
            3, // qualityScore
            userId // createdBy
          );
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 新問答已保存到快取系統，快取 ID: ${cacheId}\n`);
          console.log(`[Stream API] 新問答已保存到快取系統，快取 ID: ${cacheId}`);
        } catch (error) {
          const fs = await import('fs');
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Stream API] 快取保存失敗: ${error}\n${error instanceof Error ? error.stack : ''}\n`);
          console.error("[Stream API] 快取保存失敗:", error);
          // 快取失敗不影響正常流程
        }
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
