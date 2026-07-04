# AI 課輔助教系統 - 專案檔案清單

## 本地端 GUI 程式

### 主程式
- `ai_tutor_gui/ai_tutor_gui.py` - GUI 主應用程式

### 核心模組
- `ai_tutor_gui/modules/logger.py` - 日誌系統模組
- `ai_tutor_gui/modules/config_manager.py` - 設定管理模組
- `ai_tutor_gui/modules/service_checker.py` - 服務檢查模組
- `ai_tutor_gui/modules/ocr_processor.py` - OCR 處理模組
- `ai_tutor_gui/modules/file_manager.py` - 檔案管理模組
- `ai_tutor_gui/modules/cloud_uploader.py` - 雲端上傳模組

### 設定與啟動
- `ai_tutor_gui/requirements.txt` - Python 依賴清單
- `ai_tutor_gui/start_gui.bat` - Windows 啟動腳本
- `ai_tutor_gui/config.json.template` - 設定檔範本

## 雲端 API 與資料庫

### API 端點
- `server/knowledge-base-api.ts` - 知識庫 API 端點定義與處理邏輯

### 資料庫
- `drizzle/migrations/add_local_upload_fields.sql` - 資料庫遷移腳本
- `drizzle/schema.ts` - 更新後的 Drizzle schema（已包含新欄位）

### 路由整合
- `server/routers.ts` - 更新後的 tRPC 主路由檔案（已整合新 API）

## 專案文件

### 主要文件
- `README.md` - 專案說明文件
- `DEPLOYMENT_GUIDE.md` - 部署指南
- `PROJECT_FILES.md` - 本檔案清單

### 設計文件
- `docs/local_gui_cloud_integration_design.md` - 系統架構設計文件

## 目錄結構

```
ai_tutor_helper/
├── ai_tutor_gui/                    # 本地端 GUI 應用程式
│   ├── modules/                     # 核心模組
│   │   ├── logger.py
│   │   ├── config_manager.py
│   │   ├── service_checker.py
│   │   ├── ocr_processor.py
│   │   ├── file_manager.py
│   │   └── cloud_uploader.py
│   ├── ai_tutor_gui.py              # 主程式
│   ├── requirements.txt             # Python 依賴
│   ├── start_gui.bat                # 啟動腳本
│   └── config.json.template         # 設定範本
│
├── server/                          # 雲端後端
│   ├── knowledge-base-api.ts        # 新增 API 端點
│   └── routers.ts                   # 更新後的路由
│
├── drizzle/                         # 資料庫
│   ├── schema.ts                    # 更新後的 schema
│   └── migrations/
│       └── add_local_upload_fields.sql
│
├── docs/                            # 文件
│   └── local_gui_cloud_integration_design.md
│
├── README.md                        # 專案說明
├── DEPLOYMENT_GUIDE.md              # 部署指南
└── PROJECT_FILES.md                 # 本檔案清單
```

## 檔案統計

- **本地端 GUI**: 9 個檔案
- **雲端系統**: 3 個檔案
- **文件**: 4 個檔案
- **總計**: 16 個核心檔案

## 版本資訊

- **版本**: 1.0.0
- **建立日期**: 2026-01-30
- **作者**: Manus AI
