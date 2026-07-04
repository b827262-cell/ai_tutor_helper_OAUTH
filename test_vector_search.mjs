/**
 * 向量搜索測試腳本
 * 用途：上傳測試數據並驗證向量搜索功能
 */

import fetch from 'node-fetch';

// 配置
const API_BASE_URL = 'http://localhost:3000/api/trpc';
const API_KEY = process.argv[2]; // 從命令行參數獲取 API 金鑰

if (!API_KEY) {
  console.error('❌ 請提供 API 金鑰作為參數');
  console.log('使用方式: node test_vector_search.mjs <API_KEY>');
  process.exit(1);
}

// 生成 embedding（模擬，實際應該調用 OpenAI API）
async function generateEmbedding(text) {
  // 這裡使用隨機向量模擬，實際應該調用 OpenAI API
  // 為了測試，我們生成一個簡單的向量
  const embedding = Array(1536).fill(0).map(() => Math.random() * 2 - 1);
  
  // 為了讓相似的文本有相似的向量，我們基於文本長度和內容生成
  const seed = text.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  for (let i = 0; i < embedding.length; i++) {
    embedding[i] = Math.sin(seed + i) * 0.5 + Math.cos(seed * 2 + i) * 0.5;
  }
  
  return embedding;
}

// 測試數據
const testData = {
  documentId: 'test-doc-' + Date.now(),
  documentTitle: '民法總則測試講義',
  documentSource: '測試來源',
  embeddingModel: 'text-embedding-3-small',
  chunks: [
    {
      text: '民法的無效是指法律行為自始、確定、當然不發生效力。無效的法律行為，任何人都可以主張其無效，不受時間限制。常見的無效原因包括：違反強制規定、違反公序良俗、標的不能等。',
      index: 0,
      metadata: { page: 1, chapter: '第一章 法律行為' }
    },
    {
      text: '民法的撤銷是指法律行為因意思表示有瑕疵，得由當事人撤銷。撤銷權的行使有除斥期間的限制，通常為一年。常見的撤銷原因包括：錯誤、詐欺、脅迫等。撤銷後，法律行為溯及既往失效。',
      index: 1,
      metadata: { page: 2, chapter: '第一章 法律行為' }
    },
    {
      text: '民法第88條規定：「意思表示之內容有錯誤，或表意人若知其事情即不為意思表示者，表意人得將其意思表示撤銷之。但以其錯誤或不知事情，非由表意人自己之過失者為限。」',
      index: 2,
      metadata: { page: 3, chapter: '第一章 法律行為', article: '第88條' }
    },
    {
      text: '契約自由原則是私法自治的核心，包括：締約自由、相對人選擇自由、內容決定自由、方式自由。但契約自由並非絕對，仍受法律、公序良俗等限制。',
      index: 3,
      metadata: { page: 5, chapter: '第二章 契約' }
    },
    {
      text: '物權法定主義是指物權的種類和內容，必須由法律明文規定，當事人不得任意創設。這是為了維護交易安全和公示公信原則。',
      index: 4,
      metadata: { page: 10, chapter: '第三章 物權' }
    }
  ]
};

// 為每個 chunk 生成 embedding
console.log('🔄 正在生成 embeddings...');
for (const chunk of testData.chunks) {
  chunk.embedding = await generateEmbedding(chunk.text);
}

// 上傳數據
console.log('📤 正在上傳測試數據...');
console.log(`文檔 ID: ${testData.documentId}`);
console.log(`文檔標題: ${testData.documentTitle}`);
console.log(`Chunks 數量: ${testData.chunks.length}`);

try {
  const response = await fetch(`${API_BASE_URL}/cloudKnowledgeBase.uploadChunks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      apiKey: API_KEY,
      ...testData
    })
  });

  const result = await response.json();
  
  if (response.ok) {
    console.log('✅ 上傳成功！');
    console.log('結果:', JSON.stringify(result, null, 2));
    console.log('\n📝 測試建議：');
    console.log('1. 前往 AI 對話頁面');
    console.log('2. 提問：「什麼是民法的無效和撤銷？有什麼差別？」');
    console.log('3. 檢查 AI 回答是否引用了知識庫內容');
    console.log('4. 查看伺服器日誌確認向量搜索是否執行');
  } else {
    console.error('❌ 上傳失敗');
    console.error('錯誤:', JSON.stringify(result, null, 2));
  }
} catch (error) {
  console.error('❌ 請求失敗:', error.message);
}
