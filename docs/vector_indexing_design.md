# 向量索引功能架構設計

## 📋 目標

在 AI 課輔助教 GUI 系統中整合向量索引功能，實現：

```
PDF → OCR → 向量索引 → 上傳到 iBrain智匯
```

## 🏗️ 系統架構

### 1. 核心模組

```
ai_tutor_gui/
├── modules/
│   ├── ocr_processor.py          # OCR 處理（已完成）
│   ├── cloud_uploader.py         # 雲端上傳（已完成）
│   ├── embedding_service.py      # Embedding 服務（新增）
│   ├── vector_indexer.py         # 向量索引器（新增）
│   └── text_chunker.py           # 文字切分器（新增）
```

### 2. GUI 結構

```
AI 課輔助教系統 GUI
├── 服務狀態（已完成）
├── PDF 處理（已完成）
├── 雲端上傳（已完成，將增強）
│   ├── 基本資訊
│   ├── 檔案選擇
│   ├── ✨ 向量索引選項（新增）
│   │   ├── ☑ 建立向量索引
│   │   ├── Chunk Size 設定
│   │   ├── Overlap 設定
│   │   └── Embedding 模型選擇
│   └── 上傳按鈕
└── 設定（已完成）
```

## 🔧 技術規格

### 1. Embedding 服務

**支援的模型：**
- OpenAI API (`text-embedding-3-small`, `text-embedding-3-large`)
- 本地模型（透過 Ollama 或 HuggingFace）

**API 介面：**
```python
class EmbeddingService:
    def __init__(self, model_type: str, model_name: str, api_key: str = None)
    def embed_text(self, text: str) -> List[float]
    def embed_batch(self, texts: List[str]) -> List[List[float]]
    def get_dimension(self) -> int
```

### 2. 文字切分器

**策略：**
- 固定大小切分（Fixed-size Chunking）
- 遞迴切分（Recursive Chunking）
- 語義切分（Semantic Chunking）

**參數：**
- `chunk_size`: 每個 chunk 的字元數（預設 1000）
- `chunk_overlap`: 重疊字元數（預設 200）
- `separator`: 分隔符號（預設 `\n\n`）

**API 介面：**
```python
class TextChunker:
    def __init__(self, chunk_size: int = 1000, chunk_overlap: int = 200)
    def chunk_text(self, text: str) -> List[Dict]
    def chunk_pages(self, pages: List[Dict]) -> List[Dict]
```

### 3. 向量索引器

**功能：**
- 讀取 OCR 結果（MD/JSON）
- 切分文字為 chunks
- 生成 embeddings
- 構建索引結構

**輸出格式：**
```json
{
  "document_id": "uuid",
  "source_file": "115初等-國文.pdf",
  "total_chunks": 150,
  "embedding_model": "text-embedding-3-small",
  "embedding_dimension": 1536,
  "chunks": [
    {
      "chunk_id": 1,
      "page_number": 1,
      "text": "...",
      "embedding": [0.123, -0.456, ...],
      "metadata": {
        "start_char": 0,
        "end_char": 1000
      }
    }
  ]
}
```

**API 介面：**
```python
class VectorIndexer:
    def __init__(self, embedding_service: EmbeddingService, chunker: TextChunker)
    def index_file(self, file_path: str, progress_callback: Callable) -> Dict
    def index_ocr_result(self, ocr_result: Dict, progress_callback: Callable) -> Dict
```

## 🌐 雲端整合

### 1. 資料庫結構

**knowledgeBasePdfs 表（已存在）：**
```typescript
{
  id: string
  userId: string
  title: string
  category: string  // "講義", "電子書"
  sourceType: string  // "local_upload"
  ocrFormat: string  // "markdown", "json"
  totalPages: number
  hasVectorIndex: boolean  // 新增
  embeddingModel: string  // 新增
  embeddingDimension: number  // 新增
  totalChunks: number  // 新增
  metadata: json
  createdAt: timestamp
}
```

**knowledgeBasePages 表（已存在）：**
```typescript
{
  id: string
  pdfId: string
  pageNumber: number
  content: text
  embedding: vector  // 已存在
  metadata: json
  createdAt: timestamp
}
```

**knowledgeBaseChunks 表（新增）：**
```typescript
{
  id: string
  pdfId: string
  chunkId: number
  pageNumber: number
  text: text
  embedding: vector
  metadata: json
  createdAt: timestamp
}
```

### 2. API 端點

**新增端點：**
```typescript
// 上傳帶向量索引的知識庫
knowledge.uploadWithVectorIndex({
  title: string
  category: string
  ocrFormat: string
  ocrResult: object
  vectorIndex: object
  metadata: object
})

// 查詢向量索引
knowledge.searchVectorIndex({
  query: string
  topK: number
  filters: object
})
```

## 📊 工作流程

### 流程 1：完整處理流程

```
1. 使用者選擇 PDF
   ↓
2. OCR 處理（已完成）
   ↓
3. 使用者勾選「建立向量索引」
   ↓
4. 設定 chunking 參數
   ↓
5. 選擇 embedding 模型
   ↓
6. 點擊「上傳到雲端」
   ↓
7. 系統自動：
   - 切分文字
   - 生成 embeddings
   - 上傳到 iBrain智匯
   ↓
8. 完成！
```

### 流程 2：僅建立向量索引

```
1. 使用者選擇已有的 MD/JSON 檔案
   ↓
2. 設定 chunking 參數
   ↓
3. 選擇 embedding 模型
   ↓
4. 點擊「建立索引」
   ↓
5. 系統生成向量索引檔案
   ↓
6. 儲存為 .json 檔案
```

## 🎯 實作優先級

### Phase 1: 核心模組（優先）
- [x] EmbeddingService - 支援 OpenAI API
- [x] TextChunker - 固定大小切分
- [x] VectorIndexer - 基本索引功能

### Phase 2: GUI 整合
- [x] 在「雲端上傳」分頁新增向量索引選項
- [x] 進度顯示和錯誤處理

### Phase 3: 雲端整合
- [x] 更新雲端 API 端點
- [x] 資料庫 schema 更新
- [x] 上傳邏輯實作

### Phase 4: 進階功能（可選）
- [ ] 支援本地 embedding 模型
- [ ] 語義切分策略
- [ ] 向量搜尋測試介面

## 🔐 安全性考量

1. **API 金鑰管理**
   - OpenAI API Key 儲存在 config.json
   - 不記錄在日誌中

2. **資料隱私**
   - 本地處理優先
   - 雲端上傳需使用者確認

3. **錯誤處理**
   - API 失敗自動重試
   - 記錄詳細錯誤訊息

## 📝 設定檔格式

**config.json 新增項目：**
```json
{
  "embedding": {
    "provider": "openai",
    "model": "text-embedding-3-small",
    "api_key": "sk-...",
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

## 🎨 UI 設計

### 雲端上傳分頁 - 向量索引區域

```
┌─────────────────────────────────────┐
│ 向量索引選項                          │
├─────────────────────────────────────┤
│ ☑ 建立向量索引                        │
│                                     │
│ Embedding 模型:                      │
│ ○ OpenAI (text-embedding-3-small)  │
│ ○ OpenAI (text-embedding-3-large)  │
│ ○ 本地模型 (需先啟動服務)              │
│                                     │
│ 文字切分設定:                         │
│ Chunk Size:  [1000    ] 字元        │
│ Overlap:     [200     ] 字元        │
│                                     │
│ [預覽切分結果]                        │
└─────────────────────────────────────┘
```

## 📊 效能預估

**處理速度（RTX 4090）：**
- OCR: 2-5 秒/頁
- Chunking: < 1 秒
- Embedding (OpenAI API): 1-2 秒/batch (100 chunks)
- 上傳: 5-10 秒

**100 頁 PDF 預估時間：**
- OCR: 5-10 分鐘
- 向量索引: 2-3 分鐘
- 上傳: 10-20 秒
- **總計: 7-13 分鐘**

## ✅ 驗收標準

1. ✅ 可以處理 OCR 輸出的 MD/JSON 檔案
2. ✅ 正確切分文字為 chunks
3. ✅ 成功生成 embeddings
4. ✅ 上傳到 iBrain智匯 知識庫
5. ✅ 在雲端可以進行向量搜尋
6. ✅ 完整的錯誤處理和日誌記錄
7. ✅ 不影響現有的 OCR 和上傳功能

## 🚀 開始實作！

現在開始按照這個設計實作各個模組。
