# 向量索引功能使用指南

## 📋 功能概述

向量索引功能已整合到 AI 課輔助教 GUI 系統中，實現完整的工作流程：

```
PDF → OCR → 向量索引 → 上傳到 iBrain智匯
```

## 🚀 快速開始

### 1. 安裝依賴

```bash
cd C:\ai_tutor_helper\ai_tutor_gui
pip install -r requirements.txt
```

新增的依賴：
- `numpy>=1.24.0` - 向量處理

### 2. 配置 OpenAI API Key

編輯 `config.json`，添加以下配置：

```json
{
  "embedding": {
    "provider": "openai",
    "model": "text-embedding-3-small",
    "api_key": "sk-your-openai-api-key-here",
    "api_base": "https://api.openai.com/v1",
    "dimension": 1536
  },
  "chunking": {
    "chunk_size": 1000,
    "chunk_overlap": 200,
    "strategy": "fixed"
  },
  "vector_index": {
    "enabled": true,
    "auto_upload": false
  }
}
```

### 3. 啟動 GUI

```bash
cd C:\ai_tutor_helper\ai_tutor_gui
start_gui.bat
```

## 📖 使用方式

### 方式 1：完整工作流程（推薦）

1. **處理 PDF**
   - 切換到「PDF 處理」分頁
   - 選擇 PDF 檔案
   - 選擇輸出格式（建議 Markdown 或 JSON）
   - 點擊「開始處理」
   - 等待 OCR 完成

2. **建立向量索引並上傳**
   - 切換到「雲端上傳」分頁
   - 填寫基本資訊：
     - 標題：例如「115初等-國文」
     - 分類：選擇「講義」或「電子書」
     - 來源：例如「考選部」
   - 勾選「☑ 建立向量索引」
   - 設定參數：
     - Embedding 模型：選擇 `text-embedding-3-small`（推薦）
     - Chunk Size：1000（預設）
     - Overlap：200（預設）
   - 點擊「上傳到雲端」
   - 等待處理完成

### 方式 2：僅建立向量索引

如果您已經有 OCR 結果（MD 或 JSON 檔案）：

1. 切換到「雲端上傳」分頁
2. 選擇已有的 OCR 結果檔案
3. 勾選「建立向量索引」
4. 設定參數
5. 點擊「建立索引」（不上傳）
6. 索引結果會儲存為 `.json` 檔案

## ⚙️ 參數說明

### Embedding 模型

| 模型 | 維度 | 速度 | 成本 | 適用場景 |
|------|------|------|------|---------|
| text-embedding-3-small | 1536 | 快 | 低 | 一般文件（推薦） |
| text-embedding-3-large | 3072 | 中 | 中 | 高精度需求 |
| 本地模型 | 可變 | 快 | 無 | 離線處理 |

### Chunking 參數

**Chunk Size（切分大小）**
- 預設：1000 字元
- 建議範圍：500-2000
- 說明：每個 chunk 的字元數，太小會失去上下文，太大會影響檢索精度

**Chunk Overlap（重疊大小）**
- 預設：200 字元
- 建議範圍：100-300
- 說明：相鄰 chunks 的重疊部分，確保資訊不會在切分點遺失

**切分策略**
- `fixed`：固定大小切分（預設，推薦）
- `recursive`：遞迴切分（適合結構化文件）
- `semantic`：語義切分（尚未實作）

## 📊 效能預估

在 RTX 4090 環境下：

| 文件大小 | OCR 時間 | 向量索引時間 | 上傳時間 | 總計 |
|---------|---------|------------|---------|------|
| 10 頁 | 30-60 秒 | 10-20 秒 | 5 秒 | ~1 分鐘 |
| 50 頁 | 3-5 分鐘 | 30-60 秒 | 10 秒 | ~5 分鐘 |
| 100 頁 | 5-10 分鐘 | 1-2 分鐘 | 15 秒 | ~10 分鐘 |
| 500 頁 | 25-50 分鐘 | 5-10 分鐘 | 30 秒 | ~40 分鐘 |

**注意：** 向量索引時間主要取決於 OpenAI API 的回應速度。

## 💰 成本估算

使用 OpenAI API 的成本：

**text-embedding-3-small**
- 價格：$0.02 / 1M tokens
- 100 頁文件（約 50,000 字元）：~$0.001
- 500 頁文件（約 250,000 字元）：~$0.005

**text-embedding-3-large**
- 價格：$0.13 / 1M tokens
- 100 頁文件：~$0.0065
- 500 頁文件：~$0.0325

## 🔍 輸出格式

### 向量索引檔案格式

```json
{
  "success": true,
  "document_id": "uuid",
  "source_file": "115初等-國文.pdf",
  "total_chunks": 150,
  "embedding_model": "text-embedding-3-small",
  "embedding_dimension": 1536,
  "embedding_provider": "openai",
  "chunk_size": 1000,
  "chunk_overlap": 200,
  "chunks": [
    {
      "chunk_id": 1,
      "page_number": 1,
      "text": "...",
      "char_count": 985,
      "embedding": [0.123, -0.456, ...],
      "embedding_dimension": 1536,
      "metadata": {
        "source_page": 1
      }
    }
  ],
  "metadata": {
    "created_at": "2026-01-30T18:00:00",
    "total_pages": 510,
    "source_format": "ocr_json"
  }
}
```

## 🌐 雲端整合

### 上傳到 iBrain智匯

向量索引資料會上傳到 iBrain智匯 知識庫，包含：

1. **PDF 主記錄**（knowledgeBasePdfs 表）
   - 基本資訊（標題、分類、來源）
   - 向量索引元數據
   - 總頁數和總 chunks 數

2. **分頁內容**（knowledgeBasePages 表）
   - 每一頁的原始內容
   - 頁面級別的 embedding

3. **Chunks 資料**（knowledgeBaseChunks 表）
   - 切分後的文字片段
   - 每個 chunk 的 embedding
   - 頁碼和元數據

### RAG 問答

上傳後，您可以在 iBrain智匯 中：
- 使用向量搜尋查詢相關內容
- 進行 RAG 問答
- 查看知識庫統計資訊

## ❓ 常見問題

### Q1: 為什麼需要 OpenAI API Key？

A: 向量索引需要使用 embedding 模型將文字轉換為向量。目前支援 OpenAI API，未來會支援本地模型。

### Q2: 可以使用本地模型嗎？

A: 目前本地模型支援尚在開發中。您可以使用 Ollama 或 HuggingFace 模型，但需要額外配置。

### Q3: 向量索引檔案很大怎麼辦？

A: 向量索引檔案包含完整的 embeddings，通常較大。您可以：
- 直接上傳到雲端，不保存本地檔案
- 調整 chunk_size 減少 chunks 數量
- 使用較小的 embedding 模型

### Q4: 上傳失敗怎麼辦？

A: 檢查以下項目：
1. 網路連接是否正常
2. API Key 是否正確
3. 雲端服務是否正常運行
4. 檔案大小是否超過限制

系統會自動重試 3 次，並記錄詳細錯誤訊息。

### Q5: 如何選擇 Chunk Size？

A: 建議：
- **講義、課本**：1000-1500 字元
- **論文、報告**：1500-2000 字元
- **考題、題庫**：500-1000 字元

### Q6: 處理時間太長怎麼辦？

A: 可以：
- 使用較小的 chunk_size 減少 chunks 數量
- 選擇 `text-embedding-3-small` 模型
- 分批處理大型文件

## 🔧 進階配置

### 使用自訂 API 端點

如果您使用 OpenAI 相容的 API（例如 Azure OpenAI）：

```json
{
  "embedding": {
    "provider": "openai",
    "model": "text-embedding-3-small",
    "api_key": "your-api-key",
    "api_base": "https://your-custom-endpoint.com/v1"
  }
}
```

### 調整重試策略

編輯 `modules/embedding_service.py`：

```python
embedding_service = EmbeddingService(
    provider="openai",
    model="text-embedding-3-small",
    api_key="...",
    max_retries=5,      # 增加重試次數
    retry_delay=3       # 增加重試延遲
)
```

## 📚 相關文件

- [OCR 處理功能](./UPDATE_MULTIPAGE_OCR.md)
- [雲端上傳功能](./DEPLOYMENT_GUIDE.md)
- [完整使用指南](./README.md)

## 🆘 需要協助？

如果遇到問題，請：
1. 查看 GUI 日誌區域的錯誤訊息
2. 檢查 `logs/` 目錄中的日誌檔案
3. 參考本文件的「常見問題」章節
4. 聯絡技術支援

---

**祝您使用愉快！** 🎉
