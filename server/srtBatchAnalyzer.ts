import { Request, Response } from "express";
import { invokeLLM } from "./_core/llm-providers";

/** 解析 SRT 字幕檔，回傳 { index, startSec, endSec, text } 陣列 */
function parseSRT(srtContent: string) {
  const blocks = srtContent.trim().replace(/\r\n/g, "\n").split(/\n\n+/);
  const entries: { index: number; startSec: number; endSec: number; text: string }[] = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length < 3) continue;
    const timeLine = lines[1];
    const match = timeLine.match(
      /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/
    );
    if (!match) continue;
    const startSec =
      parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseInt(match[3]);
    const endSec =
      parseInt(match[5]) * 3600 + parseInt(match[6]) * 60 + parseInt(match[7]);
    const text = lines.slice(2).join(" ").trim();
    entries.push({ index: parseInt(lines[0]), startSec, endSec, text });
  }
  return entries;
}

/** 將秒數轉換為 mm:ss 格式 */
function secToMinSec(sec: number): string {
  const mins = Math.floor(sec / 60);
  const secs = sec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/** 將秒數轉換為 SRT 時間格式 */
function secToSrtTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},000`;
}

/** 分析單個 SRT 內容，回傳知識點和 QA */
async function analyzeSrtContent(srtContent: string, filename: string, subject?: string, examType?: string): Promise<{
  startTime: string;
  filename: string;
  knowledge: Array<{ title: string; summary: string }>;
  qa: Array<{ question: string; answer: string }>;
}> {
  const entries = parseSRT(srtContent);
  if (entries.length === 0) {
    return { startTime: "0:00", filename, knowledge: [], qa: [] };
  }

  // 取第一個字幕的開始時間作為 startTime
  const firstStartSec = entries[0].startSec;
  const startTime = secToMinSec(firstStartSec);

  const totalSec = entries[entries.length - 1].endSec;
  const totalMin = Math.floor(totalSec / 60);

  // 均勻採樣最多 300 個片段（1小時課程約 600+ 片段，取 300 保留足夠細節）
  const MAX_SAMPLES = 300;
  let sampledEntries = entries;
  if (entries.length > MAX_SAMPLES) {
    const step = entries.length / MAX_SAMPLES;
    sampledEntries = Array.from({ length: MAX_SAMPLES }, (_, i) => entries[Math.floor(i * step)]);
    if (sampledEntries[0] !== entries[0]) sampledEntries.unshift(entries[0]);
    if (sampledEntries[sampledEntries.length - 1] !== entries[entries.length - 1]) {
      sampledEntries.push(entries[entries.length - 1]);
    }
  }
  const fullText = sampledEntries.map(e => `[${secToSrtTime(e.startSec)}] ${e.text}`).join("\n");

  // 組合類科資訊
  const subjectContext = subject
    ? `\n\n重要：這是一堂《${subject}》課程${examType ? `，針對《${examType}》準備` : ""}。請以${subject}專業角度分析，知識點標題使用專業術語，問答題答案可引用相關法條或學說。`
    : "";

  // Step 1: 生成知識點
  let knowledge: Array<{ title: string; startTime: string; summary: string }> = [];
  try {
    const pointsResp = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `你是一位專業課程設計助手。請根據以下課程字幕內容，深入分析並切割出 8-15 個知識點（依課程長度和內容豐富度決定數量）。
每個知識點需包含：
- title：標題（簡短、清楚，10字以內，能代表該段核心概念）
- startTime：此知識點開始的時間，必須直接從字幕中 [HH:MM:SS] 格式的時間戳取得，格式為 "MM:SS" 或 "H:MM:SS"（例如 "8:45" 或 "1:23:10"），不可自行推算
- summary：摘要（3-5句話，詳細說明此知識點的核心內容、重要概念、法條或案例）

字幕格式為 [HH:MM:SS] 文字，startTime 必須是字幕中實際出現的時間戳，精確對應該知識點開始的位置。
全片總長 ${totalMin} 分鐘（${totalSec} 秒）。
注意：請確保知識點涵蓋課程所有重要段落，不要遺漏重要概念。

請以 JSON 格式回傳：
{"points": [{"title": "知識點標題", "startTime": "MM:SS", "summary": "摘要內容"}]}${subjectContext}`,
        },
        { role: "user", content: fullText },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "knowledge_points",
          strict: true,
          schema: {
            type: "object",
            properties: {
              points: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    startTime: { type: "string" },
                    summary: { type: "string" },
                  },
                  required: ["title", "startTime", "summary"],
                  additionalProperties: false,
                },
              },
            },
            required: ["points"],
            additionalProperties: false,
          },
        },
      },
    });
    const content = pointsResp.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content);
    knowledge = (parsed.points ?? []).map((p: any) => ({
      title: p.title ?? "",
      startTime: p.startTime ?? "0:00",
      summary: p.summary ?? "",
    }));
  } catch (err: any) {
    console.error(`[srtBatchAnalyzer] knowledge points failed for ${filename}:`, err.message);
  }

  // Step 2: 生成 QA 問答題
  let qa: Array<{ question: string; answer: string }> = [];
  try {
    const qaResp = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `你是一位專業課程出題助手。請根據以下課程字幕內容，出 8-15 道深入的問答題（QA，依課程長度和內容豐富度決定數量）。
每道題目需包含：
- 問題（清楚、具體，針對課程重點，涵蓋定義、比較、應用、案例分析等不同層次）
- 參考答案（3-6句話，完整、詳細，包含關鍵概念和必要說明）

注意：
1. 題目要涵蓋課程所有重要主題，不要集中在某一段
2. 難度要有層次：基礎理解、概念比較、實際應用
3. 答案要完整，能讓學生真正理解

請以 JSON 格式回傳：
{"qa": [{"question": "問題", "answer": "參考答案"}]}${subjectContext}`,
        },
        { role: "user", content: fullText },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "qa_questions",
          strict: true,
          schema: {
            type: "object",
            properties: {
              qa: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    question: { type: "string" },
                    answer: { type: "string" },
                  },
                  required: ["question", "answer"],
                  additionalProperties: false,
                },
              },
            },
            required: ["qa"],
            additionalProperties: false,
          },
        },
      },
    });
    const content = qaResp.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content);
    qa = parsed.qa ?? [];
  } catch (err: any) {
    console.error(`[srtBatchAnalyzer] qa failed for ${filename}:`, err.message);
  }

  return { startTime, filename, knowledge, qa };
}

/**
 * SRT 批次分析 SSE 端點
 * POST /api/srt-batch-analyze
 * Body: multipart/form-data，files[] 為多個 SRT 檔案
 */
export async function handleSrtBatchAnalyze(req: Request, res: Response) {
  // SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const sendEvent = (data: object) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
    if ((res as any).flush) (res as any).flush();
  };

  try {
    const subject = (req.body?.subject as string) || "";
    const examType = (req.body?.examType as string) || "";
    const files = (req as any).files as Express.Multer.File[];
    if (!files || files.length === 0) {
      sendEvent({ type: "error", message: "未收到 SRT 檔案" });
      res.end();
      return;
    }

    const total = files.length;
    sendEvent({ type: "start", total });

    const results: Array<{
      startTime: string;
      filename: string;
      knowledge: Array<{ title: string; summary: string }>;
      qa: Array<{ question: string; answer: string }>;
    }> = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      // 修正中文檔名亂碼
      let filename = file.originalname;
      try {
        const decoded = Buffer.from(filename, "latin1").toString("utf8");
        if (decoded !== filename) filename = decoded;
      } catch {}
      // 移除 .srt 副檔名
      const displayName = filename.replace(/\.srt$/i, "");

      sendEvent({ type: "progress", current: i + 1, total, filename: displayName, status: "processing" });

      try {
        const srtContent = file.buffer.toString("utf8");
        const result = await analyzeSrtContent(srtContent, displayName, subject, examType);
        results.push(result);
        sendEvent({ type: "progress", current: i + 1, total, filename: displayName, status: "done" });
      } catch (err: any) {
        console.error(`[srtBatchAnalyzer] failed for ${filename}:`, err.message);
        sendEvent({ type: "progress", current: i + 1, total, filename: displayName, status: "error", error: err.message });
        // 即使失敗也加入空結果，保持順序
        results.push({ startTime: "0:00", filename: displayName, knowledge: [], qa: [] });
      }
    }

    sendEvent({ type: "done", results });
  } catch (err: any) {
    console.error("[srtBatchAnalyzer] fatal error:", err.message);
    sendEvent({ type: "error", message: err.message });
  }

  res.end();
}
