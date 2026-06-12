/**
 * 學習資料流式回應 API（Server-Sent Events）
 * 提供 AI 對話的流式回應功能
 */

import { Request, Response } from "express";
import { getDb, deductUserCredits } from "./db";
import { learningMaterials, learningConversations } from "../drizzle/schema";
import { eq, and, desc } from "drizzle-orm";
import { invokeLLM } from "./_core/llm-providers";
import { calcDaysSince, formatDaysSince } from "./utils/dateUtils";

interface StreamChatRequest {
  materialId: number;
  message: string;
  image?: string;
  conversationHistory?: Array<{
    role: "user" | "assistant";
    content: string;
  }>;
}

/**
 * 處理流式回應請求
 */
export async function handleStreamChat(req: Request, res: Response) {
  try {
    const body: StreamChatRequest = req.body;
    const { materialId, message, image, conversationHistory } = body;
    const userId = (req as any).user?.id; // 從認證中間件獲取用戶 ID

    // 設置 SSE 標頭
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no"); // Disable nginx/proxy buffering
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.flushHeaders(); // Flush headers immediately so Cloud Run doesn't buffer

    // 獲取學習資料詳情
    const db = await getDb();
    if (!db) {
      sendSSE(res, "error", { message: "資料庫連線失敗" });
      res.end();
      return;
    }

    const material = await db
      .select()
      .from(learningMaterials)
      .where(eq(learningMaterials.id, materialId))
      .limit(1);

    if (material.length === 0) {
      sendSSE(res, "error", { message: "學習資料不存在" });
      res.end();
      return;
    }

    // ==================== 快取系統：搜尋相似問題 ====================
    let usedCache = false;
    let cacheHitInfo: any = null;
    let cachedAnswer = "";
    let extractedQuestion = message; // 預設使用原始文字
    
    try {
      const { searchSimilarQuestion } = await import('./qaCacheService');
      const fs = await import('fs');
      
      // 如果有圖片，先提取圖片中的關鍵問題
      if (image) {
        try {
          const { invokeLLM } = await import('./_core/llm');
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 檢測到圖片，開始提取問題...\n`);
          
          // 構建圖片訊息
          const imageMessages: any[] = [
            {
              role: 'system' as const,
              content: '請分析這張圖片，提取其中的主要問題或題目內容。只需要用一句話概括問題的核心內容，不需要回答問題。'
            },
            {
              role: 'user' as const,
              content: [
                {
                  type: 'text' as const,
                  text: message || '請提取這張圖片中的問題'
                },
                {
                  type: 'image_url' as const,
                  image_url: {
                    url: image
                  }
                }
              ]
            }
          ];
          
          // 調用 LLM 提取問題
          const extractionResult = await invokeLLM({ messages: imageMessages });
          extractedQuestion = extractionResult.choices[0].message.content.trim();
          
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 提取的問題: ${extractedQuestion}\n`);
        } catch (error) {
          fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 問題提取失敗: ${error}\n`);
          console.error("[Learning Material Stream] 問題提取失敗:", error);
          // 提取失敗不影響正常流程，使用原始文字
        }
      }
      
      // 確定快取分類（學習資料區使用 learning_material 類型）
      const cacheCategory = "learning_material";
      const contextId = materialId.toString(); // 使用學習資料 ID 作為 contextId
      
      fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 搜尋快取: category=${cacheCategory}, contextId=${contextId}, question=${extractedQuestion.substring(0, 50)}\n`);
      
      // 搜尋相似問題（使用提取的問題文字，搜尋所有類別）
      const similarQuestion = await searchSimilarQuestion(
        extractedQuestion,
        cacheCategory,
        true, // 搜尋所有類別，讓快取可以跨區域共享
        undefined, // contextType
        contextId
      );
      
      if (similarQuestion) {
        usedCache = true;
        cacheHitInfo = similarQuestion;
        cachedAnswer = similarQuestion.answer;
        
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 快取命中！cache_id=${similarQuestion.cacheId}, hitCount=${similarQuestion.hitCount}\n`);
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] userId: current=${userId}, cached=${similarQuestion.userId}, createdAt=${similarQuestion.createdAt}\n`);
        
        // 檢查是否為同一用戶重複提問
        if (userId && similarQuestion.userId === userId) {
          // 同一用戶重複提問，顯示時間提示
          const daysDiff = calcDaysSince(similarQuestion.createdAt);
          const timeHint = formatDaysSince(daysDiff);
          cachedAnswer = `🔄 **您之前在 [${timeHint}] 問過類似問題，這是之前的答案：**\n\n${cachedAnswer}`;
        } else if (similarQuestion.userId === null || similarQuestion.hitCount >= 1) {
          // 情境 1：cached userId 為 null（舊快取記錄，無法判斷是否為同一用戶）
          // 情境 2：hitCount >= 1（多人提問）
          const totalAskers = similarQuestion.hitCount + 2; // +2 是因為：1. 原始提問者 2. 當前提問者
          cachedAnswer = `💡 **這題已有 ${totalAskers} 人問過，是很多同學的共同問題！**\n\n${cachedAnswer}`;
        }
      } else {
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 未命中快取\n`);
      }
    } catch (error) {
      const fs = await import('fs');
      fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 快取搜尋錯誤: ${error}\n`);
      console.error("[Learning Material Stream] 快取搜尋失敗:", error);
      // 快取搜尋失敗不影響正常流程
    }

    // 如果命中快取，直接返回快取答案
    if (usedCache && cachedAnswer) {
      // 模擬流式回應（逐字發送）
      const words = cachedAnswer.split("");
      for (let i = 0; i < words.length; i++) {
        sendSSE(res, "data", { content: words[i] });
        // 添加延遲以模擬流式效果
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      // 發送完成訊號
      sendSSE(res, "done", { message: "Stream completed (from cache)" });
      res.end();
      return;
    }

    // 未命中快取，調用 LLM 生成答案
    // 準備訊息
    const messages: any[] = [
      {
        role: "system",
        content: `你是 AI 學習助教，專門幫助學生理解和學習 PDF 資料「${material[0].title}」的內容。

請遵守以下規則：
1. 只回答與當前 PDF 學習資料相關的問題
2. 如果學生問的問題與 PDF 內容無關，請禮貌地提醒他們專注於學習資料
3. 提供清晰、易懂的解釋，並舉例說明
4. 鼓勵學生思考和提問

請用繁體中文回答。`,
      },
    ];

    // 添加對話歷史
    if (conversationHistory && conversationHistory.length > 0) {
      messages.push(...conversationHistory);
    }

    // 添加當前訊息
    if (image) {
      messages.push({
        role: "user",
        content: [
          {
            type: "text",
            text: message,
          },
          {
            type: "image_url",
            image_url: {
              url: image,
            },
          },
        ],
      });
    } else {
      messages.push({
        role: "user",
        content: message,
      });
    }

    // 調用 LLM API（目前不支援流式回應，先模擬）
    // TODO: 未來可以改用支援流式回應的 LLM API
    const response = await invokeLLM({
      messages,
    });

    const fullResponse = response.choices[0].message.content;

    // 模擬流式回應（逐字發送）
    const words = fullResponse.split("");
    for (let i = 0; i < words.length; i++) {
      sendSSE(res, "data", { content: words[i] });
      // 添加延遲以模擬流式效果
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    // ==================== 快取系統：保存新問答 ====================
    if (!usedCache && fullResponse && !fullResponse.includes('生成回應時發生錯誤')) {
      try {
        const { saveToCache } = await import('./qaCacheService');
        const fs = await import('fs');
        
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 準備保存到快取...\n`);
        
        const cacheCategory = "learning_material";
        const contextId = materialId.toString();
        
        // 保存到快取（使用提取的問題文字）
        const cacheId = await saveToCache(
          extractedQuestion,
          fullResponse,
          cacheCategory,
          "pdf_id", // contextType
          contextId,
          userId // 傳遞用戶 ID
        );
        
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 已保存到快取，cache_id=${cacheId}\n`);
      } catch (error) {
        const fs = await import('fs');
        fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [Learning Material Stream] 快取保存錯誤: ${error}\n`);
        console.error("[Learning Material Stream] 快取保存失敗:", error);
        // 快取保存失敗不影響正常流程
      }
    }

    // ==================== 對話記錄：保存到資料庫 ====================
    if (userId) {
      try {
        // 準備對話資料
        const updatedConversation = [
          ...(conversationHistory || []),
          { role: "user" as const, content: message },
          { role: "assistant" as const, content: fullResponse }
        ];
        
        // 查詢是否已有對話記錄
        const existingConversation = await db
          .select()
          .from(learningConversations)
          .where(
            and(
              eq(learningConversations.materialId, materialId),
              eq(learningConversations.userId, userId)
            )
          )
          .orderBy(desc(learningConversations.updatedAt))
          .limit(1);
        
        if (existingConversation.length > 0) {
          // 更新現有對話記錄
          await db
            .update(learningConversations)
            .set({
              conversationData: updatedConversation,
              updatedAt: new Date().toISOString()
            })
            .where(eq(learningConversations.id, existingConversation[0].id));
        } else {
          // 創建新對話記錄
          await db.insert(learningConversations).values({
            materialId,
            userId,
            conversationData: updatedConversation,
            title: `學習記錄 - ${material[0].title}`,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        }
        
        console.log(`[學習資料區] 對話記錄已保存，materialId=${materialId}, userId=${userId}`);
      } catch (error) {
        console.error("[學習資料區] 對話記錄保存失敗:", error);
        // 對話記錄保存失敗不影響正常流程
      }
    }

    // 扣點（智能課堂問問題扣 1 點）
    if (userId) {
      try {
        await deductUserCredits(userId, 1, 'tutor_chat_classroom', '智能課堂問問題 -1 點');
      } catch { /* 扣點失敗不影響回答 */ }
    }

    // 發送完成訊號
    sendSSE(res, "done", { message: "Stream completed" });
    res.end();
  } catch (error: any) {
    console.error("流式回應錯誤:", error);
    sendSSE(res, "error", { message: error.message });
    res.end();
  }
}

/**
 * 發送 SSE 訊息
 */
function sendSSE(res: Response, event: string, data: any) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}
