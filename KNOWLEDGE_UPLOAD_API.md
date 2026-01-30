# 知識庫上傳 API 使用說明

## 概述

本文件說明如何從本地端 GUI 上傳 OCR 識別結果到雲端知識庫系統。

---

## API 端點

### `knowledge.uploadDocument`

上傳文件到知識庫（支援 Markdown、JSON、Text、LaTeX 格式）

**權限**: 需要登入（任何用戶都可以上傳）

**輸入參數**:

```typescript
{
  title: string;          // 文件標題
  content: string;        // 文件內容
  format: "text" | "markdown" | "json" | "latex";  // 格式
  category: string;       // 分類（例如：法律、會計、數理）
  subject?: string;       // 細分科目（例如：民法、刑法）
  metadata?: Record<string, any>;  // 元數據（可選）
}
```

**輸出**:

```typescript
{
  success: true;
  pdfId: number;         // 知識庫記錄 ID
  fileUrl: string;       // S3 檔案 URL
}
```

---

## 使用範例

### Python 範例（本地端 GUI）

```python
import requests
import json

# API 設定
API_URL = "https://your-app.manus.space/api/trpc"
AUTH_TOKEN = "your-jwt-token"  # 從登入後獲取

# 準備上傳資料
data = {
    "title": "民法總則講義",
    "content": "# 民法總則\n\n## 第一章 法例\n\n...",
    "format": "markdown",
    "category": "法律",
    "subject": "民法",
    "metadata": {
        "sourceFile": "lecture.pdf",
        "pageCount": 50,
        "processingTime": 120.5,
        "ocrFormat": "markdown",
        "timestamp": "2026-01-30T08:00:00Z"
    }
}

# 發送請求
response = requests.post(
    f"{API_URL}/knowledgeBase.uploadDocument",
    headers={
        "Content-Type": "application/json",
        "Cookie": f"manus_session={AUTH_TOKEN}"
    },
    json=data
)

# 處理回應
if response.status_code == 200:
    result = response.json()
    print(f"上傳成功！ID: {result['pdfId']}")
    print(f"檔案 URL: {result['fileUrl']}")
else:
    print(f"上傳失敗: {response.text}")
```

### JavaScript 範例

```javascript
// 使用 tRPC 客戶端
const result = await trpc.knowledgeBase.uploadDocument.mutate({
  title: "會計學原理",
  content: "# 會計學原理\n\n## 第一章 會計基本概念\n\n...",
  format: "markdown",
  category: "會計",
  subject: "會計學",
  metadata: {
    sourceFile: "accounting.pdf",
    pageCount: 30,
  }
});

console.log("上傳成功！", result);
```

---

## 元數據建議

建議在 `metadata` 中包含以下資訊：

```json
{
  "sourceFile": "original_filename.pdf",  // 原始檔名
  "pageCount": 50,                        // 頁數
  "processingTime": 120.5,                // 處理時間（秒）
  "ocrFormat": "markdown",                // OCR 格式
  "timestamp": "2026-01-30T08:00:00Z",    // 處理時間戳
  "ocrEngine": "dots.ocr",                // OCR 引擎
  "modelVersion": "GOT-OCR2.0"            // 模型版本
}
```

---

## 格式說明

### Markdown（推薦）

適合：
- 保留文件結構
- 包含標題、段落、列表
- 適合 RAG 問答

範例：
```markdown
# 標題

## 子標題

內容段落...

- 列表項目 1
- 列表項目 2
```

### JSON

適合：
- 結構化數據
- 考題和答案
- 需要程式處理的內容

範例：
```json
{
  "title": "考題集",
  "questions": [
    {
      "id": 1,
      "text": "問題內容",
      "answer": "答案"
    }
  ]
}
```

### Text

適合：
- 純文字內容
- 簡單文件

### LaTeX

適合：
- 包含數學公式的文件
- 學術論文

---

## 認證方式

### 方法 1: Cookie（推薦）

```python
headers = {
    "Cookie": f"manus_session={jwt_token}"
}
```

### 方法 2: 從瀏覽器獲取 Token

1. 在 Web 應用中登入
2. 打開開發者工具 → Application → Cookies
3. 複製 `manus_session` 的值
4. 在本地端 GUI 中使用

---

## 錯誤處理

### 常見錯誤

| 錯誤碼 | 說明 | 解決方案 |
|--------|------|----------|
| 401 | 未登入 | 檢查 JWT token 是否有效 |
| 400 | 參數錯誤 | 檢查輸入參數格式 |
| 500 | 伺服器錯誤 | 查看伺服器日誌 |

### Python 錯誤處理範例

```python
try:
    response = requests.post(...)
    response.raise_for_status()
    result = response.json()
    print(f"上傳成功！ID: {result['pdfId']}")
except requests.exceptions.HTTPError as e:
    print(f"HTTP 錯誤: {e}")
except requests.exceptions.ConnectionError:
    print("連線錯誤，請檢查網路")
except Exception as e:
    print(f"未知錯誤: {e}")
```

---

## 測試端點

### 使用 curl 測試

```bash
curl -X POST https://your-app.manus.space/api/trpc/knowledgeBase.uploadDocument \
  -H "Content-Type: application/json" \
  -H "Cookie: manus_session=YOUR_TOKEN" \
  -d '{
    "title": "測試文件",
    "content": "# 測試\n\n這是測試內容",
    "format": "markdown",
    "category": "測試",
    "metadata": {
      "test": true
    }
  }'
```

---

## 整合到本地端 GUI

### 建議流程

1. **OCR 識別完成後**
   - 取得識別結果（Markdown/JSON/Text）
   - 準備元數據

2. **檢查登入狀態**
   - 確認有有效的 JWT token
   - 如果沒有，引導用戶登入

3. **上傳到雲端**
   - 調用 `uploadDocument` API
   - 顯示上傳進度

4. **處理結果**
   - 成功：顯示成功訊息和檔案 URL
   - 失敗：顯示錯誤訊息和重試選項

### GUI 介面建議

```
┌─────────────────────────────────────┐
│  OCR 識別完成                        │
├─────────────────────────────────────┤
│  ✓ 識別結果已保存到本地               │
│  ✓ 格式：Markdown                    │
│  ✓ 頁數：50 頁                       │
│                                     │
│  [ ] 上傳到雲端知識庫                 │
│                                     │
│  分類：[法律 ▼]                      │
│  科目：[民法 ▼]                      │
│                                     │
│  [取消]  [上傳]                      │
└─────────────────────────────────────┘
```

---

## 後續開發

### 已實作
- ✅ `uploadDocument` API
- ✅ 支援多格式（Markdown、JSON、Text、LaTeX）
- ✅ 元數據儲存
- ✅ S3 檔案儲存

### 待實作（可選）
- ⏳ 向量索引自動建立
- ⏳ RAG 問答整合
- ⏳ 批次上傳
- ⏳ 上傳進度追蹤

---

## 聯絡支援

如有問題，請：
1. 查看 API 回應錯誤訊息
2. 檢查伺服器日誌
3. 確認網路連線和認證狀態

---

**更新日期**: 2026-01-30  
**API 版本**: 1.0
