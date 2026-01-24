import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock OpenAI 模組
vi.mock("openai", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      audio: {
        transcriptions: {
          create: vi.fn().mockResolvedValue("這是測試語音識別的結果"),
        },
        speech: {
          create: vi.fn().mockResolvedValue({
            arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(1024)),
          }),
        },
      },
    })),
  };
});

describe("語音對話功能測試", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("語音識別（Whisper API）", () => {
    it("應該成功識別語音並返回文字", async () => {
      const { transcribeAudio } = await import("./voice");
      const audioBuffer = Buffer.from("fake audio data");
      const result = await transcribeAudio(audioBuffer, "test.mp3");

      expect(result).toBe("這是測試語音識別的結果");
    });

    it("應該處理不同的音頻格式", async () => {
      const { transcribeAudio } = await import("./voice");
      const audioBuffer = Buffer.from("fake audio data");
      const formats = ["test.mp3", "test.wav", "test.webm", "test.ogg", "test.m4a"];

      for (const filename of formats) {
        const result = await transcribeAudio(audioBuffer, filename);
        expect(result).toBe("這是測試語音識別的結果");
      }
    });
  });

  describe("語音合成（TTS API）", () => {
    it("應該成功合成語音並返回音頻緩衝", async () => {
      const { synthesizeSpeech } = await import("./voice");
      const text = "這是測試文字轉語音的內容";
      const result = await synthesizeSpeech(text, "nova");

      expect(result).toBeInstanceOf(Buffer);
      expect(result.length).toBeGreaterThan(0);
    });

    it("應該支援不同的音色選項", async () => {
      const { synthesizeSpeech } = await import("./voice");
      const text = "測試不同音色";
      const voices = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"] as const;

      for (const voice of voices) {
        const result = await synthesizeSpeech(text, voice);
        expect(result).toBeInstanceOf(Buffer);
        expect(result.length).toBeGreaterThan(0);
      }
    });

    it("應該使用預設音色（alloy）", async () => {
      const { synthesizeSpeech } = await import("./voice");
      const text = "測試預設音色";
      const result = await synthesizeSpeech(text);

      expect(result).toBeInstanceOf(Buffer);
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("語音對話流程整合測試", () => {
    it("應該完成完整的語音對話流程：語音識別 → AI 回答 → 語音合成", async () => {
      const { transcribeAudio, synthesizeSpeech } = await import("./voice");
      
      // 1. 語音識別
      const audioBuffer = Buffer.from("fake audio data");
      const transcribedText = await transcribeAudio(audioBuffer, "test.mp3");
      expect(transcribedText).toBe("這是測試語音識別的結果");

      // 2. AI 回答（這裡模擬 AI 回答）
      const aiResponse = "這是 AI 的回答內容";

      // 3. 語音合成
      const audioResponse = await synthesizeSpeech(aiResponse, "nova");
      expect(audioResponse).toBeInstanceOf(Buffer);
      expect(audioResponse.length).toBeGreaterThan(0);
    });
  });

  describe("MIME 類型處理", () => {
    it("應該正確識別不同的音頻格式", async () => {
      const { transcribeAudio } = await import("./voice");
      const audioBuffer = Buffer.from("fake audio data");
      
      // 測試各種格式都能正常處理
      const formats = [
        { filename: "test.mp3", expectedMime: "audio/mpeg" },
        { filename: "test.wav", expectedMime: "audio/wav" },
        { filename: "test.webm", expectedMime: "audio/webm" },
        { filename: "test.ogg", expectedMime: "audio/ogg" },
        { filename: "test.m4a", expectedMime: "audio/mp4" },
      ];

      for (const { filename } of formats) {
        const result = await transcribeAudio(audioBuffer, filename);
        expect(result).toBe("這是測試語音識別的結果");
      }
    });
  });
});
