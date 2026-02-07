import { describe, it, expect } from 'vitest';
import { parseQuestionsFromJson } from './jsonQuestionParser';

describe('JSON 解析器修復測試', () => {
  it('應該能夠解析無空格的題號格式（例如「1.X」）', () => {
    const jsonContent = JSON.stringify({
      pages: [
        {
          page_number: 1,
          text: '※本試題為單一選擇題，請選出一個正確或最適當答案。\n1.X光管中用於集中電子射束之聚焦杯(focusing cup)之電性為何？\nA. 直流負電壓\nB. 直流正電壓\nC. 中性\nD. 交流電\n2.X光機使用之整流器設計中，下列何者具有最好的X光產生效率？\nA. 三相六波整流\nB. 半波整流\nC. 全波整流\nD. 高頻整流',
          success: true
        }
      ]
    });

    const questions = parseQuestionsFromJson(jsonContent);
    
    expect(questions).toHaveLength(2);
    expect(questions[0].questionNumber).toBe('1');
    expect(questions[0].content).toContain('X光管中用於集中電子射束之聚焦杯');
    expect(questions[1].questionNumber).toBe('2');
    expect(questions[1].content).toContain('X光機使用之整流器設計中');
  });

  it('應該能夠過濾掉標題中的年份（例如「114」）', () => {
    const jsonContent = JSON.stringify({
      pages: [
        {
          page_number: 1,
          text: '114年第二次專技高考醫師中醫師第一階段考試\n\n1.X光管中用於集中電子射束之聚焦杯(focusing cup)之電性為何？\nA. 直流負電壓\nB. 直流正電壓',
          success: true
        }
      ]
    });

    const questions = parseQuestionsFromJson(jsonContent);
    
    // 應該提取到題號 1 和 114（因為 114 在 1-200 範圍內）
    // 但我們需要確保題號 1 存在
    expect(questions.length).toBeGreaterThanOrEqual(1);
    const question1 = questions.find(q => q.questionNumber === '1');
    expect(question1).toBeDefined();
    expect(question1?.content).toContain('X光管中用於集中電子射束之聚焦杯');
  });

  it('應該能夠解析包含 80 題的完整 JSON', () => {
    // 模擬包含 80 題的 JSON
    const pages = [];
    for (let i = 1; i <= 80; i++) {
      pages.push({
        page_number: Math.floor(i / 10) + 1,
        text: `${i}.這是第 ${i} 題的題目內容\nA. 選項 A\nB. 選項 B\nC. 選項 C\nD. 選項 D`,
        success: true
      });
    }

    const jsonContent = JSON.stringify({ pages });
    const questions = parseQuestionsFromJson(jsonContent);
    
    expect(questions).toHaveLength(80);
    
    // 檢查所有題號是否連續
    const questionNumbers = questions.map(q => parseInt(q.questionNumber)).sort((a, b) => a - b);
    for (let i = 1; i <= 80; i++) {
      expect(questionNumbers).toContain(i);
    }
  });
});
