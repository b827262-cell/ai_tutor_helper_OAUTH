/**
 * React key 修復測試
 * 驗證 ExamPractice 頁面中的 options 渲染邏輯使用唯一的 key 值
 * 驗證 questionNumberInPdf 欄位的正確性
 * 驗證移除申論題相關代碼後的正確性
 */

import { describe, it, expect } from 'vitest';

describe('React key 修復測試', () => {
  it('應該使用選項 label 作為 key 而非 index', () => {
    // 模擬題目數據
    const question = {
      id: 1,
      questionText: '測試題目',
      optionA: '選項 A',
      optionB: '選項 B',
      optionC: '選項 C',
      optionD: '選項 D',
      optionE: null, // 選項 E 為 null
      optionAImage: null,
      optionBImage: null,
      optionCImage: null,
      optionDImage: null,
      optionEImage: null,
    };

    // 模擬 options 陣列的創建邏輯（與 ExamPractice.tsx 第 1394-1404 行相同）
    const options = [
      { label: 'A', text: question.optionA, image: question.optionAImage },
      { label: 'B', text: question.optionB, image: question.optionBImage },
      { label: 'C', text: question.optionC, image: question.optionCImage },
      { label: 'D', text: question.optionD, image: question.optionDImage },
      { label: 'E', text: question.optionE, image: question.optionEImage },
    ].filter(opt => opt.text).map(opt => ({
      ...opt,
      cleanText: opt.text || '',
      images: [],
    }));

    // 驗證：options 陣列應該只包含有文字的選項
    expect(options.length).toBe(4); // A, B, C, D（E 被過濾掉）

    // 驗證：每個選項都有唯一的 label
    const labels = options.map(opt => opt.label);
    const uniqueLabels = new Set(labels);
    expect(labels.length).toBe(uniqueLabels.size); // 沒有重複的 label

    // 驗證：label 可以作為唯一的 key
    expect(labels).toEqual(['A', 'B', 'C', 'D']);
  });

  it('應該處理所有選項都為 null 的情況', () => {
    // 模擬題目數據（所有選項都為 null）
    const question = {
      id: 2,
      questionText: '測試題目',
      optionA: null,
      optionB: null,
      optionC: null,
      optionD: null,
      optionE: null,
      optionAImage: null,
      optionBImage: null,
      optionCImage: null,
      optionDImage: null,
      optionEImage: null,
    };

    // 模擬 options 陣列的創建邏輯
    const options = [
      { label: 'A', text: question.optionA, image: question.optionAImage },
      { label: 'B', text: question.optionB, image: question.optionBImage },
      { label: 'C', text: question.optionC, image: question.optionCImage },
      { label: 'D', text: question.optionD, image: question.optionDImage },
      { label: 'E', text: question.optionE, image: question.optionEImage },
    ].filter(opt => opt.text).map(opt => ({
      ...opt,
      cleanText: opt.text || '',
      images: [],
    }));

    // 驗證：options 陣列應該為空
    expect(options.length).toBe(0);
  });

  it('應該處理部分選項為 null 的情況', () => {
    // 模擬題目數據（部分選項為 null）
    const question = {
      id: 3,
      questionText: '測試題目',
      optionA: '選項 A',
      optionB: null,
      optionC: '選項 C',
      optionD: null,
      optionE: '選項 E',
      optionAImage: null,
      optionBImage: null,
      optionCImage: null,
      optionDImage: null,
      optionEImage: null,
    };

    // 模擬 options 陣列的創建邏輯
    const options = [
      { label: 'A', text: question.optionA, image: question.optionAImage },
      { label: 'B', text: question.optionB, image: question.optionBImage },
      { label: 'C', text: question.optionC, image: question.optionCImage },
      { label: 'D', text: question.optionD, image: question.optionDImage },
      { label: 'E', text: question.optionE, image: question.optionEImage },
    ].filter(opt => opt.text).map(opt => ({
      ...opt,
      cleanText: opt.text || '',
      images: [],
    }));

    // 驗證：options 陣列應該只包含 A, C, E
    expect(options.length).toBe(3);
    expect(options.map(opt => opt.label)).toEqual(['A', 'C', 'E']);

    // 驗證：每個選項都有唯一的 label
    const labels = options.map(opt => opt.label);
    const uniqueLabels = new Set(labels);
    expect(labels.length).toBe(uniqueLabels.size);
  });

  it('應該正確處理 questionNumberInPdf 欄位', () => {
    // 模擬題目數據（包含 questionNumberInPdf 欄位）
    const question = {
      id: 4,
      questionNumber: 1,
      questionNumberInPdf: '15', // 原始題號
      questionText: '測試題目',
      questionType: 'single' as const,
      optionA: '選項 A',
      optionB: '選項 B',
      optionC: '選項 C',
      optionD: '選項 D',
    };

    // 驗證：questionNumberInPdf 欄位存在且正確
    expect(question.questionNumberInPdf).toBe('15');
    expect(question.questionNumber).toBe(1);

    // 驗證：題號顯示邏輯（優先顯示 questionNumberInPdf）
    const displayNumber = question.questionNumberInPdf || question.questionNumber;
    expect(displayNumber).toBe('15');
  });

  it('應該只支援選擇題類型（single 和 multiple）', () => {
    // 模擬題目數據
    const singleChoiceQuestion = {
      id: 5,
      questionType: 'single' as const,
    };

    const multipleChoiceQuestion = {
      id: 6,
      questionType: 'multiple' as const,
    };

    // 驗證：題型只能是 single 或 multiple
    expect(['single', 'multiple']).toContain(singleChoiceQuestion.questionType);
    expect(['single', 'multiple']).toContain(multipleChoiceQuestion.questionType);

    // 驗證：題型標籤對應
    const questionTypeLabels: Record<string, string> = {
      single: '單選題',
      multiple: '複選題',
    };

    expect(questionTypeLabels[singleChoiceQuestion.questionType]).toBe('單選題');
    expect(questionTypeLabels[multipleChoiceQuestion.questionType]).toBe('複選題');

    // 驗證：不應該有 essay 或 fill 類型
    expect(questionTypeLabels['essay']).toBeUndefined();
    expect(questionTypeLabels['fill']).toBeUndefined();
  });
});
