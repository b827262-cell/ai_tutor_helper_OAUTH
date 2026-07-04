/**
 * 語音服務模組
 * 使用 OpenAI Whisper API 進行語音識別
 * 使用 OpenAI TTS API 進行語音合成
 */

import OpenAI from "openai";
import { Readable } from "stream";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * 語音識別（語音轉文字）
 * @param audioBuffer 音頻文件的 Buffer
 * @param filename 音頻文件名（需要包含副檔名，例如 "audio.webm"）
 * @returns 識別結果文字
 */
export async function transcribeAudio(
  audioBuffer: Buffer,
  filename: string
): Promise<string> {
  try {
    // 將 Buffer 轉換為 Uint8Array，再轉換為 File 對象
    const uint8Array = new Uint8Array(audioBuffer);
    const audioFile = new File([uint8Array], filename, {
      type: getMimeType(filename),
    });

    // 調用 Whisper API
    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: "whisper-1",
      language: "zh", // 指定中文，提高識別準確率
      response_format: "text",
    });

    return transcription as unknown as string;
  } catch (error) {
    console.error("[transcribeAudio] Error:", error);
    throw new Error(`語音識別失敗: ${error instanceof Error ? error.message : "未知錯誤"}`);
  }
}

/**
 * 語音合成（文字轉語音）
 * @param text 要合成的文字
 * @param voice 音色（alloy, echo, fable, onyx, nova, shimmer）
 * @returns 音頻 Buffer
 */
export async function synthesizeSpeech(
  text: string,
  voice: "alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer" = "alloy"
): Promise<Buffer> {
  try {
    // 調用 TTS API
    const response = await openai.audio.speech.create({
      model: "tts-1", // 使用標準模型（tts-1-hd 為高清模型，價格更高）
      voice: voice,
      input: text,
      response_format: "mp3",
    });

    // 將 Response 轉換為 Buffer
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error("[synthesizeSpeech] Error:", error);
    throw new Error(`語音合成失敗: ${error instanceof Error ? error.message : "未知錯誤"}`);
  }
}

/**
 * 根據文件名獲取 MIME 類型
 */
function getMimeType(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    mp3: "audio/mpeg",
    wav: "audio/wav",
    webm: "audio/webm",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
  };
  return mimeTypes[ext || ""] || "audio/mpeg";
}
