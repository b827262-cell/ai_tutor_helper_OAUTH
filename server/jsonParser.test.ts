import { describe, it, expect } from 'vitest';
import { parseQuestionsFromJson } from './jsonQuestionParser';
import fs from 'fs';
import path from 'path';

describe('JSON 解析器測試', () => {
  it('應該能夠解析分頁格式的 JSON 檔案（114後中醫中國醫-國文）', () => {
    // 讀取測試 JSON 檔案
    const jsonPath = '/home/ubuntu/upload/114後中醫中國醫-國文_20260206_091714.json';
    const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
    
    // 解析 JSON
    const questions = parseQuestionsFromJson(jsonContent);
    
    // 驗證結果
    expect(questions.length).toBeGreaterThan(0);
    console.log(`✅ 成功提取 ${questions.length} 題`);
    
    // 驗證第一題
    if (questions.length > 0) {
      const firstQuestion = questions[0];
      expect(firstQuestion.questionNumber).toBe('1');
      expect(firstQuestion.content).toContain('下列選項中');
      expect(firstQuestion.optionA).toBeDefined();
      expect(firstQuestion.optionB).toBeDefined();
      expect(firstQuestion.optionC).toBeDefined();
      expect(firstQuestion.optionD).toBeDefined();
      console.log(`✅ 第一題內容: ${firstQuestion.content.substring(0, 50)}...`);
      console.log(`✅ 第一題選項 A: ${firstQuestion.optionA?.substring(0, 50)}...`);
    }
  });

  it('應該能夠解析分頁格式的 JSON 檔案（114記帳士-會計學概要）', () => {
    // 讀取測試 JSON 檔案
    const jsonPath = '/home/ubuntu/upload/114記帳士-會計學概要_20260206_091858.json';
    const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
    
    // 解析 JSON
    const questions = parseQuestionsFromJson(jsonContent);
    
    // 驗證結果
    expect(questions.length).toBeGreaterThan(0);
    console.log(`✅ 成功提取 ${questions.length} 題`);
    
    // 驗證第一題
    if (questions.length > 0) {
      const firstQuestion = questions[0];
      expect(firstQuestion.questionNumber).toBe('1');
      expect(firstQuestion.content).toBeDefined();
      console.log(`✅ 第一題內容: ${firstQuestion.content.substring(0, 50)}...`);
    }
  });

  it('應該能夠解析分頁格式的 JSON 檔案（114後中醫中國醫-化學）', () => {
    // 讀取測試 JSON 檔案
    const jsonPath = '/home/ubuntu/upload/114後中醫中國醫-化學_20260206_091554.json';
    const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
    
    // 解析 JSON
    const questions = parseQuestionsFromJson(jsonContent);
    
    // 驗證結果
    expect(questions.length).toBeGreaterThan(0);
    console.log(`✅ 成功提取 ${questions.length} 題`);
  });
});
