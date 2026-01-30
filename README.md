# AI 課輔助教系統 - GUI 版本 + 雲端整合

**作者：** Manus AI
**版本：** 1.0.0
**日期：** 2026-01-30

---

## 1. 專案概覽

本專案旨在建立一套完整的 AI 課輔助教系統，結合了功能強大的 **本地端 GUI 應用程式** 與 **雲端 Manus Web App**，實現從文件數位化、智慧處理到雲端知識庫管理的無縫工作流程。本地端應用程式專為 Windows 環境設計，提供直觀的圖形化介面，讓使用者可以輕鬆地對 PDF 和圖片進行光學字元辨識（OCR），並將結果以多種格式儲存。同時，系統支援將處理後的資料一鍵上傳至雲端知識庫，與現有的 Manus Web App 進行深度整合。

此系統的核心價值在於將複雜的後端處理流程（如 OCR、檔案管理、雲端通訊）封裝在一個易於使用的桌面應用程式中，同時利用雲端平台進行大規模的資料儲存、管理和進階應用（如 RAG 問答），為教育和研究領域提供高效的知識管理解決方案。

### 1.1. 主要功能

本系統涵蓋了本地端處理和雲端整合兩大部分，具體功能如下表所示：

| 功能分類 | 功能項目 | 詳細說明 |
| :--- | :--- | :--- |
| **本地端 GUI 應用程式** | **OCR 處理** | 使用 `dots.ocr` 服務對 PDF 及多種圖片格式（PNG, JPG, BMP）進行高精度文字辨識。 |
| | **多格式輸出** | 支援將 OCR 結果匯出為 Text (`.txt`)、Markdown (`.md`)、JSON (`.json`) 和 LaTeX (`.tex`) 四種常用格式。 |
| | **智慧存檔** | 提供自動命名功能，可根據文件內容摘要產生有意義的檔名，並自動儲存包含來源、時間、頁數等資訊的元數據檔案（`.meta.json`）。 |
| | **服務狀態監控** | GUI 內建非阻塞式服務檢查功能，可即時監控 `dots.ocr` 和 `Qdrant` 等後端服務的線上狀態。 |
| | **完整日誌系統** | 所有操作和系統事件都會被詳細記錄，同時顯示在 GUI 介面並儲存至本地日誌檔案中，便於追蹤和除錯。 |
| **雲端整合** | **一鍵上傳** | 允許使用者將本地處理完成的 OCR 結果（推薦使用 Markdown 格式）連同元數據上傳至 Manus Web App 的知識庫中。 |
| | **進度與錯誤處理** | 上傳過程提供即時進度顯示，並內建重試與錯誤處理機制，確保資料傳輸的可靠性。 |
| | **API 整合** | 透過呼叫專為此系統設計的 tRPC API 端點（`knowledge.upload`, `knowledge.list` 等）與雲端後台進行安全通訊。 |
| **雲端後台系統** | **知識庫 API** | 新增專用的 tRPC API 端點，用於處理來自本地端 GUI 的上傳、查詢和管理請求。 |
| | **資料庫擴展** | 在現有的 `knowledge_base_pdfs` 資料表中新增欄位，以支援上傳來源追蹤、客戶端元數據儲存和向量索引狀態標記。 |
| | **知識庫管理** | 未來可基於擴展後的資料庫和 API，在 Manus Web App 中建立更完善的知識庫管理介面。 |

---

## 2. 系統架構

本系統採用客戶端-伺服器（Client-Server）架構，由本地端 GUI 應用程式和雲端 Manus Web App 兩部分組成。

```mermaid
graph TD
    subgraph 本地端 (Windows)
        A[使用者] -- 操作 --> B(AI 課輔助教 GUI);
        B -- 選擇檔案 --> C{檔案系統};
        B -- 請求 OCR --> D[dots.ocr 服務];
        D -- 回傳結果 --> B;
        B -- 儲存檔案 --> C;
        B -- 請求上傳 --> E[Manus Web App API];
    end

    subgraph 雲端 (Manus Web App)
        E -- 寫入 --> F[TiDB 資料庫];
        G[RAG 問答系統] -- 讀取 --> F;
        H[知識庫管理介面] -- 讀寫 --> F;
        E -- 呼叫 --> I{S3 儲存服務};
    end

    style B fill:#cde4ff,stroke:#333,stroke-width:2px
    style E fill:#d5e8d4,stroke:#333,stroke-width:2px
    style F fill:#ffe6cc,stroke:#333,stroke-width:2px
```

### 2.1. 本地端應用程式

本地端應用程式使用 Python 的 **Tkinter** 函式庫建立，確保了良好的跨平台潛力與輕量級的特性。其內部模組化設計如下：

- **`ai_tutor_gui.py`**: 主應用程式，負責 GUI 的整體佈局、事件處理和整合其他模組。
- **`modules/`**:
    - `ocr_processor.py`: 封裝與 `dots.ocr` 服務的 API 互動邏輯。
    - `file_manager.py`: 處理檔案的儲存、智慧命名和元數據管理。
    - `cloud_uploader.py`: 負責與 Manus Web App 的 tRPC API 進行通訊，處理檔案上傳。
    - `service_checker.py`: 以背景執行緒非阻塞地檢查後端服務狀態。
    - `config_manager.py`: 管理應用的設定檔 `config.json`。
    - `logger.py`: 提供統一的日誌記錄功能。

### 2.2. 雲端系統

雲端系統基於現有的 Manus Web App 擴展，主要變更集中在後端 API 和資料庫層面。

- **tRPC API**: 新增 `knowledge-base-api.ts` 檔案，定義了 `knowledge.upload`, `knowledge.list`, `knowledge.getItem`, `knowledge.deleteItem` 等一系列 API 端點，專門服務於本地端 GUI 的需求。
- **資料庫 (TiDB)**: 對 `knowledge_base_pdfs` 表進行了擴展，新增了以下欄位以儲存更豐富的資訊：
    - `uploadSource`: 標記資料來源（`local_gui`, `web`, `api`）。
    - `uploadMetadata`: 以 JSON 格式儲存來自客戶端的元數據。
    - `hasVectorIndex`: 標記是否已為該文件建立向量索引。
    - `vectorIndexMetadata`: 儲存向量索引的相關元數據。

---

## 3. 安裝與使用指南

### 3.1. 本地端 GUI 應用程式

#### 環境需求

- **作業系統**: Windows 10/11
- **Python**: 3.8 或更高版本
- **網路**: 可正常連線至 `dots.ocr` 服務及 Manus Web App API

#### 安裝步驟

1.  **下載程式碼**: 將 `ai_tutor_gui/` 目錄完整下載或複製到您的電腦上。

2.  **安裝依賴套件**: 開啟命令提示字元（CMD）或 PowerShell，進入 `ai_tutor_gui` 目錄，然後執行以下指令：

    ```bash
    pip install -r requirements.txt
    ```

3.  **設定應用程式**: 在 `ai_tutor_gui` 目錄中，找到 `config.json` 檔案。首次啟動時，如果檔案不存在，系統會自動建立一個預設設定檔。您需要根據您的環境修改此檔案，特別是以下部分：

    ```json
    {
      "services": {
        "ocr_url": "http://localhost:8000",
        "qdrant_url": "http://localhost:6333",
        "enable_qdrant": false
      },
      "cloud": {
        "enable_upload": true,
        "api_endpoint": "https://YOUR_MANUS_APP/api/trpc",
        "api_key": "YOUR_API_KEY"
      }
    }
    ```

    - `services.ocr_url`: 確認 `dots.ocr` 服務的正確位址。
    - `cloud.api_endpoint`: 填寫您的 Manus Web App 的 tRPC API 端點路徑。
    - `cloud.api_key`: 填寫用於 API 認證的金鑰。

#### 啟動程式

直接雙擊 `start_gui.bat` 批次檔即可啟動應用程式。此腳本會自動檢查 Python 環境、安裝依賴並啟動主程式。

### 3.2. 雲端系統部署

#### 資料庫遷移

為了支援本地端 GUI 的功能，需要對現有資料庫進行結構變更。請將 `drizzle/migrations/add_local_upload_fields.sql` 腳本應用於您的 TiDB 資料庫。此腳本會對 `knowledge_base_pdfs` 表進行以下操作：

- 新增 `uploadSource`, `uploadMetadata`, `hasVectorIndex`, `vectorIndexMetadata` 四個欄位。
- 為新欄位建立索引以優化查詢效能。

#### 後端 API 部署

1.  **更新 Schema**: 將修改後的 `drizzle/schema.ts` 檔案部署到您的後端專案中，以使 Drizzle ORM 能夠識別新的資料庫欄位。

2.  **新增 API 檔案**: 將 `server/knowledge-base-api.ts` 檔案複製到您的後端專案的 `server/` 目錄下。

3.  **整合 tRPC 路由**: 修改 `server/routers.ts` 檔案，引入並註冊新的 API 端點。具體步驟如下：

    - **引入 API 處理函數**: 在檔案頂部添加 `import` 語句，引入 `knowledge-base-api.ts` 中定義的 schema 和 handler。
    - **註冊新路由**: 在 `knowledgeBase` router 中，添加 `upload`, `listItems`, `getItem`, `deleteItem` 等新的 procedure，將其對應到從 `knowledge-base-api.ts` 引入的 handler。

4.  **重新部署**: 完成程式碼修改後，重新編譯並部署您的 Manus Web App 後端服務。

---

## 4. 交付項目清單

以下是本次專案交付的完整檔案清單。

### 4.1. 本地端 GUI 程式

- `ai_tutor_gui/ai_tutor_gui.py`: GUI 主程式。
- `ai_tutor_gui/modules/logger.py`: 日誌模組。
- `ai_tutor_gui/modules/config_manager.py`: 設定管理模組。
- `ai_tutor_gui/modules/service_checker.py`: 服務檢查模組。
- `ai_tutor_gui/modules/ocr_processor.py`: OCR 處理模組。
- `ai_tutor_gui/modules/file_manager.py`: 檔案管理模組。
- `ai_tutor_gui/modules/cloud_uploader.py`: 雲端上傳模組。
- `ai_tutor_gui/requirements.txt`: Python 依賴清單。
- `ai_tutor_gui/start_gui.bat`: Windows 啟動腳本。
- `ai_tutor_gui/config.json.template`: 設定檔範本。

### 4.2. 雲端 API 與資料庫

- `server/knowledge-base-api.ts`: 新增的 tRPC API 端點定義與處理邏輯。
- `drizzle/migrations/add_local_upload_fields.sql`: 資料庫遷移腳本。
- `drizzle/schema.ts`: 更新後的資料庫 Drizzle schema 檔案（已包含新欄位）。
- `server/routers.ts`: 更新後的 tRPC 主路由檔案（已整合新 API）。

### 4.3. 專案文件

- `README.md`: 本說明文件。
- `docs/local_gui_cloud_integration_design.md`: 系統架構設計文件。
