# REST API for Local GUI

## 🎯 目的

建立一個簡單的 REST API 給本地端 GUI 使用，避免 tRPC 的複雜格式問題。

---

## 📊 API 端點

### POST /api/gui/knowledge/upload

上傳知識庫內容（本地端 GUI 專用）

**URL：**
```
https://aitutorapp-ha3j4ewq.manus.space/api/gui/knowledge/upload
```

**Method：** `POST`

**Headers：**
```json
{
  "Content-Type": "application/json"
}
```

**Request Body：**
```json
{
  "apiKey": "your_api_key_here",
  "documentId": "optional_document_id",
  "documentTitle": "文檔標題",
  "documentType": "knowledge",
  "embeddingModel": "paraphrase-multilingual-MiniLM-L12-v2",
  "chunks": [
    {
      "text": "文本內容",
      "index": 0,
      "embedding": [0.1, 0.2, ...],  // 384維向量（可選，如果沒有會自動生成）
      "metadata": {
        "page_number": 1,
        "char_count": 1000
      }
    }
  ]
}
```

**Response (Success)：**
```json
{
  "success": true,
  "uploadBatchId": "abc123...",
  "insertedChunks": [1, 2, 3, ...],
  "message": "Successfully uploaded 50 chunks"
}
```

**Response (Error)：**
```json
{
  "success": false,
  "error": "Error message"
}
```

---

### GET /api/gui/health

健康檢查端點

**URL：**
```
https://aitutorapp-ha3j4ewq.manus.space/api/gui/health
```

**Method：** `GET`

**Response：**
```json
{
  "success": true,
  "message": "GUI API is healthy",
  "timestamp": "2026-02-01T12:00:00.000Z"
}
```

---

## 🔧 本地端 GUI 修改

### cloud_uploader.py

**修改前（tRPC）：**
```python
response = requests.post(
    f"{self.api_endpoint}/knowledge.upload",
    json=trpc_payload,
    ...
)
```

**修改後（REST API）：**
```python
response = requests.post(
    f"{self.api_endpoint.replace('/api/trpc', '/api/gui')}/knowledge/upload",
    json=api_data,
    ...
)
```

---

## ✅ 優點

1. **簡單直接**：不需要處理 tRPC 的複雜格式
2. **易於除錯**：標準的 REST API，可以用 Postman 測試
3. **錯誤訊息清晰**：直接返回 JSON 格式的錯誤訊息
4. **向後相容**：不影響現有的 tRPC API

---

## 🚀 部署步驟

### 1. 更新雲端伺服器

```bash
cd /path/to/ai_tutor_helper
git pull origin main
pm2 restart ai-tutor-helper
```

### 2. 更新本地端 GUI

下載最新的 `cloud_uploader.py` 並替換：
```
C:\ai_tutor_helper-main\ai_tutor_helper-main\ai_tutor_gui\modules\cloud_uploader.py
```

### 3. 測試

1. 重啟 GUI
2. 選擇 PDF 檔案
3. ☑ 啟用向量索引
4. 開始批次處理

**預期結果：**
```
[INFO] ✓ 成功: 檔案名稱.pdf
```

---

## 🔍 故障排除

### 問題：404 Not Found

**原因：** 雲端伺服器沒有重啟

**解決：**
```bash
pm2 restart ai-tutor-helper
```

### 問題：401 Unauthorized

**原因：** API 金鑰無效或未啟用

**解決：**
1. 登入雲端網站
2. 進入「雲端設定」
3. 重新生成 API 金鑰

### 問題：500 Internal Server Error

**原因：** 伺服器錯誤

**解決：**
1. 檢查伺服器日誌：`pm2 logs ai-tutor-helper`
2. 檢查資料庫連線
3. 檢查 embedding 服務

---

## 📝 API 實作細節

### 自動生成 Embedding

如果 chunks 中沒有提供 `embedding`，API 會自動呼叫 `generateEmbedding()` 生成。

```typescript
if (!embedding || embedding.length === 0) {
  console.log(`[GUI API] Generating embedding for chunk ${i}...`);
  embedding = await generateEmbedding(chunk.text);
}
```

### 上傳歷史記錄

每次上傳都會記錄到 `knowledge_upload_history` 表：

```typescript
await db.createKnowledgeUploadHistory({
  userId,
  uploadBatchId,
  documentId,
  documentTitle,
  chunksCount: chunks.length,
  totalSize: JSON.stringify(chunks).length,
  status: "success",
});
```

### 統計資訊更新

每次上傳都會更新 API 金鑰的統計資訊：

```typescript
await db.updateCloudKnowledgeBaseConfig(config.id, {
  totalUploads: config.totalUploads + 1,
  totalChunks: config.totalChunks + chunks.length,
  lastUsedAt: new Date(),
});
```

---

## 🎉 總結

**REST API 已完成並部署！**

- ✅ 簡單易用
- ✅ 避免 tRPC 格式問題
- ✅ 完整的錯誤處理
- ✅ 自動生成 embedding
- ✅ 記錄上傳歷史
- ✅ 更新統計資訊

**現在本地端 GUI 可以順利上傳到雲端了！** 🚀
