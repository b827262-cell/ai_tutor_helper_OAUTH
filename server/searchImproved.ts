/**
 * 改進版搜索模組
 * 使用 TF-IDF 和字元級分詞提升搜索精確度
 */

/**
 * 簡單的中文分詞（字元級 + 常見詞組）
 */
export function tokenize(text: string): string[] {
  // 移除標點符號和空白
  const cleaned = text.replace(/[，。！？；：、""''（）【】《》\s]/g, ' ');
  
  // 分割成詞
  const words: string[] = [];
  const chars = cleaned.split(' ').filter(w => w.length > 0);
  
  for (const word of chars) {
    // 如果是英文或數字，直接加入
    if (/^[a-zA-Z0-9]+$/.test(word)) {
      words.push(word.toLowerCase());
      continue;
    }
    
    // 中文字元級分詞（2-gram 和 3-gram）
    for (let i = 0; i < word.length; i++) {
      // 單字
      words.push(word[i]);
      
      // 2-gram
      if (i < word.length - 1) {
        words.push(word.substring(i, i + 2));
      }
      
      // 3-gram
      if (i < word.length - 2) {
        words.push(word.substring(i, i + 3));
      }
    }
  }
  
  return words;
}

/**
 * 計算詞頻（Term Frequency）
 */
export function calculateTF(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  const totalTokens = tokens.length;
  
  for (const token of tokens) {
    tf.set(token, (tf.get(token) || 0) + 1);
  }
  
  // 正規化（除以總詞數）
  tf.forEach((count, token) => {
    tf.set(token, count / totalTokens);
  });
  
  return tf;
}

/**
 * 計算文件頻率（Document Frequency）
 */
export function calculateDF(documents: Array<{ tokens: string[] }>): Map<string, number> {
  const df = new Map<string, number>();
  
  for (const doc of documents) {
    const uniqueTokens = new Set(doc.tokens);
    uniqueTokens.forEach(token => {
      df.set(token, (df.get(token) || 0) + 1);
    });
  }
  
  return df;
}

/**
 * 計算 IDF（Inverse Document Frequency）
 */
export function calculateIDF(df: Map<string, number>, totalDocuments: number): Map<string, number> {
  const idf = new Map<string, number>();
  
  df.forEach((docCount, token) => {
    // IDF = log(總文件數 / 包含該詞的文件數)
    idf.set(token, Math.log(totalDocuments / docCount));
  });
  
  return idf;
}

/**
 * 計算 TF-IDF 分數
 */
export function calculateTFIDF(
  tf: Map<string, number>,
  idf: Map<string, number>
): Map<string, number> {
  const tfidf = new Map<string, number>();
  
  tf.forEach((tfValue, token) => {
    const idfValue = idf.get(token) || 0;
    tfidf.set(token, tfValue * idfValue);
  });
  
  return tfidf;
}

/**
 * 計算兩個文件的餘弦相似度
 */
export function cosineSimilarity(
  tfidf1: Map<string, number>,
  tfidf2: Map<string, number>
): number {
  // 計算點積
  let dotProduct = 0;
  tfidf1.forEach((value1, token) => {
    const value2 = tfidf2.get(token) || 0;
    dotProduct += value1 * value2;
  });
  
  // 計算向量長度
  let norm1 = 0;
  tfidf1.forEach(value => {
    norm1 += value * value;
  });
  norm1 = Math.sqrt(norm1);
  
  let norm2 = 0;
  tfidf2.forEach(value => {
    norm2 += value * value;
  });
  norm2 = Math.sqrt(norm2);
  
  // 餘弦相似度
  if (norm1 === 0 || norm2 === 0) {
    return 0;
  }
  
  return dotProduct / (norm1 * norm2);
}

/**
 * 搜索文件並返回相關度排序的結果
 */
export function searchDocuments<T extends { pageContent: string }>(
  query: string,
  documents: T[],
  limit: number = 5
): Array<T & { score: number }> {
  // 分詞
  const queryTokens = tokenize(query);
  const queryTF = calculateTF(queryTokens);
  
  // 計算所有文件的 tokens
  const docsWithTokens = documents.map(doc => ({
    ...doc,
    tokens: tokenize(doc.pageContent),
  }));
  
  // 計算 DF 和 IDF
  const df = calculateDF(docsWithTokens);
  const idf = calculateIDF(df, documents.length);
  
  // 計算查詢的 TF-IDF
  const queryTFIDF = calculateTFIDF(queryTF, idf);
  
  // 計算每個文件與查詢的相似度
  const results = docsWithTokens.map(doc => {
    const docTF = calculateTF(doc.tokens);
    const docTFIDF = calculateTFIDF(docTF, idf);
    const score = cosineSimilarity(queryTFIDF, docTFIDF);
    
    return {
      ...doc,
      score,
    };
  });
  
  // 排序並返回前 N 個結果
  return results
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
