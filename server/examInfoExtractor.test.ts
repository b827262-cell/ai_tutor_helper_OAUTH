/**
 * 考試資訊提取功能測試
 */

import { describe, it, expect } from 'vitest';
import { extractExamInfo, composeTitle, composeCategory } from './examInfoExtractor';

describe('examInfoExtractor', () => {
  it('should extract exam info from PDF text', async () => {
    const sampleText = `
112年公務人員高等考試三級考試試題

類科：土木工程
科目：結構學

一、某鋼筋混凝土梁，跨度 10 公尺，承受均布載重...
    `;

    const result = await extractExamInfo(sampleText);

    console.log('Extraction result:', result);

    // 驗證結果
    expect(result).toBeDefined();
    expect(result.examName).toBeTruthy();
    expect(result.department).toBeTruthy();
    expect(result.subject).toBeTruthy();
    expect(result.confidence).toMatch(/high|medium|low/);
  }, 30000); // 30 秒超時（LLM 調用可能需要時間）

  it('should compose title correctly', () => {
    const examInfo = {
      examName: '112年公務人員高等考試三級考試',
      department: '土木工程',
      subject: '結構學',
      confidence: 'high' as const,
    };

    const title = composeTitle(examInfo);
    expect(title).toBe('112年公務人員高等考試三級考試 - 結構學');
  });

  it('should compose category correctly', () => {
    const examInfo = {
      examName: '112年公務人員高等考試三級考試',
      department: '土木工程',
      subject: '結構學',
      confidence: 'high' as const,
    };

    const category = composeCategory(examInfo);
    expect(category).toBe('土木工程');
  });

  it('should handle unknown values', () => {
    const examInfo = {
      examName: '未知',
      department: '未知',
      subject: '未知',
      confidence: 'low' as const,
    };

    const title = composeTitle(examInfo);
    const category = composeCategory(examInfo);

    expect(title).toBe('未命名考題');
    expect(category).toBe('未分類');
  });
});
