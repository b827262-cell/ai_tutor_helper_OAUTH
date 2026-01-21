import { describe, it, expect } from 'vitest';
import { chatWithQwen, testQwenConnection } from './qwen';

describe('Qwen API Integration', () => {
  it('should successfully connect to Qwen API with valid key', async () => {
    const apiKey = process.env.QWEN_API_KEY;
    
    if (!apiKey) {
      throw new Error('QWEN_API_KEY environment variable is not set');
    }

    // 測試連接
    const isConnected = await testQwenConnection(apiKey);
    expect(isConnected).toBe(true);
  }, 30000); // 30秒超時

  it('should generate a response from Qwen API', async () => {
    const apiKey = process.env.QWEN_API_KEY;
    
    if (!apiKey) {
      throw new Error('QWEN_API_KEY environment variable is not set');
    }

    const response = await chatWithQwen({
      apiKey,
      model: 'qwen-turbo',
      messages: [
        { role: 'user', content: '1+1等於多少？' },
      ],
      maxTokens: 50,
    });

    expect(response).toBeTruthy();
    expect(response.length).toBeGreaterThan(0);
    expect(response).toContain('2');
  }, 30000);
});
