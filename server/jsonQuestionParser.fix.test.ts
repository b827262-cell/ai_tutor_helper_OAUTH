import { describe, it, expect } from 'vitest';
import { parseQuestionsFromJson } from './jsonQuestionParser';

describe('JSON 解析器修復測試（選項之間有空行）', () => {
  it('應該能夠正確提取選項（選項之間有空行）', () => {
    // 模擬用戶上傳的 JSON 檔案格式（選項之間有空行）
    const jsonContent = JSON.stringify({
      file_name: "114放射師-放射線器材學.pdf",
      total_pages: 1,
      pages: [
        {
          page_number: 1,
          text: `1.X光管中用於集中電子射束之聚焦杯(focusing cup)之電性為何？

A. 直流負電壓

B. 直流正電壓

C. 中性

D. 交流電

2.X光機使用之整流器設計中，下列何者具有最好的X光產生效率？

A. 三相六波整流

B. 半波整流

C. 全波整流

D. 高頻整流`,
          success: true
        }
      ]
    });
    
    // 解析 JSON
    const questions = parseQuestionsFromJson(jsonContent);
    
    // 驗證結果
    console.log(`✅ 成功提取 ${questions.length} 題`);
    expect(questions.length).toBe(2);
    
    // 驗證第一題
    const firstQuestion = questions[0];
    expect(firstQuestion.questionNumber).toBe('1');
    expect(firstQuestion.content).toContain('X光管中用於集中電子射束之聚焦杯');
    expect(firstQuestion.type).toBe('multiple_choice');
    expect(firstQuestion.optionA).toBe('直流負電壓');
    expect(firstQuestion.optionB).toBe('直流正電壓');
    expect(firstQuestion.optionC).toBe('中性');
    expect(firstQuestion.optionD).toBe('交流電');
    
    console.log(`✅ 第一題內容: ${firstQuestion.content}`);
    console.log(`✅ 第一題選項 A: ${firstQuestion.optionA}`);
    console.log(`✅ 第一題選項 B: ${firstQuestion.optionB}`);
    console.log(`✅ 第一題選項 C: ${firstQuestion.optionC}`);
    console.log(`✅ 第一題選項 D: ${firstQuestion.optionD}`);
    
    // 驗證第二題
    const secondQuestion = questions[1];
    expect(secondQuestion.questionNumber).toBe('2');
    expect(secondQuestion.content).toContain('X光機使用之整流器設計中');
    expect(secondQuestion.type).toBe('multiple_choice');
    expect(secondQuestion.optionA).toBe('三相六波整流');
    expect(secondQuestion.optionB).toBe('半波整流');
    expect(secondQuestion.optionC).toBe('全波整流');
    expect(secondQuestion.optionD).toBe('高頻整流');
    
    console.log(`✅ 第二題內容: ${secondQuestion.content}`);
    console.log(`✅ 第二題選項 A: ${secondQuestion.optionA}`);
  });
});
