# AI 課輔助教系統 - 本地端 GUI + 雲端整合設計文件

## 專案概述

本專案旨在建立一個完整的 AI 課輔助教系統，包含：
1. **本地端 Tkinter GUI 應用程式**：支援 PDF/圖片 OCR 識別、多格式輸出、智能存檔
2. **雲端上傳整合**：將 OCR 結果上傳到 Manus Web App 知識庫
3. **雲端知識庫管理**：tRPC API 端點、資料庫整合、RAG 問答支援

---

## 系統架構

### 整體架構圖

```
┌─────────────────────────────────────────────────────────────┐
│                    本地端 (Windows 11)                       │
│  ┌───────────────────────────────────────────────────────┐  │
│  │          Tkinter GUI 應用程式                         │  │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  │  │
│  │  │ 服務狀態    │  │ PDF 處理    │  │ 雲端上傳    │  │  │
│  │  │ 監控頁面    │  │ 頁面        │  │ 頁面        │  │  │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  │  │
│  │  ┌─────────────┐  ┌─────────────────────────────┐   │  │
│  │  │ 設定頁面    │  │ 日誌顯示區域              │   │  │
│  │  └─────────────┘  └─────────────────────────────┘   │  │
│  └───────────────────────────────────────────────────────┘  │
│                           ↓                                  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │                  核心模組                              │  │
│  │  • ocr_processor.py    (dots.ocr 整合)               │  │
│  │  • file_manager.py     (檔案管理、智能命名)          │  │
│  │  • cloud_uploader.py   (雲端上傳邏輯)               │  │
│  │  • logger.py           (日誌系統)                    │  │
│  │  • config_manager.py   (設定管理)                    │  │
│  └───────────────────────────────────────────────────────┘  │
│                           ↓                                  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │              本地服務 (可選)                          │  │
│  │  • dots.ocr (Port 8000)                              │  │
│  │  • Qdrant (Port 6333) - 向量資料庫                   │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                           ↓ HTTPS
┌─────────────────────────────────────────────────────────────┐
│                  雲端 (Manus Web App)                        │
│  ┌───────────────────────────────────────────────────────┐  │
│  │              tRPC API 端點                            │  │
│  │  • knowledge.upload    (上傳知識庫內容)              │  │
│  │  • knowledge.list      (列出知識庫項目)              │  │
│  │  • knowledge.getById   (取得單一項目)                │  │
│  │  • knowledge.delete    (刪除項目)                    │  │
│  │  • knowledge.search    (搜尋知識庫)                  │  │
│  └───────────────────────────────────────────────────────┘  │
│                           ↓                                  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │              資料庫 (TiDB/MySQL)                      │  │
│  │  • knowledge_base_pdfs   (知識庫主表)                │  │
│  │  • knowledge_base_pages  (分頁內容表)                │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## 資料庫設計

### 現有表結構分析

專案已有完整的知識庫表結構：

#### 1. `knowledge_base_pdfs` (知識庫主表)

| 欄位 | 類型 | 說明 |
|------|------|------|
| `id` | INT | 主鍵 |
| `title` | VARCHAR(255) | 標題 |
| `type` | ENUM | 類型：`exam` (考題) / `knowledge` (知識庫) |
| `source` | ENUM | 來源：`manual_upload_knowledge`, `ebook`, `lecture_notes` 等 |
| `category` | VARCHAR(100) | 分類（民法、刑法、會計等） |
| `subject` | VARCHAR(100) | 細分科目 |
| `fileName` | VARCHAR(255) | 原始檔名 |
| `fileUrl` | TEXT | PDF 檔案 URL (S3) |
| `fileKey` | TEXT | S3 key |
| `extractedContent` | TEXT | 全文內容 |
| `pageCount` | INT | 總頁數 |
| `status` | ENUM | 狀態：`pending`, `processing`, `completed`, `failed` |
| `uploadedBy` | INT | 上傳者 user ID |
| `createdAt` | TIMESTAMP | 建立時間 |
| `updatedAt` | TIMESTAMP | 更新時間 |

#### 2. `knowledge_base_pages` (分頁內容表)

| 欄位 | 類型 | 說明 |
|------|------|------|
| `id` | INT | 主鍵 |
| `pdfId` | INT | 關聯到 `knowledge_base_pdfs.id` |
| `pageNumber` | INT | 頁碼（從 1 開始） |
| `pageContent` | TEXT | 該頁的文字內容 |
| `pageImageUrl` | TEXT | 該頁的圖片 URL（可選） |
| `characterCount` | INT | 字數 |
| `createdAt` | TIMESTAMP | 建立時間 |
| `updatedAt` | TIMESTAMP | 更新時間 |

### 新增欄位建議

為支援本地端 GUI 上傳，建議在 `knowledge_base_pdfs` 表新增以下欄位：

```typescript
// 在 drizzle/schema.ts 中新增
export const knowledgeBasePdfs = mysqlTable("knowledge_base_pdfs", {
  // ... 現有欄位 ...
  
  // 本地端上傳元數據
  uploadSource: mysqlEnum("uploadSource", ["web", "local_gui", "api"]).default("web").notNull(),
  uploadMetadata: json("uploadMetadata").$type<{
    clientVersion?: string;      // GUI 版本
    ocrEngine?: string;           // OCR 引擎 (dots.ocr)
    ocrFormat?: string;           // 輸出格式 (text/markdown/json/latex)
    processingTime?: number;      // 處理時間（秒）
    originalFilePath?: string;    // 原始檔案路徑
    uploadedAt?: string;          // 上傳時間戳
  }>(),
  
  // 向量索引資訊（可選）
  hasVectorIndex: tinyint("hasVectorIndex").default(0).notNull(), // 是否有向量索引
  vectorIndexMetadata: json("vectorIndexMetadata").$type<{
    chunkCount?: number;          // 分塊數量
    embeddingModel?: string;      // 嵌入模型
    indexedAt?: string;           // 索引時間
  }>(),
});
```

---

## API 端點設計

### tRPC 路由：`server/routers-knowledge-base-new.ts`

#### 1. `knowledge.upload` - 上傳知識庫內容

**輸入參數：**

```typescript
{
  title: string;                    // 標題
  type: "exam" | "knowledge";       // 類型
  source: string;                   // 來源（如 "manual_upload_knowledge"）
  category: string;                 // 分類
  subject?: string;                 // 科目
  fileName: string;                 // 檔案名稱
  fileUrl: string;                  // 檔案 URL（S3）
  fileKey: string;                  // S3 key
  extractedContent: string;         // 提取的全文內容
  pageCount: number;                // 總頁數
  uploadSource: "local_gui" | "web" | "api";  // 上傳來源
  uploadMetadata?: {                // 上傳元數據
    clientVersion?: string;
    ocrEngine?: string;
    ocrFormat?: string;
    processingTime?: number;
    originalFilePath?: string;
  };
  pages?: Array<{                   // 分頁內容（可選）
    pageNumber: number;
    pageContent: string;
    characterCount: number;
  }>;
  vectorIndexMetadata?: {           // 向量索引元數據（可選）
    chunkCount?: number;
    embeddingModel?: string;
  };
}
```

**輸出：**

```typescript
{
  success: boolean;
  pdfId: number;
  message: string;
}
```

#### 2. `knowledge.list` - 列出知識庫項目

**輸入參數：**

```typescript
{
  type?: "exam" | "knowledge";      // 類型過濾
  category?: string;                // 分類過濾
  source?: string;                  // 來源過濾
  uploadSource?: "local_gui" | "web" | "api";  // 上傳來源過濾
  limit?: number;                   // 限制數量
  offset?: number;                  // 偏移量
}
```

**輸出：**

```typescript
{
  items: Array<{
    id: number;
    title: string;
    type: string;
    category: string;
    subject?: string;
    fileName: string;
    pageCount: number;
    status: string;
    uploadSource: string;
    createdAt: string;
  }>;
  total: number;
}
```

#### 3. `knowledge.getById` - 取得單一項目

**輸入參數：**

```typescript
{
  id: number;
}
```

**輸出：**

```typescript
{
  id: number;
  title: string;
  type: string;
  source: string;
  category: string;
  subject?: string;
  fileName: string;
  fileUrl: string;
  extractedContent: string;
  pageCount: number;
  status: string;
  uploadSource: string;
  uploadMetadata?: object;
  vectorIndexMetadata?: object;
  createdAt: string;
  updatedAt: string;
  pages?: Array<{
    pageNumber: number;
    pageContent: string;
    characterCount: number;
  }>;
}
```

#### 4. `knowledge.delete` - 刪除項目

**輸入參數：**

```typescript
{
  id: number;
}
```

**輸出：**

```typescript
{
  success: boolean;
  message: string;
}
```

#### 5. `knowledge.search` - 搜尋知識庫

**輸入參數：**

```typescript
{
  keyword: string;                  // 搜尋關鍵字
  type?: "exam" | "knowledge";      // 類型過濾
  category?: string;                // 分類過濾
  limit?: number;                   // 限制數量
}
```

**輸出：**

```typescript
{
  results: Array<{
    id: number;
    title: string;
    type: string;
    category: string;
    fileName: string;
    excerpt: string;                // 摘錄
    relevance: number;              // 相關性分數
  }>;
  total: number;
}
```

---

## 本地端 GUI 設計

### 檔案結構

```
ai_tutor_gui/
├── ai_tutor_gui.py              # 主程式入口
├── requirements.txt             # Python 依賴
├── config.json                  # 設定檔
├── start_gui.bat                # Windows 啟動腳本
├── modules/
│   ├── __init__.py
│   ├── ocr_processor.py         # OCR 處理模組
│   ├── file_manager.py          # 檔案管理模組
│   ├── cloud_uploader.py        # 雲端上傳模組
│   ├── logger.py                # 日誌系統
│   ├── config_manager.py        # 設定管理
│   └── service_checker.py       # 服務檢查模組
├── logs/                        # 日誌目錄
└── output/                      # 輸出目錄
```

### GUI 介面設計

#### 主視窗布局

```
┌────────────────────────────────────────────────────────────┐
│  AI 課輔助教系統 - 本地端 OCR 處理工具           v1.0.0   │
├────────────────────────────────────────────────────────────┤
│  [服務狀態] [PDF處理] [雲端上傳] [設定]                    │
├────────────────────────────────────────────────────────────┤
│                                                              │
│                     (分頁內容區域)                          │
│                                                              │
│                                                              │
│                                                              │
│                                                              │
│                                                              │
├────────────────────────────────────────────────────────────┤
│  日誌輸出：                                                 │
│  ┌────────────────────────────────────────────────────┐   │
│  │ [2026-01-30 10:30:15] [INFO] 系統啟動成功         │   │
│  │ [2026-01-30 10:30:16] [INFO] dots.ocr 服務正常    │   │
│  │ [2026-01-30 10:30:17] [INFO] Qdrant 服務正常      │   │
│  └────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────┘
```

#### 分頁 1：服務狀態

```
┌────────────────────────────────────────────────────────────┐
│  服務名稱          狀態        端口      操作                │
├────────────────────────────────────────────────────────────┤
│  dots.ocr         ● 正常      8000     [重啟] [停止]       │
│  Qdrant           ● 正常      6333     [重啟] [停止]       │
│  雲端連線         ● 正常      -        [測試連線]          │
├────────────────────────────────────────────────────────────┤
│  系統資訊：                                                 │
│  • Python 版本：3.11.0                                     │
│  • GPU：NVIDIA RTX 4090 (24GB)                            │
│  • 記憶體：64GB                                            │
└────────────────────────────────────────────────────────────┘
```

#### 分頁 2：PDF 處理

```
┌────────────────────────────────────────────────────────────┐
│  選擇檔案：                                                 │
│  ┌────────────────────────────────────┐  [瀏覽...]        │
│  │ C:\Users\...\document.pdf          │                    │
│  └────────────────────────────────────┘                    │
│                                                              │
│  輸出格式：                                                 │
│  ☑ Text     ☑ Markdown    ☑ JSON     ☑ LaTeX             │
│                                                              │
│  輸出目錄：                                                 │
│  ┌────────────────────────────────────┐  [選擇...]        │
│  │ C:\Users\...\output\               │                    │
│  └────────────────────────────────────┘                    │
│                                                              │
│  進階選項：                                                 │
│  ☑ 自動命名（使用內容摘要）                                │
│  ☑ 保存元數據                                              │
│  ☑ 建立向量索引（需要 Qdrant）                            │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐                       │
│  │  開始處理    │  │  清除        │                       │
│  └──────────────┘  └──────────────┘                       │
│                                                              │
│  處理進度：                                                 │
│  ████████████████████████████████████ 100%                 │
└────────────────────────────────────────────────────────────┘
```

#### 分頁 3：雲端上傳

```
┌────────────────────────────────────────────────────────────┐
│  選擇要上傳的檔案：                                         │
│  ┌────────────────────────────────────┐  [瀏覽...]        │
│  │ output/document_2026-01-30.md      │                    │
│  └────────────────────────────────────┘                    │
│                                                              │
│  知識庫資訊：                                               │
│  標題：     ┌────────────────────────────────────┐         │
│            │ 民法總則講義                       │         │
│            └────────────────────────────────────┘         │
│                                                              │
│  類型：     ○ 考題    ● 知識庫                            │
│                                                              │
│  分類：     ┌────────────────────────────────────┐         │
│            │ 法律                               │ ▼       │
│            └────────────────────────────────────┘         │
│                                                              │
│  科目：     ┌────────────────────────────────────┐         │
│            │ 民法                               │         │
│            └────────────────────────────────────┘         │
│                                                              │
│  ☑ 上傳向量索引資料（如果有）                              │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐                       │
│  │  上傳到雲端  │  │  取消        │                       │
│  └──────────────┘  └──────────────┘                       │
│                                                              │
│  上傳進度：                                                 │
│  ████████████████████████████████████ 100%                 │
│  已上傳：5.2 MB / 5.2 MB                                   │
└────────────────────────────────────────────────────────────┘
```

#### 分頁 4：設定

```
┌────────────────────────────────────────────────────────────┐
│  服務設定：                                                 │
│  dots.ocr URL：  ┌────────────────────────────────────┐   │
│                 │ http://localhost:8000              │   │
│                 └────────────────────────────────────┘   │
│                                                              │
│  Qdrant URL：    ┌────────────────────────────────────┐   │
│                 │ http://localhost:6333              │   │
│                 └────────────────────────────────────┘   │
│                                                              │
│  雲端設定：                                                 │
│  API 端點：      ┌────────────────────────────────────┐   │
│                 │ https://your-app.com/api/trpc      │   │
│                 └────────────────────────────────────┘   │
│                                                              │
│  API 金鑰：      ┌────────────────────────────────────┐   │
│                 │ ********************************** │   │
│                 └────────────────────────────────────┘   │
│                                                              │
│  輸出設定：                                                 │
│  預設輸出目錄：  ┌────────────────────────────────────┐   │
│                 │ C:\Users\...\output\               │   │
│                 └────────────────────────────────────┘   │
│                                                              │
│  日誌設定：                                                 │
│  ☑ 保存日誌到檔案                                          │
│  ☑ 顯示除錯訊息                                            │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐                       │
│  │  儲存設定    │  │  重置預設    │                       │
│  └──────────────┘  └──────────────┘                       │
└────────────────────────────────────────────────────────────┘
```

---

## 上傳格式規範

### 格式 1：Markdown + 元數據

```markdown
---
title: 民法總則講義
type: knowledge
source: manual_upload_knowledge
category: 法律
subject: 民法
fileName: civil_law_notes.pdf
pageCount: 150
uploadSource: local_gui
uploadMetadata:
  clientVersion: "1.0.0"
  ocrEngine: "dots.ocr"
  ocrFormat: "markdown"
  processingTime: 45.2
  originalFilePath: "C:\\Users\\...\\civil_law_notes.pdf"
---

# 第一章 總則

## 1.1 法律行為

法律行為是指...

（以下為完整內容）
```

### 格式 2：JSON 結構化

```json
{
  "metadata": {
    "title": "民法總則講義",
    "type": "knowledge",
    "source": "manual_upload_knowledge",
    "category": "法律",
    "subject": "民法",
    "fileName": "civil_law_notes.pdf",
    "pageCount": 150,
    "uploadSource": "local_gui",
    "uploadMetadata": {
      "clientVersion": "1.0.0",
      "ocrEngine": "dots.ocr",
      "ocrFormat": "json",
      "processingTime": 45.2,
      "originalFilePath": "C:\\Users\\...\\civil_law_notes.pdf"
    }
  },
  "content": {
    "fullText": "第一章 總則\n\n1.1 法律行為\n\n法律行為是指...",
    "pages": [
      {
        "pageNumber": 1,
        "pageContent": "第一章 總則\n\n1.1 法律行為...",
        "characterCount": 1250
      },
      {
        "pageNumber": 2,
        "pageContent": "1.2 權利能力...",
        "characterCount": 1180
      }
    ]
  },
  "vectorIndex": {
    "chunkCount": 75,
    "embeddingModel": "text-embedding-ada-002",
    "chunks": [
      {
        "id": "chunk_001",
        "text": "法律行為是指...",
        "embedding": [0.123, 0.456, ...],
        "metadata": {
          "pageNumber": 1,
          "startChar": 0,
          "endChar": 150
        }
      }
    ]
  }
}
```

### 格式 3：向量索引資料

```json
{
  "metadata": {
    "title": "民法總則講義",
    "sourceFile": "civil_law_notes.pdf",
    "embeddingModel": "text-embedding-ada-002",
    "chunkCount": 75,
    "indexedAt": "2026-01-30T10:30:00Z"
  },
  "chunks": [
    {
      "id": "chunk_001",
      "text": "法律行為是指當事人以意思表示為要素，而發生私法上效果之行為。",
      "embedding": [0.123, 0.456, 0.789, ...],
      "metadata": {
        "pageNumber": 1,
        "section": "第一章 總則",
        "subsection": "1.1 法律行為",
        "startChar": 0,
        "endChar": 150
      }
    },
    {
      "id": "chunk_002",
      "text": "權利能力是指得為權利義務之主體的資格。",
      "embedding": [0.234, 0.567, 0.890, ...],
      "metadata": {
        "pageNumber": 2,
        "section": "第一章 總則",
        "subsection": "1.2 權利能力",
        "startChar": 0,
        "endChar": 120
      }
    }
  ]
}
```

---

## 核心模組設計

### 1. `ocr_processor.py` - OCR 處理模組

**功能：**
- 呼叫 dots.ocr API 進行 OCR 識別
- 支援多格式輸出：text, markdown, json, latex
- 錯誤處理和重試機制

**主要方法：**
```python
class OCRProcessor:
    def __init__(self, ocr_url: str)
    def process_file(self, file_path: str, output_formats: List[str]) -> Dict
    def check_service_status(self) -> bool
```

### 2. `file_manager.py` - 檔案管理模組

**功能：**
- 智能檔案命名（基於內容摘要）
- 元數據保存（JSON sidecar 檔案）
- 輸出目錄管理

**主要方法：**
```python
class FileManager:
    def __init__(self, output_dir: str)
    def generate_filename(self, content: str, original_name: str) -> str
    def save_file(self, content: str, format: str, metadata: Dict) -> str
    def save_metadata(self, file_path: str, metadata: Dict) -> None
```

### 3. `cloud_uploader.py` - 雲端上傳模組

**功能：**
- 上傳檔案到雲端 API
- 進度追蹤和回報
- 錯誤處理和重試

**主要方法：**
```python
class CloudUploader:
    def __init__(self, api_endpoint: str, api_key: str)
    def upload_knowledge(self, data: Dict, progress_callback: Callable) -> Dict
    def test_connection(self) -> bool
```

### 4. `logger.py` - 日誌系統

**功能：**
- GUI 顯示日誌
- 檔案保存日誌
- 多級別日誌（DEBUG, INFO, WARNING, ERROR）

**主要方法：**
```python
class Logger:
    def __init__(self, log_file: str, gui_callback: Callable)
    def info(self, message: str) -> None
    def warning(self, message: str) -> None
    def error(self, message: str) -> None
    def debug(self, message: str) -> None
```

### 5. `config_manager.py` - 設定管理

**功能：**
- 載入和保存設定
- 設定驗證
- 預設值處理

**主要方法：**
```python
class ConfigManager:
    def __init__(self, config_file: str)
    def load_config(self) -> Dict
    def save_config(self, config: Dict) -> None
    def get(self, key: str, default: Any) -> Any
```

### 6. `service_checker.py` - 服務檢查模組

**功能：**
- 非阻塞式服務狀態檢查
- 定期輪詢服務狀態
- 狀態變更通知

**主要方法：**
```python
class ServiceChecker:
    def __init__(self, services: Dict[str, str])
    def check_all_services(self) -> Dict[str, bool]
    def start_monitoring(self, callback: Callable) -> None
    def stop_monitoring(self) -> None
```

---

## 錯誤處理和重試策略

### 1. OCR 處理錯誤

- **連線失敗**：重試 3 次，間隔 5 秒
- **處理超時**：超時時間 300 秒（大檔案）
- **格式錯誤**：記錄錯誤並跳過該格式

### 2. 雲端上傳錯誤

- **網路錯誤**：重試 3 次，指數退避（5s, 10s, 20s）
- **認證失敗**：立即停止並提示使用者
- **檔案過大**：分塊上傳（每塊 5MB）

### 3. 服務檢查錯誤

- **服務無回應**：標記為離線，不中斷主程式
- **檢查超時**：超時時間 5 秒
- **頻率限制**：每 30 秒檢查一次

---

## 安全性考量

### 1. API 金鑰管理

- 金鑰加密存儲（使用 Windows DPAPI）
- GUI 中顯示為遮罩
- 不記錄到日誌檔案

### 2. 檔案上傳安全

- 檔案大小限制：100MB
- 檔案類型驗證：僅允許 PDF, PNG, JPG
- 內容掃描：檢查惡意內容

### 3. 網路通訊

- 強制使用 HTTPS
- 證書驗證
- 請求簽名

---

## 效能優化

### 1. 非阻塞式操作

- 使用 `threading` 進行 OCR 處理
- 使用 `queue` 進行日誌處理
- GUI 主執行緒不阻塞

### 2. 記憶體管理

- 大檔案分塊讀取
- 及時釋放資源
- 限制同時處理檔案數量

### 3. 快取機制

- 快取服務狀態（30 秒）
- 快取設定檔（記憶體中）
- 快取 API 回應（5 分鐘）

---

## 測試計畫

### 1. 單元測試

- 每個模組獨立測試
- 模擬外部服務
- 覆蓋率 > 80%

### 2. 整合測試

- GUI 與模組整合
- 本地端與雲端整合
- 錯誤情境測試

### 3. 使用者測試

- Windows 11 環境測試
- 大檔案處理測試
- 網路異常測試

---

## 部署指南

### 1. 本地端部署

```bash
# 1. 安裝 Python 依賴
pip install -r requirements.txt

# 2. 配置 config.json
# 編輯 config.json，設定服務 URL 和 API 金鑰

# 3. 啟動 GUI
python ai_tutor_gui.py

# 或使用 Windows 啟動腳本
start_gui.bat
```

### 2. 雲端部署

```bash
# 1. 更新資料庫 schema
pnpm db:push

# 2. 部署新的 tRPC 路由
# 將 routers-knowledge-base-new.ts 整合到 server/routers.ts

# 3. 重啟服務
docker-compose restart app
```

---

## 版本規劃

### v1.0.0 (MVP)

- ✅ 基本 GUI 介面
- ✅ OCR 處理（text, markdown）
- ✅ 雲端上傳（基本功能）
- ✅ 日誌系統

### v1.1.0

- ☐ 支援 JSON 和 LaTeX 輸出
- ☐ 向量索引整合（Qdrant）
- ☐ 批次處理功能

### v1.2.0

- ☐ 進階設定選項
- ☐ 上傳歷史記錄
- ☐ 雲端知識庫瀏覽

### v2.0.0

- ☐ 完整 RAG 整合
- ☐ 本地端問答功能
- ☐ 多語言支援

---

## 附錄

### A. 依賴套件清單

```txt
# requirements.txt
tkinter              # GUI 框架（Python 內建）
requests>=2.31.0     # HTTP 請求
Pillow>=10.0.0       # 圖片處理
python-dotenv>=1.0.0 # 環境變數管理
cryptography>=41.0.0 # 加密
qdrant-client>=1.7.0 # Qdrant 客戶端（可選）
```

### B. 設定檔範例

```json
{
  "services": {
    "ocr_url": "http://localhost:8000",
    "qdrant_url": "http://localhost:6333"
  },
  "cloud": {
    "api_endpoint": "https://your-app.com/api/trpc",
    "api_key": "your-encrypted-api-key"
  },
  "output": {
    "default_dir": "C:\\Users\\...\\output",
    "auto_naming": true,
    "save_metadata": true
  },
  "logging": {
    "save_to_file": true,
    "show_debug": false,
    "log_dir": "logs"
  }
}
```

### C. 啟動腳本範例

```batch
@echo off
echo ========================================
echo AI 課輔助教系統 - 本地端 GUI
echo ========================================
echo.

REM 檢查 Python 是否安裝
python --version >nul 2>&1
if errorlevel 1 (
    echo [錯誤] 未檢測到 Python，請先安裝 Python 3.8+
    pause
    exit /b 1
)

echo [1/3] 檢查依賴套件...
pip install -r requirements.txt --quiet

echo [2/3] 檢查設定檔...
if not exist config.json (
    echo [警告] 未找到 config.json，將使用預設設定
)

echo [3/3] 啟動 GUI...
python ai_tutor_gui.py

pause
```

---

## 結語

本設計文件提供了完整的系統架構、資料庫設計、API 端點規格和本地端 GUI 設計。接下來將按照此設計進行實作開發。
