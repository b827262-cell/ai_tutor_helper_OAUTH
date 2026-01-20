import axios from 'axios';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://host.docker.internal:11434';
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
 * Extract text from image using Ollama vision capability
 */
export async function extractTextFromImage(base64Image: string): Promise<string> {
  const messages: OllamaMessage[] = [
    {
      role: 'system',
      content: '你是一個專業的OCR助手。請仔細識別圖片中的所有文字內容，包括數學公式、化學符號、統計符號等特殊符號。保持原有的格式和結構。',
    },
    {
      role: 'user',
      content: '請識別這張圖片中的所有文字和符號內容：',
      images: [base64Image],
    },
  ];

  const response = await generateResponse(messages);
  return response.message.content;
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
      content: `你是一位專業的課輔老師，擅長解答各科目的題目，包括數學、物理、化學、統計、經濟、會計等。
      
請提供詳細的解題步驟，包括：
1. 題目分析：理解題意和已知條件
2. 解題思路：說明解題方法和策略
3. 詳細步驟：逐步展示計算或推理過程
4. 最終答案：給出明確的答案

請以JSON格式返回：
{
  "summary": "簡短的解答摘要",
  "steps": [
    {
      "step": 1,
      "title": "步驟標題",
      "content": "步驟詳細說明",
      "formula": "相關公式（如果有）"
    }
  ]
}

對於數學公式，請使用LaTeX格式（用$包圍）。
對於化學方程式，請使用正確的化學符號。`,
    },
    {
      role: 'user',
      content: `${subjectHint}\n\n題目：\n${questionContent}\n\n請提供詳細的解答步驟。`,
    },
  ];

  const response = await generateResponse(messages, DEFAULT_MODEL, {
    temperature: 0.5,
    top_p: 0.9,
  });

  try {
    const jsonMatch = response.message.content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      // Fallback: return raw content
      return {
        content: response.message.content,
        steps: [
          {
            step: 1,
            title: '解答',
            content: response.message.content,
          },
        ],
      };
    }

    const parsed = JSON.parse(jsonMatch[0]);
    return {
      content: parsed.summary || response.message.content,
      steps: parsed.steps || [
        {
          step: 1,
          title: '解答',
          content: response.message.content,
        },
      ],
    };
  } catch (error) {
    console.error('[Ollama] Failed to parse solution response:', error);
    return {
      content: response.message.content,
      steps: [
        {
          step: 1,
          title: '解答',
          content: response.message.content,
        },
      ],
    };
  }
}

/**
 * Check if Ollama service is available
 */
export async function checkOllamaHealth(): Promise<boolean> {
  try {
    const response = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, {
      timeout: 5000,
    });
    return response.status === 200;
  } catch (error) {
    console.error('[Ollama] Health check failed:', error);
    return false;
  }
}
