# AI 課輔助教系統 - 快速開始指南

**版本：** 1.1.0
**更新日期：** 2026-01-30

---

## 🚀 5 分鐘快速上手

本指南將幫助您在 5 分鐘內啟動並運行 AI 課輔助教系統。

---

## 📋 前置需求

### 本地端（Windows）

- ✅ Windows 10/11
- ✅ Python 3.8 或更高版本
- ✅ dots.ocr 服務（可選，用於 OCR 處理）

### 雲端（伺服器）

- ✅ Node.js 22+
- ✅ TiDB/MySQL 資料庫
- ✅ Manus Web App 後端環境

---

## 🎯 本地端 GUI 快速啟動

### 步驟 1：下載程式碼

```bash
# 使用 Git 下載
git clone https://github.com/iamflashon/ai_tutor_helper.git

# 或直接下載 ZIP 檔案並解壓縮
```

### 步驟 2：進入 GUI 目錄

```bash
cd ai_tutor_helper/ai_tutor_gui
```

### 步驟 3：安裝依賴

```bash
pip install -r requirements.txt
```

**依賴套件清單：**
- `requests` - HTTP 請求
- 其他套件會自動安裝

### 步驟 4：設定應用程式

編輯 `config.json` 檔案（或使用 `config.json.template` 作為範本）：

```json
{
  "services": {
    "ocr_url": "http://localhost:8000",
    "enable_qdrant": false
  },
  "cloud": {
    "enable_upload": true,
    "api_endpoint": "https://your-app.com/api/trpc",
    "api_key": "your-api-key"
  },
  "embedding": {
    "provider": "openai",
    "model": "text-embedding-3-small",
    "api_key": "sk-YOUR_OPENAI_API_KEY",
    "api_base": "https://api.openai.com/v1"
  },
  "output": {
    "default_dir": "output",
    "auto_naming": true
  }
}
```

**重要設定：**
- `services.ocr_url`: dots.ocr 服務位址
- `cloud.api_endpoint`: Manus Web App API 端點
- `cloud.api_key`: API 認證金鑰
- `embedding.api_key`: **（新）** OpenAI API 金鑰（用於向量索引）

### 步驟 5：啟動應用程式

**方法 1：使用批次檔（推薦）**

雙擊 `start_gui.bat` 即可啟動。

**方法 2：使用命令列**

```bash
python ai_tutor_gui.py
```

### 步驟 6：開始使用

1. **檢查服務狀態**
   - 切換到「服務狀態」分頁
   - 查看 dots.ocr 服務是否正常

2. **處理 PDF**
   - 切換到「PDF 處理」分頁
   - 點擊「瀏覽」選擇 PDF 檔案
   - 選擇輸出格式（Text, Markdown, JSON, LaTeX）
   - 點擊「開始處理」

3. **上傳到雲端（含向量索引）**
   - 切換到「雲端上傳」分頁
   - 選擇處理後的檔案
   - 填寫標題和分類
   - **（新）** 勾選「☑ 建立向量索引」
   - **（新）** 調整參數（Embedding 模型、Chunk Size、Overlap）
   - 點擊「上傳到雲端」

---

## ☁️ 雲端系統快速部署

### 步驟 1：執行資料庫遷移

連線到您的 TiDB/MySQL 資料庫：

```bash
mysql -h your-host -u your-user -p your-database
```

執行遷移腳本：

```sql
SOURCE drizzle/migrations/add_local_upload_fields.sql;
```

驗證新欄位：

```sql
DESCRIBE knowledge_base_pdfs;
```

您應該看到以下新欄位：
- `uploadSource`
- `uploadMetadata`
- `hasVectorIndex`
- `vectorIndexMetadata`

### 步驟 2：部署後端程式碼

#### 2.1 更新 Schema

```bash
cp drizzle/schema.ts /path/to/your/backend/drizzle/schema.ts
```

#### 2.2 新增 API 檔案

```bash
cp server/knowledge-base-api.ts /path/to/your/backend/server/
```

#### 2.3 更新路由

在 `server/routers.ts` 中添加：

```typescript
import {
  uploadKnowledgeHandler,
  uploadKnowledgeInputSchema,
  // ... 其他 imports
} from "./knowledge-base-api";

// 在 knowledgeBase router 中添加
knowledgeBase: router({
  // ... 現有的 procedures ...
  
  upload: protectedProcedure
    .input(uploadKnowledgeInputSchema)
    .mutation(async ({ ctx, input }) => {
      return uploadKnowledgeHandler(input, ctx.user.id);
    }),
  
  // ... 其他新的 procedures ...
}),
```

### 步驟 3：重新部署

```bash
cd /path/to/your/backend
pnpm install
pnpm build
pm2 restart your-app
```

### 步驟 4：測試 API

使用 curl 測試上傳端點：

```bash
curl -X POST https://your-app.com/api/trpc/knowledgeBase.upload \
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

---

## 🎓 使用範例

### 範例 1：處理單個 PDF 檔案

1. 啟動 GUI 應用程式
2. 選擇 PDF 檔案：`example.pdf`
3. 選擇輸出格式：Text + Markdown
4. 點擊「開始處理」
5. 等待處理完成
6. 查看輸出目錄中的結果檔案

**預期輸出：**
- `example.txt` - 純文字版本
- `example.md` - Markdown 版本
- `example.meta.json` - 元數據檔案

### 範例 2：上傳到雲端知識庫（含向量索引）

1. 在「PDF 處理」分頁完成 OCR 處理
2. 切換到「雲端上傳」分頁
3. 選擇剛才生成的 `example.md` 檔案
4. 填寫資訊：
   - 標題：「範例文件」
   - 類型：「knowledge」
   - 分類：「教學資料」
5. **（新）** 勾選「☑ 建立向量索引」
6. **（新）** 保持預設參數（Embedding 模型：text-embedding-3-small，Chunk Size：1000，Overlap：200）
7. 點擊「上傳到雲端」
8. 等待處理完成（會顯示「正在建立向量索引...」和「正在上傳到雲端...」）
9. 記下返回的 PDF ID

**預期結果：**
- 上傳成功訊息
- PDF ID（如：123）
- 向量索引已建立（`hasVectorIndex = true`）
- 可在 Manus Web App 中查看和使用 RAG 問答

### 範例 3：批次處理多個檔案

1. 將多個 PDF 檔案放在同一目錄
2. 對每個檔案重複「範例 1」的步驟
3. 使用「雲端上傳」分頁批次上傳所有結果

---

## 🔧 常見問題

### Q1: GUI 無法啟動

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

# 測試 Tkinter
python -m tkinter
```

### Q2: OCR 服務離線

**可能原因：**
- dots.ocr 服務未啟動
- URL 設定錯誤

**解決方法：**
```bash
# 測試服務連線
curl http://localhost:8000/health

# 檢查 config.json 中的 ocr_url 設定
```

### Q3: 上傳失敗

**可能原因：**
- API 金鑰無效
- 網路連線問題
- API 端點錯誤

**解決方法：**
1. 檢查 `config.json` 中的 `cloud.api_key`
2. 測試 API 連線：
   ```bash
   curl https://your-app.com/api/trpc/knowledgeBase.listItems \
     -H "Authorization: Bearer YOUR_API_KEY"
   ```
3. 查看 GUI 日誌區域的詳細錯誤訊息

### Q4: 處理速度慢

**可能原因：**
- PDF 檔案過大
- OCR 服務負載高
- 網路速度慢

**建議：**
- 使用較小的 PDF 檔案（< 10MB）
- 分批處理大量檔案
- 檢查 OCR 服務狀態

---

## 📚 進階功能

### 自動命名

啟用自動命名功能後，系統會根據文件內容自動產生有意義的檔名。

**設定：**
```json
{
  "output": {
    "auto_naming": true
  }
}
```

### 元數據保存

啟用元數據保存後，系統會為每個處理的檔案生成 `.meta.json` 檔案，包含：

- 來源檔案路徑
- 處理時間
- 頁數
- OCR 引擎資訊
- 輸出格式

**設定：**
```json
{
  "output": {
    "save_metadata": true
  }
}
```

### 向量索引（實驗性功能）

如果您有 Qdrant 服務，可以啟用向量索引功能：

**設定：**
```json
{
  "services": {
    "enable_qdrant": true,
    "qdrant_url": "http://localhost:6333"
  }
}
```

---

## 🎯 下一步

1. **閱讀完整文件**
   - [README.md](README.md) - 專案概覽
   - [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) - 詳細部署指南
   - [TEST_REPORT.md](TEST_REPORT.md) - 測試報告

2. **探索進階功能**
   - 自訂 OCR 參數
   - 批次處理腳本
   - API 整合

3. **參與開發**
   - 提交 Issue 報告 bug
   - 提交 Pull Request 貢獻程式碼
   - 分享使用經驗

---

## 💡 提示

- 💾 **定期備份**：定期備份輸出目錄和日誌檔案
- 🔒 **保護 API 金鑰**：不要將 `config.json` 提交到公開的 Git 倉庫
- 📊 **監控日誌**：定期查看日誌檔案以發現潛在問題
- 🔄 **保持更新**：定期從 GitHub 拉取最新版本

---

## 📞 支援

如有任何問題，請：

1. 查看 [FAQ](DEPLOYMENT_GUIDE.md#5-故障排除)
2. 查看 [測試報告](TEST_REPORT.md)
3. 提交 [GitHub Issue](https://github.com/iamflashon/ai_tutor_helper/issues)

---

**祝您使用愉快！** 🎉
