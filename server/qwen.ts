/**
 * Qwen API Integration Module
 * 阿里雲千問 API 整合模組
 */

interface QwenMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface QwenChatOptions {
  apiKey: string;
  model?: string;
  messages: QwenMessage[];
  stream?: boolean;
  temperature?: number;
  maxTokens?: number;
}

interface QwenStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string;
    };
    finish_reason?: string;
  }>;
}

/**
 * 調用千問 API 進行對話（串流模式）
 */
export async function* chatWithQwenStream(options: QwenChatOptions): AsyncGenerator<string> {
  const {
    apiKey,
    model = 'qwen-turbo',
    messages,
    temperature = 0.7,
    maxTokens = 2000,
  } = options;

  const apiUrl = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation';

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'X-DashScope-SSE': 'enable', // 啟用 SSE 串流
      },
      body: JSON.stringify({
        model,
        input: {
          messages: messages.map(msg => ({
            role: msg.role,
            content: msg.content,
          })),
        },
        parameters: {
          temperature,
          max_tokens: maxTokens,
          result_format: 'message',
          incremental_output: true, // 啟用增量輸出
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Qwen API error:', errorText);
      throw new Error(`Qwen API error: ${response.status} ${response.statusText}`);
    }

    if (!response.body) {
      throw new Error('Response body is null');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data:')) {
          const jsonStr = line.slice(5).trim();
          
          if (jsonStr === '[DONE]') {
            continue;
          }

          try {
            const data = JSON.parse(jsonStr);
            
            // 檢查錯誤
            if (data.code) {
              console.error('Qwen API error in stream:', data);
              throw new Error(`Qwen API error: ${data.message || 'Unknown error'}`);
            }

            // 提取內容
            const content = data.output?.choices?.[0]?.message?.content || 
                          data.output?.text || '';
            
            if (content) {
              yield content;
            }

            // 檢查是否完成
            if (data.output?.finish_reason === 'stop') {
              break;
            }
          } catch (parseError) {
            console.error('Failed to parse Qwen response:', jsonStr, parseError);
          }
        }
      }
    }
  } catch (error) {
    console.error('Error in chatWithQwenStream:', error);
    throw error;
  }
}

/**
 * 調用千問 API 進行對話（非串流模式）
 */
export async function chatWithQwen(options: QwenChatOptions): Promise<string> {
  const {
    apiKey,
    model = 'qwen-turbo',
    messages,
    temperature = 0.7,
    maxTokens = 2000,
  } = options;

  const apiUrl = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation';

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: {
          messages: messages.map(msg => ({
            role: msg.role,
            content: msg.content,
          })),
        },
        parameters: {
          temperature,
          max_tokens: maxTokens,
          result_format: 'message',
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Qwen API error:', errorText);
      throw new Error(`Qwen API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    // 檢查錯誤
    if (data.code) {
      console.error('Qwen API error:', data);
      throw new Error(`Qwen API error: ${data.message || 'Unknown error'}`);
    }

    // 提取回應內容
    const content = data.output?.choices?.[0]?.message?.content || 
                   data.output?.text || '';

    if (!content) {
      throw new Error('No content in Qwen API response');
    }

    return content;
  } catch (error) {
    console.error('Error in chatWithQwen:', error);
    throw error;
  }
}

/**
 * 測試千問 API 連接
 */
export async function testQwenConnection(apiKey: string): Promise<boolean> {
  try {
    const response = await chatWithQwen({
      apiKey,
      model: 'qwen-turbo',
      messages: [
        { role: 'user', content: 'Hello' },
      ],
      maxTokens: 10,
    });

    return response.length > 0;
  } catch (error) {
    console.error('Qwen connection test failed:', error);
    return false;
  }
}
