> **專案狀態：** 向量索引功能已整合，系統進入完整測試階段。

# AI 課輔助教系統 - GUI 版本 + 雲端整合

**作者：** Manus AI
**版本：** 1.1.0
**日期：** 2026-01-30

---

## 1. 專案概覽

本專案旨在建立一套完整的 AI 課輔助教系統，結合了功能強大的 **本地端 GUI 應用程式** 與 **雲端 Manus Web App**，實現從文件數位化、智慧處理到雲端知識庫管理的無縫工作流程。此系統的核心價值在於將複雜的後端處理流程（如 OCR、向量索引、雲端通訊）封裝在一個易於使用的桌面應用程式中，同時利用雲端平台進行大規模的資料儲存、管理和進階應用（如 RAG 問答），為教育和研究領域提供高效的知識管理解決方案。

最新的 **1.1.0 版本** 引入了關鍵的 **向量索引** 功能，讓上傳的知識庫內容能夠被 RAG（Retrieval-Augmented Generation）系統高效利用，實現更精準、更具上下文感知能力的智慧問答。

### 1.1. 主要功能

本系統涵蓋了本地端處理和雲端整合兩大部分，具體功能如下表所示：

| 功能分類 | 功能項目 | 詳細說明 |
| :--- | :--- | :--- |
| **本地端 GUI 應用程式** | **OCR 處理** | 使用 `dots.ocr` 服務對 PDF 及多種圖片格式（PNG, JPG, BMP）進行高精度文字辨識。 |
| | **多格式輸出** | 支援將 OCR 結果匯出為 Text (`.txt`)、Markdown (`.md`)、JSON (`.json`) 和 LaTeX (`.tex`) 四種常用格式。 |
| | **智慧存檔** | 提供自動命名功能，可根據文件內容摘要產生有意義的檔名，並自動儲存包含來源、時間、頁數等資訊的元數據檔案（`.meta.json`）。 |
| | **服務狀態監控** | GUI 內建非阻塞式服務檢查功能，可即時監控 `dots.ocr` 和 `Qdrant` 等後端服務的線上狀態。 |
| | **完整日誌系統** | 所有操作和系統事件都會被詳細記錄，同時顯示在 GUI 介面並儲存至本地日誌檔案中，便於追蹤和除錯。 |
| **雲端整合與向量索引** | **一鍵上傳** | 允許使用者將本地處理完成的 OCR 結果連同元數據上傳至 Manus Web App 的知識庫中。 |
| | **向量索引建立** | **（新功能）** 在上傳前自動對文字內容進行切分（Chunking）並使用 OpenAI API 生成向量嵌入（Embeddings）。 |
| | **可配置參數** | **（新功能）** 使用者可在 GUI 介面自訂 Embedding 模型、Chunk 大小和重疊（Overlap）大小。 |
| | **進度與錯誤處理** | 上傳過程（包含向量索引）提供即時進度顯示，並內建重試與錯誤處理機制，確保資料傳輸的可靠性。 |
| **雲端後台系統** | **知識庫 API** | 新增專用的 tRPC API 端點，用於處理來自本地端 GUI 的上傳、查詢和管理請求。 |
| | **資料庫擴展** | 在現有的 `knowledge_base_pdfs` 資料表中新增欄位，以支援上傳來源追蹤、客戶端元數據儲存和向量索引狀態標記。 |

---

## 2. 系統架構

系統採用客戶端-伺服器（Client-Server）架構，整合了本地處理與雲端服務。向量索引功能作為本地端處理流程的一部分，在資料上傳前完成。

```mermaid
graph TD
    subgraph 本地端 (Windows)
        A[使用者] -- 操作 --> B(AI 課輔助教 GUI);
        B -- 選擇檔案 --> C{檔案系統};
        B -- 請求 OCR --> D[dots.ocr 服務];
        D -- 回傳結果 --> B;
        B -- 儲存檔案 --> C;
        
        subgraph 向量索引流程
            B -- 觸發 --> V1[文字切分 TextChunker];
            V1 -- 切分後文字 --> V2[Embedding 服務];
            V2 -- 請求 Embedding --> V3[OpenAI API];
            V3 -- 回傳向量 --> V2;
            V2 -- 向量 --> B;
        end

        B -- 請求上傳 (含向量) --> E[Manus Web App API];
    end

    subgraph 雲端 (Manus Web App)
        E -- 寫入 --> F[TiDB 資料庫];
        G[RAG 問答系統] -- 讀取 --> F;
        H[知識庫管理介面] -- 讀寫 --> F;
    end

    style B fill:#cde4ff,stroke:#333,stroke-width:2px
    style E fill:#d5e8d4,stroke:#333,stroke-width:2px
    style F fill:#ffe6cc,stroke:#333,stroke-width:2px
    style V1 fill:#f8cecc,stroke:#b85450,stroke-width:1px
    style V2 fill:#f8cecc,stroke:#b85450,stroke-width:1px
```

### 2.1. 本地端應用程式

本地端應用程式使用 Python 的 **Tkinter** 函式庫建立，其內部模組化設計如下：

- **`ai_tutor_gui.py`**: 主應用程式，負責 GUI 的整體佈局、事件處理和整合其他模組。
- **`modules/`**:
    - `ocr_processor.py`: 封裝與 `dots.ocr` 服務的 API 互動邏輯。
    - `file_manager.py`: 處理檔案的儲存、智慧命名和元數據管理。
    - `cloud_uploader.py`: 負責與 Manus Web App 的 tRPC API 進行通訊，處理檔案上傳（包含向量索引）。
    - `service_checker.py`: 以背景執行緒非阻塞地檢查後端服務狀態。
    - `config_manager.py`: 管理應用的設定檔 `config.json`。
    - `logger.py`: 提供統一的日誌記錄功能。
    - `text_chunker.py`: **（新）** 負責將長文本切分為較小的片段。
    - `embedding_service.py`: **（新）** 負責呼叫外部 API（如 OpenAI）生成向量嵌入。
    - `vector_indexer.py`: **（新）** 整合文字切分和向量生成，建立完整的向量索引。

### 2.2. 雲端系統

雲端系統基於現有的 Manus Web App 擴展，主要變更集中在後端 API 和資料庫層面。

- **tRPC API**: `knowledge-base-api.ts` 中擴充了 `knowledge.upload` 端點，使其能夠接收並處理包含向量索引的資料。
- **資料庫 (TiDB)**: 對 `knowledge_base_pdfs` 表進行了擴展，新增了以下欄位：
    - `uploadSource`: 標記資料來源（`local_gui`, `web`, `api`）。
    - `uploadMetadata`: 以 JSON 格式儲存來自客戶端的元數據。
    - `hasVectorIndex`: **（重要）** 標記是否已為該文件建立向量索引。
    - `vectorIndexMetadata`: **（重要）** 儲存向量索引的相關元數據（如 Embedding 模型、Chunk 數量等）。

---

## 3. 安裝與使用指南

### 3.1. 環境需求

- **作業系統**: Windows 10/11
- **Python**: 3.8 或更高版本
- **網路**: 可正常連線至 `dots.ocr` 服務、OpenAI API 及 Manus Web App API

### 3.2. 安裝步驟

1.  **下載程式碼**: 將 `ai_tutor_helper/` 目錄完整下載或複製到您的電腦上。

2.  **安裝依賴套件**: 開啟命令提示字元（CMD）或 PowerShell，進入 `ai_tutor_gui` 目錄，然後執行以下指令：

    ```bash
    pip install -r requirements.txt
    ```

3.  **設定應用程式**: 在 `ai_tutor_gui` 目錄中，找到 `config.json` 檔案。您需要根據您的環境修改此檔案，**特別是 `cloud` 和 `embedding` 部分**：

    ```json
    {
      "services": {
        "ocr_url": "http://localhost:8000"
      },
      "cloud": {
        "enable_upload": true,
        "api_endpoint": "https://YOUR_MANUS_APP/api/trpc",
        "api_key": "YOUR_MANUS_API_KEY"
      },
      "embedding": {
        "provider": "openai",
        "model": "text-embedding-3-small",
        "api_key": "sk-YOUR_OPENAI_API_KEY",
        "api_base": "https://api.openai.com/v1"
      }
    }
    ```

    - `cloud.api_endpoint`: 填寫您的 Manus Web App 的 tRPC API 端點路徑。
    - `cloud.api_key`: 填寫用於 Manus Web App API 認證的金鑰。
    - `embedding.api_key`: **（必填）** 填寫您的 OpenAI API 金鑰，用於生成向量索引。

### 3.3. 啟動程式

直接雙擊 `start_gui.bat` 批次檔即可啟動應用程式。此腳本會自動檢查 Python 環境、安裝依賴並啟動主程式。

### 3.4. 使用流程

1.  **處理 PDF**: 在「PDF 處理」分頁，選擇 PDF 檔案，點擊「開始處理」。
2.  **上傳與建立索引**: 處理完成後，切換到「雲端上傳」分頁。
    - 系統會自動選擇剛才處理完的 `.md` 或 `.txt` 檔案。
    - 填寫標題、分類等資訊。
    - **勾選「☑ 建立向量索引」**。
    - （可選）調整 Embedding 模型、Chunk Size 和 Overlap。
    - 點擊「上傳到雲端」。
3.  **等待完成**: 系統會依序執行「建立向量索引」和「上傳到雲端」兩個步驟，並顯示詳細進度。

---

## 4. 向量索引功能詳解

向量索引是實現 RAG 問答的基礎。此功能將文件內容轉換為機器可以理解的數學表示（向量），從而實現高效的語義搜尋。

### 4.1. 處理流程

當使用者勾選「建立向量索引」並點擊上傳時，系統會執行以下步驟：

1.  **文字切分 (Chunking)**: 將 OCR 識別出的長文本，按照設定的 `Chunk Size` 和 `Overlap` 切割成多個較小的、有部分重疊的文字片段。
2.  **向量嵌入 (Embedding)**: 將每個文字片段發送到 OpenAI API，使用指定的 `Embedding 模型`（如 `text-embedding-3-small`）將其轉換為一個高維向量。
3.  **資料打包**: 將基本資訊、原始文本、以及所有 chunks 的向量資料打包成一個 JSON 物件。
4.  **上傳雲端**: 將打包好的資料一次性上傳到 Manus Web App 的知識庫。

### 4.2. 參數說明

| 參數 | 說明 | 預設值 | 建議範圍 |
| :--- | :--- | :--- | :--- |
| **Embedding 模型** | 用於生成向量的模型。`small` 模型速度快、成本低；`large` 模型精度更高，但成本和延遲也更高。 | `text-embedding-3-small` | `small` 或 `large` |
| **Chunk Size** | 每個文字片段的大小（以字元計）。太小會失去上下文，太大則會降低檢索精度。 | 1000 | 500 - 2000 |
| **Chunk Overlap** | 相鄰文字片段的重疊部分大小（以字元計）。有助於確保在切分點附近的語義連續性。 | 200 | 100 - 500 |

### 4.3. 成本與效能

- **成本**: 成本主要來自 OpenAI API 的使用。以 `text-embedding-3-small` 模型（$0.02 / 1M tokens）為例，處理一份 100 頁（約 5 萬字）的文件，成本遠低於 $0.01 美元。
- **效能**: 在 RTX 4090 環境下，建立向量索引的時間主要取決於 OpenAI API 的回應速度。一份 100 頁的文件，索引過程通常在 1-2 分鐘內完成。

---

## 5. 交付項目清單

以下是本次專案交付的完整檔案清單。

### 5.1. 本地端 GUI 程式

- `ai_tutor_gui/ai_tutor_gui.py`: GUI 主程式。
- `ai_tutor_gui/modules/`: 核心功能模組目錄
    - `cloud_uploader.py`: 雲端上傳模組。
    - `config_manager.py`: 設定管理模組。
    - `embedding_service.py`: **（新）** Embedding 服務模組。
    - `file_manager.py`: 檔案管理模組。
    - `logger.py`: 日誌模組。
    - `ocr_processor.py`: OCR 處理模組。
    - `service_checker.py`: 服務檢查模組。
    - `text_chunker.py`: **（新）** 文字切分模組。
    - `vector_indexer.py`: **（新）** 向量索引器模組。
- `ai_tutor_gui/requirements.txt`: Python 依賴清單。
- `ai_tutor_gui/start_gui.bat`: Windows 啟動腳本。
- `ai_tutor_gui/config.json`: 設定檔。
- `test_vector_index.py`: **（新）** 向量索引功能的單元測試腳本。

### 5.2. 雲端 API 與資料庫

- `server/knowledge-base-api.ts`: 更新後的 tRPC API 端點定義。
- `drizzle/schema.ts`: 更新後的資料庫 Drizzle schema 檔案。

### 5.3. 專案文件

- `README.md`: 本說明文件。
- `VECTOR_INDEX_GUIDE.md`: **（新）** 向量索引功能詳細使用指南。
- `docs/vector_indexing_design.md`: **（新）** 向量索引架構設計文件。
