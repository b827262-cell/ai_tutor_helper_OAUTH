import { describe, it, expect } from 'vitest';
import { tokenize, calculateTF, calculateDF, calculateIDF, calculateTFIDF, cosineSimilarity, searchDocuments } from './searchImproved';

describe('改進版搜索 - TF-IDF', () => {
  it('should tokenize Chinese text correctly', () => {
    const text = '這是一個測試';
    const tokens = tokenize(text);
    
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens).toContain('這');
    expect(tokens).toContain('這是');
  });

  it('should calculate TF correctly', () => {
    const tokens = ['這', '是', '一', '個', '測', '試'];
    const tf = calculateTF(tokens);
    
    expect(tf.size).toBeGreaterThan(0);
    expect(tf.get('這')).toBeCloseTo(1 / 6);
  });

  it('should calculate DF correctly', () => {
    const documents = [
      { tokens: ['這', '是', '測', '試'] },
      { tokens: ['這', '也', '是', '測', '試'] },
    ];
    const df = calculateDF(documents);
    
    expect(df.get('這')).toBe(2); // 出現在 2 個文件中
    expect(df.get('也')).toBe(1); // 只出現在 1 個文件中
  });

  it('should calculate IDF correctly', () => {
    const df = new Map([['這', 2], ['也', 1]]);
    const idf = calculateIDF(df, 2);
    
    expect(idf.get('這')).toBeCloseTo(0); // log(2/2) = 0
    expect(idf.get('也')).toBeCloseTo(Math.log(2)); // log(2/1)
  });

  it('should calculate cosine similarity correctly', () => {
    const tfidf1 = new Map([['這', 0.5], ['是', 0.3]]);
    const tfidf2 = new Map([['這', 0.5], ['是', 0.3]]);
    const similarity = cosineSimilarity(tfidf1, tfidf2);
    
    expect(similarity).toBeCloseTo(1); // 完全相同
  });

  it('should search documents and return ranked results', () => {
    const documents = [
      { id: 1, pageContent: '這是一個關於數學的測試文件，包含很多數學公式' },
      { id: 2, pageContent: '這是一個關於物理的測試文件，包含很多物理公式' },
      { id: 3, pageContent: '這是一個關於化學的測試文件，包含很多化學公式' },
    ];
    
    const results = searchDocuments('數學公式', documents, 2);
    
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(2);
    expect(results[0].score).toBeGreaterThan(0);
    
    // 第一個結果應該是數學相關的文件
    expect(results[0].pageContent).toContain('數學');
  });

  it('should handle empty query', () => {
    const documents = [
      { id: 1, pageContent: '測試文件' },
    ];
    
    const results = searchDocuments('', documents, 5);
    
    expect(results.length).toBe(0);
  });

  it('should handle empty documents', () => {
    const results = searchDocuments('測試', [], 5);
    
    expect(results.length).toBe(0);
  });
});
