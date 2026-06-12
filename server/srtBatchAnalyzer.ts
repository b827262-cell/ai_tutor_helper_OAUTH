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

/** 將 entries 重新組合為 SRT 字串 */
function entriesToSRT(entries: { index: number; startSec: number; endSec: number; text: string }[]): string {
  return entries.map(e =>
    `${e.index}\n${secToSrtTime(e.startSec)} --> ${secToSrtTime(e.endSec)}\n${e.text}`
  ).join("\n\n") + "\n";
}

type KnowledgePoint = {
  title: string;
  startTime: string;
  summary: string;
  qa: Array<{ question: string; answer: string }>;
};

/**
 * AI 字幕修正：分段修正錯別字、語音辨識錯誤
 * 每次最多處理 CHUNK_SIZE 條字幕，避免 token 超限
 */
async function correctSrtEntries(
  entries: { index: number; startSec: number; endSec: number; text: string }[],
  subject?: string,
  examType?: string
): Promise<{ index: number; startSec: number; endSec: number; text: string }[]> {
  const CHUNK_SIZE = 60; // 每次修正 60 條字幕
  const corrected: { index: number; startSec: number; endSec: number; text: string }[] = [];

  const subjectHint = subject
    ? `這是一堂《${subject}》課程${examType ? `，針對《${examType}》準備` : ""}。`
    : "";

  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = entries.slice(i, i + CHUNK_SIZE);
    const inputLines = chunk.map(e => `[${e.index}] ${e.text}`).join("\n");

    try {
      const resp = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `你是一位專業字幕校對助手。${subjectHint}
請修正以下語音辨識字幕中的錯誤，包括：
1. 同音字錯誤（如「的地得」、「再在」、法律術語的同音錯誤）
2. 斷詞錯誤（語音辨識造成的不自然斷句）
3. 專業術語錯誤（如法條名稱、學術名詞的辨識錯誤）
4. 明顯的語意不通順

規則：
- 保持原意，只修正明顯的辨識錯誤，不要改寫內容
- 每行格式為 [序號] 字幕文字，請保持相同格式輸出
- 如果某行沒有錯誤，原樣輸出即可
- 輸出行數必須與輸入完全相同`,
          },
          { role: "user", content: inputLines },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "corrected_subtitles",
            strict: true,
            schema: {
              type: "object",
              properties: {
                lines: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      index: { type: "integer" },
                      text: { type: "string" },
                    },
                    required: ["index", "text"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["lines"],
              additionalProperties: false,
            },
          },
        },
      });

      const content = resp.choices?.[0]?.message?.content ?? "{}";
      const parsed = JSON.parse(content);
      const correctedLines: { index: number; text: string }[] = parsed.lines ?? [];

      // 用修正後的文字替換原始 entries
      for (let j = 0; j < chunk.length; j++) {
        const original = chunk[j];
        const fix = correctedLines.find(l => l.index === original.index);
        corrected.push({
          ...original,
          text: fix?.text ?? original.text,
        });
      }
    } catch (err: any) {
      console.error(`[srtBatchAnalyzer] correction failed for chunk ${i}-${i + CHUNK_SIZE}:`, err.message);
      // 修正失敗時保留原始字幕
      corrected.push(...chunk);
    }
  }

  return corrected;
}

/** 分析單個 SRT 內容，回傳知識點（含 QA）*/
async function analyzeSrtContent(
  srtContent: string,
  filename: string,
  subject?: string,
  examType?: string,
  enableCorrection?: boolean,
  onProgress?: (step: "correcting" | "analyzing", chunkIndex?: number, totalChunks?: number) => void
): Promise<{
  startTime: string;
  filename: string;
  knowledge: KnowledgePoint[];
  correctedSrt: string;
}> {
  const entries = parseSRT(srtContent);
  if (entries.length === 0) {
    return { startTime: "0:00", filename, knowledge: [], correctedSrt: srtContent };
  }

  // 取第一個字幕的開始時間作為 startTime
  const firstStartSec = entries[0].startSec;
  const startTime = secToMinSec(firstStartSec);

  const totalSec = entries[entries.length - 1].endSec;
  const totalMin = Math.floor(totalSec / 60);

  // ── 步驟 1：AI 字幕修正（可選）──
  let correctedEntries = entries;
  let correctedSrt = "";
  if (enableCorrection) {
    onProgress?.("correcting");
    correctedEntries = await correctSrtEntries(entries, subject, examType);
    correctedSrt = entriesToSRT(correctedEntries);
  }

  // ── 步驟 2：均勻採樣最多 300 個片段（使用修正後字幕）──
  const MAX_SAMPLES = 300;
  let sampledEntries = correctedEntries;
  if (correctedEntries.length > MAX_SAMPLES) {
    const step = correctedEntries.length / MAX_SAMPLES;
    sampledEntries = Array.from({ length: MAX_SAMPLES }, (_, i) => correctedEntries[Math.floor(i * step)]);
    if (sampledEntries[0] !== correctedEntries[0]) sampledEntries.unshift(correctedEntries[0]);
    if (sampledEntries[sampledEntries.length - 1] !== correctedEntries[correctedEntries.length - 1]) {
      sampledEntries.push(correctedEntries[correctedEntries.length - 1]);
    }
  }
  const fullText = sampledEntries.map(e => `[${secToSrtTime(e.startSec)}] ${e.text}`).join("\n");

  // 組合類科資訊
  const subjectContext = subject
    ? `\n\n重要：這是一堂《${subject}》課程${examType ? `，針對《${examType}》準備` : ""}。請以${subject}專業角度分析，知識點標題使用專業術語，問答題答案可引用相關法條或學說。`
    : "";

  // ── 步驟 3：一次 AI 呼叫：同時產生知識點 + 每個知識點對應的 QA ──
  onProgress?.("analyzing");
  let knowledge: KnowledgePoint[] = [];
  try {
    const resp = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `你是一位專業課程設計助手。請根據以下課程字幕內容，深入分析並切割出 8-15 個知識點（依課程長度和內容豐富度決定數量）。

每個知識點需包含：
- title：標題（簡短、清楚，10字以內，能代表該段核心概念）
- startTime：此知識點開始的時間，必須直接從字幕中 [HH:MM:SS] 格式的時間戳取得，格式為 "MM:SS" 或 "H:MM:SS"（例如 "8:45" 或 "1:23:10"），不可自行推算
- summary：摘要（3-5句話，詳細說明此知識點的核心內容、重要概念、法條或案例）
- qa：針對此知識點出 2-3 道問答題，每題包含 question（問題）和 answer（詳細參考答案，3-5句話）

字幕格式為 [HH:MM:SS] 文字，startTime 必須是字幕中實際出現的時間戳，精確對應該知識點開始的位置。
全片總長 ${totalMin} 分鐘（${totalSec} 秒）。
注意：
1. 請確保知識點涵蓋課程所有重要段落，不要遺漏重要概念
2. 每個知識點的 QA 必須針對該知識點的內容出題，不可跨知識點
3. 答案要完整詳細，能讓學生真正理解${subjectContext}`,
        },
        { role: "user", content: fullText },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "knowledge_with_qa",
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
                  required: ["title", "startTime", "summary", "qa"],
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
    const content = resp.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content);
    knowledge = (parsed.points ?? []).map((p: any) => ({
      title: p.title ?? "",
      startTime: p.startTime ?? "0:00",
      summary: p.summary ?? "",
      qa: (p.qa ?? []).map((q: any) => ({
        question: q.question ?? "",
        answer: q.answer ?? "",
      })),
    }));
  } catch (err: any) {
    console.error(`[srtBatchAnalyzer] analysis failed for ${filename}:`, err.message);
  }

  return { startTime, filename, knowledge, correctedSrt };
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
    const enableCorrection = req.body?.enableCorrection === "1";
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
      knowledge: KnowledgePoint[];
      correctedSrt: string;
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

      // 步驟 1：修正字幕（或直接分析）
      sendEvent({ type: "progress", current: i + 1, total, filename: displayName, status: enableCorrection ? "correcting" : "analyzing" });

      try {
        const srtContent = file.buffer.toString("utf8");
        const result = await analyzeSrtContent(
          srtContent,
          displayName,
          subject,
          examType,
          enableCorrection,
          (step) => {
            if (step === "analyzing") {
              sendEvent({ type: "progress", current: i + 1, total, filename: displayName, status: "analyzing" });
            }
          }
        );
        results.push(result);
        sendEvent({ type: "progress", current: i + 1, total, filename: displayName, status: "done" });
      } catch (err: any) {
        console.error(`[srtBatchAnalyzer] failed for ${filename}:`, err.message);
        sendEvent({ type: "progress", current: i + 1, total, filename: displayName, status: "error", error: err.message });
        results.push({ startTime: "0:00", filename: displayName, knowledge: [], correctedSrt: "" });
      }
    }

    sendEvent({ type: "done", results });
  } catch (err: any) {
    console.error("[srtBatchAnalyzer] fatal error:", err.message);
    sendEvent({ type: "error", message: err.message });
  }

  res.end();
}
