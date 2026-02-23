import { describe, it, expect } from 'vitest';
import { cleanMarkdown } from '../client/src/lib/markdownCleaner';

describe('cleanMarkdown', () => {
  it('should remove standalone heading symbols without content', () => {
    const input = '##### ***\n\nSome content\n\n###\n\nMore content';
    const result = cleanMarkdown(input);
    // 驗證不包含錯誤符號
    expect(result).not.toContain('##### ***');
    expect(result).not.toContain('###\n\nMore');
    // 驗證包含正確內容
    expect(result).toContain('Some content');
    expect(result).toContain('More content');
  });

  it('should remove malformed separator lines', () => {
    const input = '--- ###\n\nSome content\n\n***\n\nMore content';
    const result = cleanMarkdown(input);
    // 驗證不包含錯誤符號
    expect(result).not.toContain('--- ###');
    expect(result).not.toContain('***\n');
    // 驗證包含正確內容
    expect(result).toContain('Some content');
    expect(result).toContain('More content');
  });

  it('should remove heading symbols followed by asterisks', () => {
    const input = '##### ***\n\nSome content';
    const expected = 'Some content';
    expect(cleanMarkdown(input)).toBe(expected);
  });

  it('should preserve valid markdown headings', () => {
    const input = '### Valid Heading\n\nSome content';
    const expected = '### Valid Heading\n\nSome content';
    expect(cleanMarkdown(input)).toBe(expected);
  });

  it('should preserve valid markdown lists', () => {
    const input = '* Item 1\n* Item 2\n* Item 3';
    const expected = '* Item 1\n* Item 2\n* Item 3';
    expect(cleanMarkdown(input)).toBe(expected);
  });

  it('should preserve valid markdown separators', () => {
    const input = 'Content above\n\n---\n\nContent below';
    const expected = 'Content above\n\n---\n\nContent below';
    expect(cleanMarkdown(input)).toBe(expected);
  });

  it('should reduce multiple consecutive blank lines', () => {
    const input = 'Line 1\n\n\n\n\nLine 2';
    const expected = 'Line 1\n\n\nLine 2';
    expect(cleanMarkdown(input)).toBe(expected);
  });

  it('should handle complex mixed content', () => {
    const input = `##### ***

正確答案：D

--- ###

修改建議：

* 建議 A：正確
* 建議 B：錯誤

####

結論：選項 D 最佳`;

    const result = cleanMarkdown(input);
    
    // 驗證不包含錯誤符號
    expect(result).not.toContain('##### ***');
    expect(result).not.toContain('--- ###');
    expect(result).not.toContain('####\n');
    
    // 驗證包含正確內容
    expect(result).toContain('正確答案：D');
    expect(result).toContain('修改建議：');
    expect(result).toContain('* 建議 A：正確');
    expect(result).toContain('結論：選項 D 最佳');
  });

  it('should handle empty string', () => {
    expect(cleanMarkdown('')).toBe('');
  });

  it('should handle null/undefined gracefully', () => {
    expect(cleanMarkdown(null as any)).toBe(null);
    expect(cleanMarkdown(undefined as any)).toBe(undefined);
  });

  it('should trim leading and trailing whitespace', () => {
    const input = '\n\n  Some content  \n\n';
    const expected = 'Some content';
    expect(cleanMarkdown(input)).toBe(expected);
  });

  it('should remove trailing heading symbols', () => {
    const input = '#### 是最聪明的服務。 ####';
    const expected = '#### 是最聪明的服務。';
    expect(cleanMarkdown(input)).toBe(expected);
  });

  it('should handle user provided example', () => {
    const input = `--- ### 詳細分析與延伸知識

這道題目問的是電腦系統中負責「通用運算」的主要元件。

#### 正確答案：A. CPU

* 全稱： Central Processing Unit (中央處理器)

#### 是最聪明的服務。 ####`;

    const result = cleanMarkdown(input);
    
    // 驗證不包含錯誤符號
    expect(result).not.toContain('--- ###');
    expect(result).not.toContain('#### ####');
    expect(result).not.toMatch(/####\s*$/);
    
    // 驗證包含正確內容
    expect(result).toContain('這道題目問的是電腦系統中負責「通用運算」的主要元件。');
    expect(result).toContain('#### 正確答案：A. CPU');
    expect(result).toContain('* 全稱： Central Processing Unit');
    expect(result).toContain('#### 是最聪明的服務。');
  });
});
