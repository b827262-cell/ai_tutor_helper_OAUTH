/**
 * 學習資料流式回應 API（Server-Sent Events）
 * 提供 AI 對話的流式回應功能
 */

import { Request, Response } from "express";
import { getDb } from "./db";
import { learningMaterials } from "../drizzle/schema";
import { eq } from "drizzle-orm";
import { invokeLLM } from "./_core/llm-providers";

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

    // 設置 SSE 標頭
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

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
