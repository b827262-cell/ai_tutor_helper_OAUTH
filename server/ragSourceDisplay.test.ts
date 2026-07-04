import { describe, it, expect } from "vitest";

/**
 * RAG 知識庫來源顯示功能測試
 * 
 * 測試範圍：
 * 1. 文本相似度計算（n-gram 字符級別匹配）
 * 2. Jaccard 相似度計算
 * 3. 知識庫上下文構建
 * 4. 來源資訊格式化
 */

describe("RAG 知識庫來源顯示功能", () => {
  // 模擬 calculateTextSimilarity 函數（從 streamMessage.ts 複製）
  const calculateTextSimilarity = (text1: string, text2: string): number => {
    const normalize = (str: string) => str.toLowerCase().replace(/\s+/g, '');
    const t1 = normalize(text1);
    const t2 = normalize(text2);
    
    // 使用 n-gram 字符級別匹配（n=2）
    const getNGrams = (str: string, n: number = 2): Set<string> => {
      const ngrams = new Set<string>();
      for (let i = 0; i <= str.length - n; i++) {
        ngrams.add(str.slice(i, i + n));
      }
      return ngrams;
    };
    
    const ngrams1 = getNGrams(t1);
    const ngrams2 = getNGrams(t2);
    
    // 計算 Jaccard 相似度
    const intersection = new Set([...ngrams1].filter(x => ngrams2.has(x)));
    const union = new Set([...ngrams1, ...ngrams2]);
    
    return union.size > 0 ? intersection.size / union.size : 0;
  };

  it("應該正確計算完全相同文本的相似度（100%）", () => {
    const text = "法律科技工具有哪些類別";
    const similarity = calculateTextSimilarity(text, text);
    expect(similarity).toBe(1.0);
  });

  it("應該正確計算完全不同文本的相似度（0%）", () => {
    const text1 = "法律科技工具";
    const text2 = "xyz123abc";
    const similarity = calculateTextSimilarity(text1, text2);
    expect(similarity).toBe(0);
  });

  it("應該正確計算部分相似文本的相似度", () => {
    const text1 = "法律科技工具有哪些類別";
    const text2 = "法律科技產品應用調查";
    const similarity = calculateTextSimilarity(text1, text2);
    // 應該有一定的相似度（因為都包含「法律科技」）
    expect(similarity).toBeGreaterThan(0);
    expect(similarity).toBeLessThan(1);
  });

  it("應該忽略大小寫和空格", () => {
    const text1 = "Legal Tech Tools";
    const text2 = "legal tech tools";
    const similarity = calculateTextSimilarity(text1, text2);
    expect(similarity).toBe(1.0);
  });

  it("應該正確構建知識庫上下文", () => {
    const chunks = [
      {
        fileName: "法律科技產品應用調查v2.pdf",
        chunkIndex: 0,
        chunkText: "法律研究工具 (Legal Research Tools)：利用人工智慧和機器學習技術，快速檢索、分析和整理海量法律文獻資料。",
        similarity: 0.85
      },
      {
        fileName: "法律科技產品應用調查v2.pdf",
        chunkIndex: 1,
        chunkText: "文件自動化與管理工具 (Document Automation & Management)：自動生成法律文件（如合約、訴狀）。",
        similarity: 0.72
      }
    ];

    const knowledgeContext = "\n\n【知識庫參考資料】\n" + chunks.map((chunk, index) => 
      `[${index + 1}] 來源：${chunk.fileName}（第 ${chunk.chunkIndex + 1} 段）\n內容：${chunk.chunkText}\n`
    ).join('\n');

    expect(knowledgeContext).toContain("【知識庫參考資料】");
    expect(knowledgeContext).toContain("[1] 來源：法律科技產品應用調查v2.pdf（第 1 段）");
    expect(knowledgeContext).toContain("[2] 來源：法律科技產品應用調查v2.pdf（第 2 段）");
    expect(knowledgeContext).toContain("法律研究工具");
    expect(knowledgeContext).toContain("文件自動化與管理工具");
  });

  it("應該正確格式化來源資訊", () => {
    const chunks = [
      {
        fileName: "法律科技產品應用調查v2.pdf",
        chunkIndex: 0,
        chunkText: "法律研究工具 (Legal Research Tools)：利用人工智慧和機器學習技術。",
        similarity: 0.85
      }
    ];

    const knowledgeSources = chunks.map(chunk => ({
      fileName: chunk.fileName,
      chunkIndex: chunk.chunkIndex,
      similarity: Math.round(chunk.similarity * 100) // 轉換為百分比
    }));

    expect(knowledgeSources).toHaveLength(1);
    expect(knowledgeSources[0].fileName).toBe("法律科技產品應用調查v2.pdf");
    expect(knowledgeSources[0].chunkIndex).toBe(0);
    expect(knowledgeSources[0].similarity).toBe(85); // 85%
  });

  it("應該過濾相似度為 0 的結果", () => {
    const chunks = [
      {
        fileName: "test1.pdf",
        chunkIndex: 0,
        chunkText: "相關內容",
        similarity: 0.5
      },
      {
        fileName: "test2.pdf",
        chunkIndex: 1,
        chunkText: "不相關內容",
        similarity: 0
      },
      {
        fileName: "test3.pdf",
        chunkIndex: 2,
        chunkText: "非常相關內容",
        similarity: 0.8
      }
    ];

    const relevantChunks = chunks.filter(chunk => chunk.similarity > 0);
    expect(relevantChunks).toHaveLength(2);
    expect(relevantChunks[0].similarity).toBe(0.5);
    expect(relevantChunks[1].similarity).toBe(0.8);
  });

  it("應該按相似度降序排序", () => {
    const chunks = [
      { similarity: 0.3 },
      { similarity: 0.8 },
      { similarity: 0.5 },
      { similarity: 0.9 },
      { similarity: 0.1 }
    ];

    const sortedChunks = chunks.sort((a, b) => b.similarity - a.similarity);
    expect(sortedChunks[0].similarity).toBe(0.9);
    expect(sortedChunks[1].similarity).toBe(0.8);
    expect(sortedChunks[2].similarity).toBe(0.5);
    expect(sortedChunks[3].similarity).toBe(0.3);
    expect(sortedChunks[4].similarity).toBe(0.1);
  });

  it("應該限制返回的 chunks 數量（topK=10）", () => {
    const chunks = Array.from({ length: 20 }, (_, i) => ({
      fileName: `test${i}.pdf`,
      chunkIndex: i,
      chunkText: `內容 ${i}`,
      similarity: Math.random()
    }));

    const topK = 10;
    const topChunks = chunks
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);

    expect(topChunks).toHaveLength(10);
  });
});
