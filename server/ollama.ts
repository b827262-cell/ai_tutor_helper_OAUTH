import axios from 'axios';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const DEFAULT_MODEL = 'qwen2.5:14b';

export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: string[]; // base64 encoded images
}

export interface OllamaGenerateRequest {
  model: string;
  messages: OllamaMessage[];
  stream?: boolean;
  options?: {
    temperature?: number;
    top_p?: number;
    top_k?: number;
    num_predict?: number;
  };
}

export interface OllamaGenerateResponse {
  model: string;
  created_at: string;
  message: {
    role: string;
    content: string;
  };
  done: boolean;
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  eval_count?: number;
  eval_duration?: number;
}

/**
 * Chat with Ollama (supports streaming)
 */
export async function* chatWithOllama(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  stream: boolean = false
): AsyncGenerator<OllamaGenerateResponse> {
  const ollamaMessages: OllamaMessage[] = [
    {
      role: "system",
      content: "你是 iBrain 智匯，一位專業的學習助手，擅長數學、物理、化學、統計、經濟、會計等多個科目。請用清晰、詳細的方式解答學生的問題，並提供解題步驟。",
    },
    ...messages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
  ];

  try {
    const response = await axios.post(
      `${OLLAMA_BASE_URL}/api/chat`,
      {
        model: DEFAULT_MODEL,
        messages: ollamaMessages,
        stream,
        options: {
          temperature: 0.7,
          top_p: 0.9,
          num_predict: 4096,
        },
      },
      {
        responseType: stream ? "stream" : "json",
        timeout: 300000,
      }
    );

    if (stream && response.data) {
      // 處理串流響應
      for await (const chunk of response.data) {
        const lines = chunk.toString().split("\n").filter((line: string) => line.trim());
        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            yield data;
          } catch (e) {
            // 忽略無法解析的行
          }
        }
      }
    } else {
      // 非串流響應
      yield response.data;
    }
  } catch (error) {
    console.error("[Ollama] Chat error:", error);
    throw new Error("Failed to chat with Ollama");
  }
}

/**
 * Generate a response from Ollama
 */
export async function generateResponse(
  messages: OllamaMessage[],
  model: string = DEFAULT_MODEL,
  options?: OllamaGenerateRequest['options']
): Promise<OllamaGenerateResponse> {
  try {
    const response = await axios.post<OllamaGenerateResponse>(
      `${OLLAMA_BASE_URL}/api/chat`,
      {
        model,
        messages,
        stream: false,
        options: options || {
          temperature: 0.7,
          top_p: 0.9,
          num_predict: 4096,
        },
      },
      {
        timeout: 300000, // 5 minutes timeout for complex problems
      }
    );

    return response.data;
  } catch (error) {
    console.error('[Ollama] Generate response error:', error);
    throw new Error('Failed to generate response from Ollama');
  }
}

/**
 * Extract text from image using Manus AI Vision (GPT-4o)
 */
export async function extractTextFromImage(base64Image: string): Promise<string> {
  // 使用 Manus AI (GPT-4o) 的 Vision 功能
  const { invokeLLM } = await import('./_core/llm');
  
  const response = await invokeLLM({
    messages: [
      {
        role: 'system',
        content: '你是一個專業的OCR助手。請仔細識別圖片中的所有文字內容，包括數學公式、化學符號、統計符號等特殊符號。保持原有的格式和結構。直接輸出識別的文字，不需要額外的說明。',
      },
      {
        role: 'user',
        content: [
          {
            type: 'text' as const,
            text: '請識別這張圖片中的所有文字和符號內容：',
          },
          {
            type: 'image_url' as const,
            image_url: {
              url: `data:image/jpeg;base64,${base64Image}`,
            },
          },
        ] as const,
      },
    ],
  });

  const content = response.choices[0].message.content;
  return typeof content === 'string' ? content : '';
}

/**
 * Split multi-question document into individual questions
 */
export async function splitMultiQuestions(content: string): Promise<Array<{ id: string; content: string }>> {
  const messages: OllamaMessage[] = [
    {
      role: 'system',
      content: `你是一個專業的題目分析助手。請分析以下內容，識別其中包含的所有題目。
      
如果內容包含多個題目，請將它們拆解成獨立的題目，並以JSON格式返回：
{
  "questions": [
    { "id": "1", "content": "第一題的完整內容..." },
    { "id": "2", "content": "第二題的完整內容..." }
  ]
}

如果只有一個題目，也請以相同格式返回。
每個題目的content應該包含題目的完整描述，包括題號、題幹、選項（如果有）等所有相關信息。`,
    },
    {
      role: 'user',
      content: `請分析以下內容並拆解題目：\n\n${content}`,
    },
  ];

  const response = await generateResponse(messages, DEFAULT_MODEL, {
    temperature: 0.3,
    top_p: 0.9,
  });

  try {
    const jsonMatch = response.message.content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      // If no JSON found, treat as single question
      return [{ id: '1', content }];
    }

    const parsed = JSON.parse(jsonMatch[0]);
    return parsed.questions || [{ id: '1', content }];
  } catch (error) {
    console.error('[Ollama] Failed to parse multi-question response:', error);
    return [{ id: '1', content }];
  }
}

/**
 * Solve a question with detailed steps
 */
export async function solveQuestion(
  questionContent: string,
  subject?: string
): Promise<{
  content: string;
  steps: Array<{ step: number; title: string; content: string; formula?: string }>;
}> {
  const subjectHint = subject ? `這是一道${subject}題目。` : '';
  
  const messages: OllamaMessage[] = [
    {
      role: 'system',
      content: `你是一個專業的解題助手。${subjectHint}請提供詳細的解題步驟，並以JSON格式返回：
{
  "content": "完整的解答說明",
  "steps": [
    {
      "step": 1,
      "title": "步驟標題",
      "content": "步驟說明",
      "formula": "相關公式（可選）"
    }
  ]
}`,
    },
    {
      role: 'user',
      content: `請解答以下題目：\n\n${questionContent}`,
    },
  ];

  const response = await generateResponse(messages, DEFAULT_MODEL, {
    temperature: 0.5,
    top_p: 0.9,
  });

  try {
    const jsonMatch = response.message.content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return {
        content: response.message.content,
        steps: [],
      };
    }

    const parsed = JSON.parse(jsonMatch[0]);
    return {
      content: parsed.content || response.message.content,
      steps: parsed.steps || [],
    };
  } catch (error) {
    console.error('[Ollama] Failed to parse solution response:', error);
    return {
      content: response.message.content,
      steps: [],
    };
  }
}

/**
 * Check Ollama health status
 */
export async function checkOllamaHealth(): Promise<{ healthy: boolean; model?: string; error?: string }> {
  try {
    const response = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, {
      timeout: 5000,
    });

    const models = response.data.models || [];
    const hasQwen = models.some((m: any) => m.name.includes('qwen2.5:14b'));

    return {
      healthy: true,
      model: hasQwen ? 'qwen2.5:14b' : models[0]?.name,
    };
  } catch (error: any) {
    console.error('[Ollama] Health check failed:', error.message);
    return {
      healthy: false,
      error: error.message,
    };
  }
}
