# 本地端 GUI 資料格式修正

**日期：** 2026-02-01  
**問題：** 本地端 GUI 上傳資料格式與雲端 API 不匹配  
**狀態：** ✅ 已修正並推送到 GitHub

---

## 🐛 問題原因

### 錯誤訊息

```
Invalid input: expected object, received undefined
```

### 根本原因

**本地端 GUI 發送的格式（舊格式）：**

```python
{
  "title": "114後中醫中國醫-國文",
  "type": "knowledge",
  "category": "中醫",
  "fileName": "114後中醫中國醫-國文.pdf",
  "extractedContent": "...",
  "pageCount": 10,
  "vectorIndexData": [
    {
      "chunk_id": 1,
      "text": "原文內容",
      "embedding": [0.1, 0.2, ...],
      "char_count": 1000,
      "metadata": {"page_number": 1}
    }
  ]
}
```

**雲端 API 期望的格式（新格式）：**

```typescript
{
  "apiKey": "abc123...",
  "documentId": "114後中醫中國醫-國文",
  "documentTitle": "114後中醫中國醫-國文",
  "documentType": "中醫",
  "embeddingModel": "paraphrase-multilingual-MiniLM-L12-v2",
  "chunks": [
    {
      "text": "原文內容",
      "embedding": [0.1, 0.2, ...],
      "index": 1,
      "metadata": {
        "page_number": 1,
        "char_count": 1000
      }
    }
  ]
}
```

**完全不匹配！**

---

## ✅ 解決方案

### 新增資料格式轉換函數

**位置：** `ai_tutor_gui/modules/cloud_uploader.py` 第 279-328 行

**功能：** 將本地端的舊格式轉換為雲端 API 的新格式

**程式碼：**

```python
def _convert_to_api_format(self, data: Dict) -> Dict:
    """轉換資料格式以符合雲端 API"""
    # 基本資訊
    api_data = {
        "apiKey": self.api_key,
        "documentId": data.get("fileName", "").replace(".pdf", ""),
        "documentTitle": data.get("title", ""),
        "documentType": data.get("category", "unknown"),
        "embeddingModel": "paraphrase-multilingual-MiniLM-L12-v2",
    }
    
    # 轉換向量索引資料
    chunks = []
    vector_index_data = data.get("vectorIndexData", [])
    
    if vector_index_data:
        for chunk_data in vector_index_data:
            chunk = {
                "text": chunk_data.get("text", ""),
                "embedding": chunk_data.get("embedding", []),
                "index": chunk_data.get("chunk_id", 0),
                "metadata": {
                    "page_number": chunk_data.get("metadata", {}).get("page_number"),
                    "char_count": chunk_data.get("char_count"),
                }
            }
            chunks.append(chunk)
    
    api_data["chunks"] = chunks
    
    return api_data
```

### 修改上傳邏輯

**修改：** `_upload_direct` 方法

**變更：**

```python
# 修改前
response = requests.post(
    f"{self.api_endpoint}/knowledge.upload",
    json=data,  # 直接發送原始資料
    ...
)

# 修改後
api_data = self._convert_to_api_format(data)  # 先轉換格式
response = requests.post(
    f"{self.api_endpoint}/knowledge.upload",
    json=api_data,  # 發送轉換後的資料
    ...
)
```

### 移除 Authorization Header

**原因：** API 金鑰已經包含在 request body 中，不需要在 header 重複

**修改：** `_get_headers` 方法

```python
# 修改前
def _get_headers(self) -> Dict[str, str]:
    return {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {self.api_key}",  # 移除
        "User-Agent": "AITutorGUI/1.0"
    }

# 修改後
def _get_headers(self) -> Dict[str, str]:
    return {
        "Content-Type": "application/json",
        "User-Agent": "AITutorGUI/1.0"
    }
```

---

## 📊 資料格式對照表

| 欄位 | 本地端（舊） | 雲端 API（新） | 轉換邏輯 |
|------|-------------|---------------|---------|
| API 金鑰 | - | `apiKey` | 從 `self.api_key` |
| 文檔 ID | `fileName` | `documentId` | 移除 `.pdf` 副檔名 |
| 文檔標題 | `title` | `documentTitle` | 直接對應 |
| 文檔類型 | `category` | `documentType` | 直接對應 |
| 模型名稱 | - | `embeddingModel` | 固定值 |
| 分塊陣列 | `vectorIndexData` | `chunks` | 轉換格式 |
| 分塊 ID | `chunk_id` | `index` | 直接對應 |
| 分塊文字 | `text` | `text` | 直接對應 |
| 向量 | `embedding` | `embedding` | 直接對應 |
| 元數據 | `metadata`, `char_count` | `metadata` | 合併為物件 |

---

## 🚀 部署步驟

### 1. 已完成：推送到 GitHub ✅

```bash
git push origin main
```

**Commit：**
```
1e86e90 - fix: 修正本地端 GUI 上傳資料格式以符合雲端 API
```

### 2. 更新本地端 GUI

**選項 A：重新打包 GUI**

```bash
cd /path/to/ai_tutor_helper/ai_tutor_gui
python build_exe.py
```

**選項 B：直接替換 Python 檔案**

1. 找到本地端 GUI 的安裝目錄
2. 替換 `modules/cloud_uploader.py`
3. 重啟 GUI

### 3. 測試上傳

1. 開啟本地端 GUI
2. 選擇 PDF 檔案
3. 勾選「☑ 啟用向量索引」
4. 點擊「開始批次處理」

---

## ✅ 預期結果

### 成功的標誌

```
[INFO] 開始批次處理...
[INFO] 已啟用向量索引功能
[INFO] ✓ 成功: 114後中醫中國醫-國文.pdf
[INFO] 批次處理完成！
```

### 雲端日誌

```
[Upload] Generating embedding for chunk 0...
[Upload] Generating embedding for chunk 1...
...
Successfully uploaded 50 chunks
```

---

## 🔧 故障排除

### 問題 1：仍然出現格式錯誤

**原因：** 本地端 GUI 未更新

**解決：**
1. 確認 `cloud_uploader.py` 已更新
2. 重啟 GUI
3. 清除快取

### 問題 2：chunks 陣列為空

**原因：** 未啟用向量索引

**解決：**
1. 在 GUI 中勾選「☑ 啟用向量索引」
2. 確認 `vectorIndexData` 有資料

### 問題 3：embedding 格式錯誤

**原因：** embedding 可能是字串而非陣列

**解決：**
- 檢查 `vector_indexer.py` 的輸出格式
- 確保 embedding 是 `list` 類型

---

## 📝 相關檔案

### 修改的檔案

- `ai_tutor_gui/modules/cloud_uploader.py` - 資料格式轉換

### 相關檔案（未修改）

- `ai_tutor_gui/modules/batch_processor.py` - 準備上傳資料
- `ai_tutor_gui/modules/vector_indexer.py` - 生成向量索引
- `server/routers.ts` - 雲端 API

---

## 🎯 測試清單

- [ ] 更新本地端 GUI
- [ ] 生成 API 金鑰
- [ ] 設定 API 端點和金鑰
- [ ] 啟用向量索引
- [ ] 上傳測試檔案
- [ ] 檢查雲端日誌
- [ ] 驗證向量搜尋

---

## 🎉 總結

**資料格式問題已修復！**

- ✅ 新增資料格式轉換函數
- ✅ 修改上傳邏輯
- ✅ 移除重複的 Authorization header
- ✅ 已推送到 GitHub

**現在本地端 GUI 應該可以成功上傳了！**

**請更新本地端 GUI 並重新測試。** 🚀

---

**如果仍有問題，請提供完整的錯誤訊息和日誌。**
