import { Request, Response } from "express";
import { invokeLLMStream } from "./_core/llm-providers";
import * as db from "./db";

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

    const { conversationId, content, aiModel = "manus", teachingMode = "socratic", hintLevel, attachments, knowledgeCategories } = req.body;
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
