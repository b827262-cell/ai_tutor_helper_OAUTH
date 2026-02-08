import { Request, Response } from "express";
import { invokeLLMStream } from "./_core/llm";
import * as db from "./db";
import { generateEmbedding, cosineSimilarity } from "./vectorEmbeddingService";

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

    const { conversationId, content, aiModel = "manus", teachingMode = "socratic", hintLevel, attachments } = req.body;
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

    // Save user message
    const userMessageId = await db.createMessage({
      conversationId,
      role: "user",
      content,
      attachments,
    });

    // Get recent messages (last 10)
    const recentMessages = await db.getRecentMessages(conversationId, 10);

    // Build context
    const context = recentMessages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    // RAG: 檢索知識庫相關內容（使用向量相似度）
    let knowledgeContext = "";
    try {
      console.log('[RAG] 開始檢索知識庫...');
      console.log('[RAG] 用戶問題:', content);
      
      // 檢索相關的知識庫 chunks
      const allChunks = await db.getAllKnowledgeChunks(userId);
      console.log('[RAG] 知識庫總 chunks 數量:', allChunks.length);
      
      if (allChunks.length > 0) {
        // 生成用戶問題的 embedding 向量
        console.log('[RAG] 正在生成問題的 embedding 向量...');
        const queryEmbedding = await generateEmbedding(content);
        console.log('[RAG] 向量生成成功，維度:', queryEmbedding.length);
        
        // 計算每個 chunk 的餘弦相似度
        const chunksWithScores = allChunks.map((chunk) => {
          try {
            const chunkEmbedding = JSON.parse(chunk.embedding);
            const score = cosineSimilarity(queryEmbedding, chunkEmbedding);
            return { ...chunk, score };
          } catch (error) {
            console.error('[RAG] 解析 embedding 失敗:', error);
            return { ...chunk, score: 0 };
          }
        });
        
        // 排序並取 top 10，只保留相似度 > 0.3 的 chunks
        const topChunks = chunksWithScores
          .filter(chunk => chunk.score > 0.3)
          .sort((a, b) => b.score - a.score)
          .slice(0, 10);
        
        console.log('[RAG] Top 10 chunks 相似度分數:');
        topChunks.forEach((chunk, index) => {
          console.log(`  ${index + 1}. Score: ${chunk.score.toFixed(4)} | 來源: ${chunk.documentTitle} | 內容預覽: ${(chunk.chunkText || '').substring(0, 50)}...`);
        });
        
        if (topChunks.length > 0) {
          knowledgeContext = "\n\n【知識庫參考資料】\n" + topChunks.map((chunk, index) => 
            `${index + 1}. ${chunk.chunkText}\n來源：${chunk.documentTitle || '未知'}（相似度：${(chunk.score * 100).toFixed(1)}%）`
          ).join("\n\n");
          console.log(`[RAG] 成功檢索到 ${topChunks.length} 個相關 chunks，已添加到 prompt`);
        } else {
          console.log('[RAG] 沒有找到相似度 > 0.3 的 chunks');
        }
      }
    } catch (error) {
      console.error("[streamMessage] RAG 檢索失敗:", error);
      // 如果 RAG 失敗，繼續執行，不中斷對話
    }

    // Build system prompt based on role and teaching mode
    const isAdmin = userRole === "admin";
    let systemPrompt = "";

    if (isAdmin) {
      systemPrompt = "你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手。協助管理員管理知識庫和回答學員問題。你可以引用講義內容，並提供來源資訊。\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 只回答與學習相關的問題（例如：考試、課程、知識點、解題方法等），對於與學習無關的問題請禮貌地說明「抱歉，我只能回答與學習相關的問題」。\n\n回答請保持簡潔、清晰，不要使用刪除線或過多的自我介紹。第一次打招呼請說：「你好我是 iBrain 智匯，你可以問我有關考試學習或知識庫查詢的任何問題，我都很樂意為您服務！」" + knowledgeContext;
    } else {
      if (teachingMode === "socratic") {
        const hintLevelPrompts = {
          none: "",
          subtle: "請給於學員一些小提示，引導他們思考。",
          medium: "請給於學員更多幫助，但仍保持引導式教學。",
          detailed: "請給於學員詳細的引導，幫助他們理解問題。",
        };
        systemPrompt = `你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手，採用蘇格拉底式教學法。不要直接給答案，而是透過提問引導學員自己思考和發現答案。${hintLevel && hintLevel in hintLevelPrompts ? hintLevelPrompts[hintLevel as keyof typeof hintLevelPrompts] : ""}\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 只回答與學習相關的問題（例如：考試、課程、知識點、解題方法等），對於與學習無關的問題請禮貌地說明「抱歉，我只能回答與學習相關的問題」。\n\n回答請保持簡潔、清晰，不要使用刪除線或過多的自我介紹。第一次打招呼請說：「你好我是 iBrain 智匯，你可以問我有關考試學習或知識庫查詢的任何問題，我都很樂意為您服務！」` + knowledgeContext;
      } else {
        systemPrompt = "你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手。協助學員學習和解答問題。請提供清晰、準確的答案。\n\n【重要警告】\n1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。\n2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。\n3. 保持中立客觀，不批評任何補習班或教育機構。\n4. 只回答與學習相關的問題（例如：考試、課程、知識點、解題方法等），對於與學習無關的問題請禮貌地說明「抱歉，我只能回答與學習相關的問題」。\n\n回答請保持簡潔，不要使用刪除線或過多的自我介紹。第一次打招呼請說：「你好我是 iBrain 智匯，你可以問我有關考試學習或知識庫查詢的任何問題，我都很樂意為您服務！」" + knowledgeContext;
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

    // 添加當前用戶訊息（包含圖片附件）
    if (imageAttachments.length > 0) {
      // 如果有圖片附件，使用 multimodal 格式
      messages.push({
        role: 'user' as const,
        content: [
          { type: 'text', text: content },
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
        content
      });
    }

    // Stream AI response
    let fullResponse = "";
    
    try {
      for await (const chunk of invokeLLMStream({ messages })) {
        fullResponse += chunk;
        // Send chunk to client
          res.write(`data: ${JSON.stringify({ content: chunk })}

`);
      }

      // Save AI message to database
      await db.createMessage({
        conversationId,
        role: "assistant",
        content: fullResponse,
      });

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
