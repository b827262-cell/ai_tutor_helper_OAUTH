# AI 課輔助教系統 - 部署指南

**作者：** Manus AI
**版本：** 1.0.0
**日期：** 2026-01-30

---

## 目錄

1. [部署概覽](#1-部署概覽)
2. [本地端 GUI 部署](#2-本地端-gui-部署)
3. [雲端系統部署](#3-雲端系統部署)
4. [測試與驗證](#4-測試與驗證)
5. [故障排除](#5-故障排除)
6. [維護與更新](#6-維護與更新)

---

## 1. 部署概覽

本系統由兩個主要部分組成，需要分別進行部署：

1. **本地端 GUI 應用程式**：部署在使用者的 Windows 電腦上，用於本地 OCR 處理和檔案管理。
2. **雲端 Manus Web App**：部署在雲端伺服器上，提供 API 服務和資料庫管理。

### 1.1. 部署前準備

在開始部署之前，請確保您已準備好以下環境和資訊：

| 項目 | 說明 | 檢查方法 |
| :--- | :--- | :--- |
| **Windows 電腦** | 用於運行本地端 GUI，需要 Windows 10/11 | 檢查系統資訊 |
| **Python 3.8+** | 本地端 GUI 的執行環境 | `python --version` |
| **dots.ocr 服務** | OCR 服務的 URL 和端口 | 瀏覽器訪問 `http://localhost:8000/health` |
| **Manus Web App** | 雲端應用的 API 端點和認證金鑰 | 聯絡系統管理員取得 |
| **資料庫存取權限** | TiDB 資料庫的連線資訊和管理權限 | 測試資料庫連線 |
| **GitHub 存取權限** | 用於下載和更新程式碼 | `gh auth status` |

---

## 2. 本地端 GUI 部署

### 2.1. 下載程式碼

使用 GitHub CLI 或直接從 GitHub 下載專案程式碼：

```bash
# 使用 GitHub CLI
gh repo clone iamflashon/ai_tutor_helper

# 或直接下載 ZIP 檔案並解壓縮
```

### 2.2. 安裝 Python 依賴

進入 `ai_tutor_gui` 目錄，安裝所需的 Python 套件：

```bash
cd ai_tutor_helper/ai_tutor_gui
pip install -r requirements.txt
```

**依賴套件清單：**

- `requests`: 用於 HTTP 請求
- `Pillow`: 圖片處理（可選）
- `python-dotenv`: 環境變數管理（可選）
- `cryptography`: API 金鑰加密（可選）
- `qdrant-client`: Qdrant 向量索引客戶端（可選）

### 2.3. 設定應用程式

建立或編輯 `config.json` 檔案，根據您的環境進行設定：

```json
{
  "services": {
    "ocr_url": "http://localhost:8000",
    "qdrant_url": "http://localhost:6333",
    "enable_qdrant": false
  },
  "cloud": {
    "enable_upload": true,
    "api_endpoint": "https://your-manus-app.com/api/trpc",
    "api_key": "your-api-key-here"
  },
  "output": {
    "default_dir": "output",
    "auto_naming": true,
    "save_metadata": true,
    "formats": {
      "text": true,
      "markdown": true,
      "json": false,
      "latex": false
    }
  },
  "logging": {
    "log_dir": "logs",
    "save_to_file": true,
    "show_debug": false
  },
  "gui": {
    "window_width": 900,
    "window_height": 700
  }
}
```

**重要設定項說明：**

- `services.ocr_url`: dots.ocr 服務的 URL，確保服務正在運行。
- `cloud.api_endpoint`: Manus Web App 的 tRPC API 端點，格式為 `https://域名/api/trpc`。
- `cloud.api_key`: 用於 API 認證的金鑰，請向系統管理員索取。
- `output.default_dir`: 本地檔案輸出目錄，可以是相對路徑或絕對路徑。

### 2.4. 啟動應用程式

雙擊 `start_gui.bat` 批次檔即可啟動應用程式。此腳本會自動執行以下步驟：

1. 檢查 Python 版本
2. 安裝或更新依賴套件
3. 檢查設定檔
4. 啟動 GUI 主程式

**手動啟動（用於除錯）：**

```bash
cd ai_tutor_helper/ai_tutor_gui
python ai_tutor_gui.py
```

### 2.5. 驗證安裝

啟動應用程式後，請執行以下檢查：

1. **服務狀態分頁**：檢查 `dots.ocr` 服務是否顯示為「正常」狀態。
2. **PDF 處理分頁**：選擇一個測試 PDF 檔案，嘗試進行 OCR 處理。
3. **雲端上傳分頁**：檢查是否能夠正常連線至 Manus Web App API。
4. **日誌區域**：查看是否有任何錯誤訊息。

---

## 3. 雲端系統部署

### 3.1. 資料庫遷移

#### 3.1.1. 連線至 TiDB 資料庫

使用您的資料庫管理工具（如 MySQL Workbench、DBeaver 或命令列）連線至 TiDB 資料庫。

```bash
mysql -h your-tidb-host -P 4000 -u your-username -p your-database
```

#### 3.1.2. 執行遷移腳本

執行 `drizzle/migrations/add_local_upload_fields.sql` 腳本，為 `knowledge_base_pdfs` 表新增欄位：

```sql
-- 複製腳本內容並執行
SOURCE /path/to/add_local_upload_fields.sql;

-- 或直接在 SQL 編輯器中貼上腳本內容並執行
```

#### 3.1.3. 驗證遷移結果

執行以下查詢，確認新欄位已成功新增：

```sql
DESCRIBE knowledge_base_pdfs;
```

您應該能看到以下新欄位：

- `uploadSource` (ENUM)
- `uploadMetadata` (TEXT)
- `hasVectorIndex` (TINYINT)
- `vectorIndexMetadata` (TEXT)

### 3.2. 後端程式碼部署

#### 3.2.1. 更新 Schema 檔案

將修改後的 `drizzle/schema.ts` 檔案複製到您的後端專案中，覆蓋原有檔案：

```bash
cp drizzle/schema.ts /path/to/your/backend/drizzle/schema.ts
```

#### 3.2.2. 新增 API 檔案

將 `server/knowledge-base-api.ts` 檔案複製到後端專案的 `server/` 目錄：

```bash
cp server/knowledge-base-api.ts /path/to/your/backend/server/knowledge-base-api.ts
```

#### 3.2.3. 更新 tRPC 路由

修改 `server/routers.ts` 檔案，整合新的 API 端點。具體步驟如下：

1. **引入新的 API 模組**：

   在 `routers.ts` 檔案頂部添加以下 import 語句：

   ```typescript
   import {
     uploadKnowledgeHandler,
     uploadKnowledgeInputSchema,
     listKnowledgeHandler,
     listKnowledgeInputSchema,
     getKnowledgeByIdHandler,
     getKnowledgeByIdInputSchema,
     deleteKnowledgeHandler,
     deleteKnowledgeInputSchema,
     searchKnowledgeHandler,
     searchKnowledgeInputSchema,
   } from "./knowledge-base-api";
   ```

2. **註冊新的 API 端點**：

   在 `knowledgeBase` router 中添加以下 procedure：

   ```typescript
   knowledgeBase: router({
     // ... 現有的 procedure ...

     // ==================== 本地端 GUI 上傳 API ====================
     upload: protectedProcedure
       .input(uploadKnowledgeInputSchema)
       .mutation(async ({ ctx, input }) => {
         return uploadKnowledgeHandler(input, ctx.user.id);
       }),

     listItems: protectedProcedure
       .input(listKnowledgeInputSchema)
       .query(async ({ ctx, input }) => {
         return listKnowledgeHandler(input);
       }),

     getItem: protectedProcedure
       .input(getKnowledgeByIdInputSchema)
       .query(async ({ ctx, input }) => {
         return getKnowledgeByIdHandler(input);
       }),

     deleteItem: protectedProcedure
       .input(deleteKnowledgeInputSchema)
       .mutation(async ({ ctx, input }) => {
         return deleteKnowledgeHandler(input, ctx.user.id);
       }),

     searchItems: protectedProcedure
       .input(searchKnowledgeInputSchema)
       .query(async ({ ctx, input }) => {
         return searchKnowledgeHandler(input);
       }),
   }),
   ```

#### 3.2.4. 編譯與部署

完成程式碼修改後，執行以下步驟重新編譯並部署：

```bash
# 進入後端專案目錄
cd /path/to/your/backend

# 安裝依賴（如果有新增）
pnpm install

# 編譯 TypeScript
pnpm build

# 重啟應用程式（根據您的部署方式）
pm2 restart your-app-name
# 或
docker-compose restart app
```

### 3.3. API 端點測試

使用 API 測試工具（如 Postman 或 curl）測試新增的 API 端點：

#### 測試上傳端點

```bash
curl -X POST https://your-manus-app.com/api/trpc/knowledgeBase.upload \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d '{
    "title": "測試文件",
    "type": "knowledge",
    "category": "測試",
    "fileName": "test.md",
    "extractedContent": "這是測試內容",
    "pageCount": 1
  }'
```

#### 測試列表端點

```bash
curl -X GET "https://your-manus-app.com/api/trpc/knowledgeBase.listItems?limit=10" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

---

## 4. 測試與驗證

### 4.1. 本地端 GUI 測試

#### 測試 OCR 處理

1. 啟動 GUI 應用程式
2. 切換到「PDF 處理」分頁
3. 選擇一個測試 PDF 檔案（建議使用小型檔案，如 1-2 頁）
4. 選擇輸出格式（建議選擇 Text 和 Markdown）
5. 點擊「開始處理」
6. 觀察進度條和日誌輸出
7. 檢查輸出目錄中是否生成了對應的檔案

**預期結果：**

- 進度條應顯示處理進度
- 日誌區域應顯示詳細的處理步驟
- 輸出目錄應包含 `.txt` 和 `.md` 檔案
- 如果啟用了元數據儲存，應有對應的 `.meta.json` 檔案

#### 測試雲端上傳

1. 在「PDF 處理」分頁完成 OCR 處理後
2. 切換到「雲端上傳」分頁
3. 點擊「瀏覽」選擇剛才生成的 `.md` 檔案
4. 填寫標題、類型和分類
5. 點擊「上傳到雲端」
6. 觀察上傳進度和狀態

**預期結果：**

- 上傳進度條應顯示進度
- 上傳成功後應顯示成功訊息和 PDF ID
- 日誌區域應記錄上傳過程

### 4.2. 雲端系統測試

#### 測試資料庫寫入

在 Manus Web App 後台或資料庫管理工具中，查詢 `knowledge_base_pdfs` 表：

```sql
SELECT id, title, type, category, uploadSource, uploadMetadata, createdAt
FROM knowledge_base_pdfs
WHERE uploadSource = 'local_gui'
ORDER BY createdAt DESC
LIMIT 10;
```

**預期結果：**

- 應能看到從本地端 GUI 上傳的記錄
- `uploadSource` 欄位應為 `local_gui`
- `uploadMetadata` 欄位應包含 JSON 格式的元數據

#### 測試 API 端點

使用 Postman 或 curl 測試各個 API 端點，確認其正常運作：

- `knowledge.upload`: 上傳新內容
- `knowledge.listItems`: 列出知識庫項目
- `knowledge.getItem`: 取得單一項目詳情
- `knowledge.deleteItem`: 刪除項目
- `knowledge.searchItems`: 搜尋知識庫

### 4.3. 整合測試

執行完整的端到端測試流程：

1. 在本地端 GUI 中處理一個 PDF 檔案
2. 將處理結果上傳至雲端
3. 在 Manus Web App 中查看上傳的內容
4. 測試 RAG 問答功能，確認新上傳的內容可被檢索

---

## 5. 故障排除

### 5.1. 本地端 GUI 問題

#### 問題：無法啟動 GUI

**可能原因：**

- Python 版本過低
- 缺少依賴套件
- Tkinter 未安裝

**解決方法：**

```bash
# 檢查 Python 版本
python --version

# 重新安裝依賴
pip install -r requirements.txt --force-reinstall

# 檢查 Tkinter（應該內建在 Python 中）
python -m tkinter
```

#### 問題：OCR 服務離線

**可能原因：**

- `dots.ocr` 服務未啟動
- 服務 URL 設定錯誤
- 防火牆阻擋連線

**解決方法：**

```bash
# 檢查服務狀態
curl http://localhost:8000/health

# 檢查 config.json 中的 ocr_url 設定
# 確認防火牆設定
```

#### 問題：上傳失敗

**可能原因：**

- API 端點設定錯誤
- API 金鑰無效
- 網路連線問題

**解決方法：**

1. 檢查 `config.json` 中的 `cloud.api_endpoint` 和 `cloud.api_key`
2. 測試 API 連線：

   ```bash
   curl https://your-manus-app.com/api/trpc/knowledgeBase.listItems \
     -H "Authorization: Bearer YOUR_API_KEY"
   ```

3. 查看 GUI 日誌區域的詳細錯誤訊息

### 5.2. 雲端系統問題

#### 問題：資料庫遷移失敗

**可能原因：**

- 資料庫權限不足
- SQL 語法錯誤
- 欄位名稱衝突

**解決方法：**

1. 確認資料庫使用者具有 ALTER TABLE 權限
2. 逐行執行遷移腳本，定位錯誤行
3. 檢查是否有欄位名稱衝突

#### 問題：API 端點無法存取

**可能原因：**

- 路由未正確註冊
- TypeScript 編譯錯誤
- 應用程式未重啟

**解決方法：**

```bash
# 檢查 TypeScript 編譯錯誤
pnpm build

# 查看應用程式日誌
pm2 logs your-app-name
# 或
docker-compose logs app

# 重啟應用程式
pm2 restart your-app-name
# 或
docker-compose restart app
```

#### 問題：上傳的資料無法在 Web 介面中顯示

**可能原因：**

- 前端未更新
- 快取問題
- 權限設定問題

**解決方法：**

1. 清除瀏覽器快取
2. 檢查使用者權限設定
3. 確認前端是否已更新以支援新的 `uploadSource` 欄位

---

## 6. 維護與更新

### 6.1. 本地端 GUI 更新

當有新版本的 GUI 應用程式時，執行以下步驟進行更新：

```bash
# 進入專案目錄
cd ai_tutor_helper

# 從 GitHub 拉取最新程式碼
git pull origin main

# 更新依賴套件
cd ai_tutor_gui
pip install -r requirements.txt --upgrade

# 重新啟動應用程式
python ai_tutor_gui.py
```

### 6.2. 雲端系統更新

#### 更新後端程式碼

```bash
# 進入後端專案目錄
cd /path/to/your/backend

# 從 GitHub 拉取最新程式碼
git pull origin main

# 安裝或更新依賴
pnpm install

# 重新編譯
pnpm build

# 重啟應用程式
pm2 restart your-app-name
```

#### 資料庫結構變更

如果新版本包含資料庫結構變更，請執行相應的遷移腳本：

```bash
# 查看待執行的遷移
pnpm db:migrate

# 執行遷移
pnpm db:push
```

### 6.3. 定期維護

建議定期執行以下維護任務：

| 任務 | 頻率 | 說明 |
| :--- | :--- | :--- |
| **日誌清理** | 每週 | 清理本地端 GUI 和雲端系統的舊日誌檔案 |
| **資料庫備份** | 每日 | 備份 TiDB 資料庫 |
| **依賴更新** | 每月 | 更新 Python 和 Node.js 依賴套件 |
| **安全性檢查** | 每月 | 檢查是否有安全性漏洞 |
| **效能監控** | 持續 | 監控 API 回應時間和資料庫查詢效能 |

### 6.4. 日誌管理

#### 本地端 GUI 日誌

日誌檔案位於 `ai_tutor_gui/logs/` 目錄下，建議定期清理：

```bash
# 刪除 30 天前的日誌
find ai_tutor_gui/logs -name "*.log" -mtime +30 -delete
```

#### 雲端系統日誌

根據您的部署方式，日誌可能位於不同位置：

```bash
# PM2 日誌
pm2 flush  # 清空日誌

# Docker 日誌
docker-compose logs --tail=100 app  # 查看最近 100 行
```

---

## 附錄：設定檔範本

### config.json 完整範本

```json
{
  "services": {
    "ocr_url": "http://localhost:8000",
    "qdrant_url": "http://localhost:6333",
    "enable_qdrant": false
  },
  "cloud": {
    "enable_upload": true,
    "api_endpoint": "https://your-manus-app.com/api/trpc",
    "api_key": "your-api-key-here"
  },
  "output": {
    "default_dir": "output",
    "auto_naming": true,
    "save_metadata": true,
    "formats": {
      "text": true,
      "markdown": true,
      "json": false,
      "latex": false
    }
  },
  "logging": {
    "log_dir": "logs",
    "save_to_file": true,
    "show_debug": false
  },
  "gui": {
    "window_width": 900,
    "window_height": 700
  }
}
```

---

**部署完成後，請確保所有測試通過，並記錄任何遇到的問題以供未來參考。**
