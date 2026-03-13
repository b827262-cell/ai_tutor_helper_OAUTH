/**
 * Tests for LLM retry mechanism (invokeLLMWithRetry)
 */
import { describe, it, expect, vi } from 'vitest';

// Simulate the retry logic from aiQuestionBankRouter
async function invokeLLMWithRetry(
  invokeFn: () => Promise<any>,
  maxRetries = 3,
  baseDelayMs = 10 // Use small delay for tests
): Promise<any> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await invokeFn();
    } catch (err: any) {
      lastError = err;
      const isRetryable = err?.message?.includes('500') || err?.message?.includes('upstream') ||
        err?.message?.includes('503') || err?.message?.includes('timeout') ||
        err?.message?.includes('rate limit') || err?.message?.includes('429');
      if (!isRetryable || attempt >= maxRetries) throw err;
      const delay = baseDelayMs * Math.pow(2, attempt);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastError;
}

describe('LLM retry mechanism', () => {
  it('should succeed on first attempt', async () => {
    const mockFn = vi.fn().mockResolvedValue({ choices: [{ message: { content: 'success' } }] });
    const result = await invokeLLMWithRetry(mockFn);
    expect(result.choices[0].message.content).toBe('success');
    expect(mockFn).toHaveBeenCalledTimes(1);
  });

  it('should retry on 500 error and succeed', async () => {
    const mockFn = vi.fn()
      .mockRejectedValueOnce(new Error('LLM invoke failed: 500 Internal Server Error – received bad response from upstream'))
      .mockResolvedValue({ choices: [{ message: { content: 'success after retry' } }] });
    const result = await invokeLLMWithRetry(mockFn);
    expect(result.choices[0].message.content).toBe('success after retry');
    expect(mockFn).toHaveBeenCalledTimes(2);
  });

  it('should retry on upstream error', async () => {
    const mockFn = vi.fn()
      .mockRejectedValueOnce(new Error('received bad response from upstream'))
      .mockRejectedValueOnce(new Error('received bad response from upstream'))
      .mockResolvedValue({ choices: [{ message: { content: 'success on 3rd attempt' } }] });
    const result = await invokeLLMWithRetry(mockFn);
    expect(result.choices[0].message.content).toBe('success on 3rd attempt');
    expect(mockFn).toHaveBeenCalledTimes(3);
  });

  it('should retry on 503 error', async () => {
    const mockFn = vi.fn()
      .mockRejectedValueOnce(new Error('503 Service Unavailable'))
      .mockResolvedValue({ choices: [{ message: { content: 'ok' } }] });
    const result = await invokeLLMWithRetry(mockFn);
    expect(mockFn).toHaveBeenCalledTimes(2);
  });

  it('should retry on 429 rate limit error', async () => {
    const mockFn = vi.fn()
      .mockRejectedValueOnce(new Error('429 rate limit exceeded'))
      .mockResolvedValue({ choices: [{ message: { content: 'ok' } }] });
    const result = await invokeLLMWithRetry(mockFn);
    expect(mockFn).toHaveBeenCalledTimes(2);
  });

  it('should NOT retry on non-retryable errors', async () => {
    const mockFn = vi.fn()
      .mockRejectedValue(new Error('Invalid API key'));
    await expect(invokeLLMWithRetry(mockFn)).rejects.toThrow('Invalid API key');
    expect(mockFn).toHaveBeenCalledTimes(1);
  });

  it('should throw after maxRetries exhausted', async () => {
    const mockFn = vi.fn()
      .mockRejectedValue(new Error('500 Internal Server Error – upstream'));
    await expect(invokeLLMWithRetry(mockFn, 3, 1)).rejects.toThrow('500');
    expect(mockFn).toHaveBeenCalledTimes(4); // initial + 3 retries
  });

  it('should identify retryable error patterns correctly', () => {
    const retryableMessages = [
      'LLM invoke failed: 500 Internal Server Error – {"code":13,"message":"received bad response from upstream"}',
      '503 Service Unavailable',
      'request timeout',
      '429 rate limit exceeded',
    ];
    const nonRetryableMessages = [
      'Invalid API key',
      '401 Unauthorized',
      'Invalid input format',
    ];

    const isRetryable = (msg: string) =>
      msg.includes('500') || msg.includes('upstream') ||
      msg.includes('503') || msg.includes('timeout') ||
      msg.includes('rate limit') || msg.includes('429');

    retryableMessages.forEach(msg => {
      expect(isRetryable(msg)).toBe(true);
    });
    nonRetryableMessages.forEach(msg => {
      expect(isRetryable(msg)).toBe(false);
    });
  });
});
