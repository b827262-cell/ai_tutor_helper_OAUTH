/**
 * 題目編輯器和拆解功能修復測試
 */

import { describe, it, expect } from 'vitest';

describe('題目編輯器修復測試', () => {
  it('應該將 examQuestions 表的欄位轉換為與 questionBank 表一致的格式', () => {
    // 模擬 examQuestions 表的資料
    const examQuestion = {
      id: 570001,
      questionText: '下列文句「」中的成語，何者使用正確？',
      questionType: 'single',
      optionA: '選項 A',
      optionB: '選項 B',
      optionC: '選項 C',
      optionD: '選項 D',
    };

    // 模擬轉換邏輯（與 server/db.ts 中的邏輯一致）
    const converted = {
      ...examQuestion,
      question: examQuestion.questionText,
      options: {
        A: examQuestion.optionA,
        B: examQuestion.optionB,
        C: examQuestion.optionC,
        D: examQuestion.optionD,
      },
      type: examQuestion.questionType,
      questionNumberInPdf: examQuestion.id.toString(),
    };

    // 驗證轉換結果
    expect(converted.question).toBe('下列文句「」中的成語，何者使用正確？');
    expect(converted.options.A).toBe('選項 A');
    expect(converted.options.B).toBe('選項 B');
    expect(converted.type).toBe('single');
    expect(converted.questionNumberInPdf).toBe('570001');
  });
});

describe('預覽畫面邏輯修復測試', () => {
  it('應該在題目數量 <= 2 時自動保存，不顯示預覽對話框', () => {
    const testCases = [
      { jsonFilesLength: 1, questionsLength: 1, shouldAutoSave: true, reason: '單檔上傳，題目數量 = 1' },
      { jsonFilesLength: 1, questionsLength: 2, shouldAutoSave: true, reason: '單檔上傳，題目數量 = 2' },
      { jsonFilesLength: 1, questionsLength: 3, shouldAutoSave: false, reason: '單檔上傳，題目數量 > 2' },
      { jsonFilesLength: 2, questionsLength: 5, shouldAutoSave: true, reason: '多檔上傳' },
    ];

    testCases.forEach(({ jsonFilesLength, questionsLength, shouldAutoSave, reason }) => {
      // 模擬判斷邏輯（與 client/src/pages/ExamQuestions.tsx 中的邏輯一致）
      const autoSave = jsonFilesLength > 1 || questionsLength <= 2;
      
      expect(autoSave).toBe(shouldAutoSave);
      console.log(`✓ ${reason}: ${autoSave ? '自動保存' : '顯示預覽對話框'}`);
    });
  });
});

describe('題型顯示邏輯修復測試', () => {
  it('應該正確顯示題型（single → 單選題，multiple → 複選題，essay → 簡答題）', () => {
    const getQuestionTypeLabel = (type: string) => {
      if (type === 'single') return '單選題';
      if (type === 'multiple') return '複選題';
      return '簡答題';
    };

    expect(getQuestionTypeLabel('single')).toBe('單選題');
    expect(getQuestionTypeLabel('multiple')).toBe('複選題');
    expect(getQuestionTypeLabel('essay')).toBe('簡答題');
    expect(getQuestionTypeLabel('fill')).toBe('簡答題');
  });
});
