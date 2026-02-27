import { describe, it, expect, beforeAll } from 'vitest';
import { getDb } from '../db';
import { materialContents } from '../../drizzle/schema';

describe('RAG Search Algorithm', () => {
  let db: Awaited<ReturnType<typeof getDb>>;

  beforeAll(async () => {
    db = await getDb();
  });

  it('should filter out stop words correctly', () => {
    const stopWords = ['有', '哪些', '是什麼', '什麼', '如何', '怎麼', '為什麼', '嗎', '呢', '的', '了', '在', '與', '和', '或', '及'];
    const question = '領導理論有哪些';
    
    const keywords = question
      .toLowerCase()
      .split(/[\s,、。，？！]+/)
      .filter(k => k.length > 1 && !stopWords.includes(k));
    
    expect(keywords).toEqual(['領導', '理論']);
  });

  it('should require at least 50% keyword matches', () => {
    const keywords = ['領導', '理論'];
    const minMatches = keywords.length <= 2 ? keywords.length : Math.ceil(keywords.length * 0.5);
    
    // For 2 keywords, should require both
    expect(minMatches).toBe(2);
    
    // Test with 3 keywords
    const keywords3 = ['領導', '理論', '管理'];
    const minMatches3 = keywords3.length <= 2 ? keywords3.length : Math.ceil(keywords3.length * 0.5);
    expect(minMatches3).toBe(2); // 50% of 3 = 1.5, rounded up to 2
  });

  it('should prioritize exact phrase matching', () => {
    const keywords = ['領導', '理論'];
    const questionWithoutStopWords = keywords.join('');
    
    expect(questionWithoutStopWords).toBe('領導理論');
    
    // Test content matching
    const content1 = '這是關於領導理論的內容';
    const content2 = '這是關於領導的內容，但沒有理論';
    
    expect(content1.toLowerCase().includes(questionWithoutStopWords)).toBe(true);
    expect(content2.toLowerCase().includes(questionWithoutStopWords)).toBe(false);
  });

  it('should calculate scores correctly with title and content matching', () => {
    const keywords = ['領導', '理論'];
    const questionWithoutStopWords = keywords.join('');
    
    // Test case 1: Exact phrase in title
    const title1 = 'Chapter-16 領導理論';
    const content1 = '這是一些內容';
    let score1 = 0;
    
    if (content1.toLowerCase().includes(questionWithoutStopWords)) {
      score1 += 100;
    }
    if (title1.toLowerCase().includes(questionWithoutStopWords)) {
      score1 += 200;
    }
    
    keywords.forEach(keyword => {
      const contentMatches = (content1.toLowerCase().match(new RegExp(keyword, 'g')) || []).length;
      const titleMatches = (title1.toLowerCase().match(new RegExp(keyword, 'g')) || []).length;
      
      score1 += contentMatches * 1;
      score1 += titleMatches * 5;
    });
    
    expect(score1).toBeGreaterThan(200); // Should have high score due to title match
    
    // Test case 2: Only individual keywords in content
    const title2 = 'Chapter-1 管理概論';
    const content2 = '管理是透過領導來完成的，需要理論基礎';
    let score2 = 0;
    
    if (content2.toLowerCase().includes(questionWithoutStopWords)) {
      score2 += 100;
    }
    if (title2.toLowerCase().includes(questionWithoutStopWords)) {
      score2 += 200;
    }
    
    keywords.forEach(keyword => {
      const contentMatches = (content2.toLowerCase().match(new RegExp(keyword, 'g')) || []).length;
      const titleMatches = (title2.toLowerCase().match(new RegExp(keyword, 'g')) || []).length;
      
      score2 += contentMatches * 1;
      score2 += titleMatches * 5;
    });
    
    expect(score2).toBeLessThan(score1); // Should have lower score than exact phrase match
    expect(score2).toBeGreaterThan(0); // But still have some score
  });

  it('should return empty result when no keywords provided', () => {
    const stopWords = ['有', '哪些', '是什麼', '什麼', '如何', '怎麼', '為什麼', '嗎', '呢', '的', '了', '在', '與', '和', '或', '及'];
    const question = '有哪些';
    
    const keywords = question
      .toLowerCase()
      .split(/[\s,、。，？！]+/)
      .filter(k => k.length > 1 && !stopWords.includes(k));
    
    expect(keywords.length).toBe(0);
  });
});
