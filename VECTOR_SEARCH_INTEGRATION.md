# 向量搜索與 AI 對話整合說明

**更新日期：** 2026-01-31  
**版本：** 1.0

---

## 📋 功能概述

已成功將向量搜索功能整合到 AI 對話系統中，實現完整的 RAG（Retrieval-Augmented Generation）流程：

```
本地端 GUI → 生成 Embeddings → 上傳到雲端 → AI 對話檢索 → 生成回答
```

---

## 🎯 核心功能

### 1. 雲端向量搜索 API

**API 端點：** `cloudKnowledgeBase.uploadChunks`

- **功能**：接收本地端上傳的文檔分塊（chunks）和向量嵌入（embeddings）
- **認證**：使用 API 金鑰驗證（公開 API）
- **資料表**：
  - `cloud_knowledge_base_config`：API 金鑰管理
  - `knowledge_chunks`：儲存文檔分塊和 embeddings
  - `knowledge_upload_history`：上傳歷史記錄

**使用範例：**

```bash
curl -X POST https://your-app.manus.space/api/trpc/cloudKnowledgeBase.uploadChunks \
  -H "Content-Type: application/json" \
  -d '{
    "apiKey": "your-api-key-here",
    "documentId": "doc-001",
    "documentTitle": "民法總則筆記",
    "documentSource": "lecture_notes",
    "embeddingModel": "text-embedding-3-small",
    "chunks": [
      {
        "text": "第一章 總則...",
        "embedding": [0.1, 0.2, 0.3, ...],
        "index": 0,
        "metadata": {
          "page": 1,
          "chapter": "第一章"
        }
      }
    ]
  }'
```

### 2. AI 對話混合搜索

**實現位置：** `server/routers.ts` - `message.send` procedure

**搜索策略：**

1. **優先使用向量搜索**
   - 當有 chunks 資料時，使用 OpenAI embeddings 進行語義搜索
   - 計算餘弦相似度，返回 top 5 最相關的 chunks
   - 只使用相似度 > 0.5 的結果

2. **備選 TF-IDF 搜索**
   - 如果沒有 chunks 或向量搜索失敗，使用現有的 TF-IDF 搜索
   - 搜索 `knowledgeBasePages` 表中的分頁內容
   - 返回 top 3 最相關的頁面

**搜索流程：**

```typescript
// 1. 生成用戶問題的 embedding
const queryEmbedding = await generateEmbedding(input.content);

// 2. 獲取所有 chunks
const allChunks = await db.getAllKnowledgeChunks(ctx.user.id);

// 3. 計算餘弦相似度
const cosineSimilarity = (a, b) => {
  const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dotProduct / (magnitudeA * magnitudeB);
};

// 4. 排序並返回 top 5
const topChunks = chunksWithScores
  .sort((a, b) => b.score - a.score)
  .slice(0, 5)
  .filter(chunk => chunk.score > 0.5);
```

### 3. Embedding 生成

**實現位置：** `server/embeddingHelper.ts`

**模型：** OpenAI `text-embedding-3-small`（1536 維度）

**使用範例：**

```typescript
import { generateEmbedding } from './embeddingHelper';

const text = "什麼是民法的無效與撤銷？";
const embedding = await generateEmbedding(text);
// embedding: number[] (長度 1536)
```

---

## 🔄 完整工作流程

### 本地端處理（ai_tutor_gui）

1. **OCR 處理**：將 PDF 轉換為 Markdown/JSON
2. **文檔分塊**：將文檔切分為 chunks（chunk_size: 1000, overlap: 200）
3. **生成 Embeddings**：使用 OpenAI API 或本地模型生成向量
4. **上傳到雲端**：調用 `cloudKnowledgeBase.uploadChunks` API

### 雲端處理（iBrain 智匯）

1. **接收 Chunks**：驗證 API 金鑰，儲存到 `knowledge_chunks` 表
2. **AI 對話觸發**：用戶提問時自動搜索相關 chunks
3. **向量搜索**：計算問題與 chunks 的相似度
4. **生成回答**：將檢索結果作為上下文傳給 LLM

---

## 📊 API 架構對比

| API | 用途 | 資料表 | 使用場景 |
|-----|------|--------|---------|
| **knowledge.uploadDocument** | 文檔管理 | knowledgeBasePdfs, knowledgeBasePages | 上傳 OCR 結果，用於文檔瀏覽 |
| **cloudKnowledgeBase.uploadChunks** | 向量搜索 | knowledge_chunks, knowledge_upload_history | 上傳向量索引，用於 RAG 問答 |

**建議：** 本地端 GUI 在上傳時同時調用兩個 API，確保文檔管理和向量搜索功能都可用。

---

## 🛠️ 設定與配置

### 環境變數

系統已自動配置以下環境變數：

- `OPENAI_API_KEY`：OpenAI API 金鑰（用於生成 embeddings）
- `DATABASE_URL`：資料庫連接字串

### 前端介面

**位置：** 知識庫管理 → 雲端設定

**功能：**

1. **生成 API 金鑰**：點擊按鈕生成新的 API 金鑰
2. **查看 API 端點**：顯示上傳 API 的完整 URL
3. **查看上傳歷史**：顯示所有上傳記錄（文檔標題、chunks 數量、上傳時間）
4. **使用說明**：完整的 API 使用範例和 JSON 格式說明

---

## ⚠️ 已知問題

### 1. 資料表結構不一致

**問題：** 手動創建的資料表欄位名稱與 schema 定義不一致

**影響：**
- `knowledge_chunks`: `documentid` vs `documentId`
- `knowledge_upload_history`: `chunkCount` vs `chunksCount`

**修復步驟：**

```bash
# 1. 刪除現有資料表（使用資料庫管理工具）
DROP TABLE IF EXISTS knowledge_chunks;
DROP TABLE IF EXISTS knowledge_upload_history;
DROP TABLE IF EXISTS cloud_knowledge_base_config;

# 2. 執行 Drizzle 遷移
cd /home/ubuntu/ai_tutor_helper
pnpm db:push

# 3. 確認資料表已正確創建
SHOW COLUMNS FROM knowledge_chunks;
```

### 2. 缺少 db.ts 輔助函數

**缺少的函數：**
- `getActiveCloudKnowledgeBaseConfig(userId)`
- `uploadKnowledgeChunks(data)`
- `deleteKnowledgeChunksByDocumentId(userId, documentId)`

**狀態：** 這些函數已在 `server/db.ts` 中實現（第 5090-5150 行），但需要確認資料表結構正確後才能正常使用。

---

## 🧪 測試

### 單元測試

**測試檔案：** `server/vectorSearchIntegration.test.ts`

**測試項目：**
1. 生成 embedding
2. 生成 API 金鑰
3. 上傳 chunks 並執行向量搜索
4. 清理測試數據

**運行測試：**

```bash
cd /home/ubuntu/ai_tutor_helper
pnpm test vectorSearchIntegration
```

**注意：** 需要先修復資料表結構問題才能通過測試。

### 手動測試

1. **生成 API 金鑰**
   - 訪問：https://your-app.manus.space/admin/knowledge-base
   - 切換到「雲端設定」標籤
   - 點擊「生成 API 金鑰」

2. **上傳測試 Chunks**
   - 使用 Postman 或 curl 調用 `uploadChunks` API
   - 參考「使用範例」章節的 JSON 格式

3. **測試 AI 對話**
   - 創建新對話
   - 提問與上傳文檔相關的問題
   - 檢查 AI 回答是否引用了知識庫內容
   - 查看伺服器日誌確認向量搜索是否執行

---

## 📈 效能優化

### 當前實現

- **搜索方式**：在記憶體中計算餘弦相似度
- **適用規模**：< 10,000 chunks
- **查詢時間**：< 1 秒（取決於 chunks 數量）

### 未來優化方向

1. **向量資料庫**：使用 Pinecone、Weaviate 或 Milvus
2. **索引優化**：使用 HNSW 或 IVF 索引加速搜索
3. **批次處理**：支援批次上傳和批次搜索
4. **快取機制**：快取常見問題的搜索結果

---

## 🔗 相關文件

- [向量索引功能使用指南](./VECTOR_INDEX_GUIDE.md)
- [知識庫上傳 API 使用說明](./KNOWLEDGE_UPLOAD_API.md)
- [快速開始指南](./QUICK_START.md)

---

## 🆘 疑難排解

### Q1: 向量搜索沒有結果

**可能原因：**
- 沒有上傳 chunks 資料
- 相似度閾值太高（> 0.5）
- Embedding 模型不一致

**解決方案：**
1. 檢查 `knowledge_chunks` 表是否有資料
2. 降低相似度閾值（修改 `routers.ts` 第 356 行）
3. 確認本地端和雲端使用相同的 embedding 模型

### Q2: 上傳失敗

**可能原因：**
- API 金鑰錯誤
- JSON 格式錯誤
- 網路連接問題

**解決方案：**
1. 重新生成 API 金鑰
2. 驗證 JSON 格式（使用 JSONLint）
3. 檢查網路連接和防火牆設定

### Q3: AI 對話沒有使用知識庫

**可能原因：**
- 用戶不是管理員（只有管理員可以搜索知識庫）
- 向量搜索失敗，回退到 TF-IDF
- 相似度太低，沒有符合條件的 chunks

**解決方案：**
1. 確認用戶角色為 `admin`
2. 查看伺服器日誌確認搜索狀態
3. 調整相似度閾值或優化 chunks 內容

---

**祝您使用愉快！** 🎉
