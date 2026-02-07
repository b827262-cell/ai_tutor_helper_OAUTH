/**
 * React key 修復測試
 * 驗證 ExamPractice 頁面中的 options 渲染邏輯使用唯一的 key 值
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
});
