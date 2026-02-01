# 批次處理器增強功能指南

## 📋 概述

本指南說明如何使用批次處理器的新增功能：**JSON 中間檔案保存**和**多格式匯出**。這些功能完全向後相容，不會影響現有的批次處理流程。

## ✨ 新功能

### 1. JSON 中間檔案保存

**用途**：將 OCR 處理結果保存為 JSON 格式，作為中間檔案供後續處理使用。

**優勢**：
- ✅ 保留完整的 OCR 結果（包括元資料、頁面資訊、信心度等）
- ✅ 可重複使用，無需重新執行 OCR
- ✅ 支援手動修正後再轉換為其他格式
- ✅ 便於調試和分析

### 2. 多格式匯出

**用途**：從 JSON 中間檔案自動轉換為多種格式。

**支援格式**：
- **Markdown** (`.md`)：適合閱讀和編輯
- **LaTeX** (`.tex`)：適合學術論文和數學公式
- **Word** (`.docx`)：適合辦公室文件
- **Text** (`.txt`)：純文字格式

**優勢**：
- ✅ 一次 OCR，多次轉換
- ✅ 保留特殊符號和格式
- ✅ 比直接從 PDF 轉換更準確
- ✅ 可調整轉換參數重新生成

## 🚀 使用方法

### 基本用法（不使用新功能）

```python
from ai_tutor_gui.modules.batch_processor_enhanced import BatchProcessor, BatchConfig

# 創建批次處理器
processor = BatchProcessor(
    ocr_processor=ocr_processor,
    file_manager=file_manager
)

# 設定配置（使用預設值，新功能關閉）
config = BatchConfig(
    output_format="markdown",
    enable_vector_index=True,
    enable_cloud_upload=True
)
processor.set_config(config)

# 添加檔案並處理
processor.add_files(["file1.pdf", "file2.pdf"])
processor.start_processing()
```

**結果**：與原有功能完全相同，不會產生額外的檔案。

### 啟用 JSON 保存

```python
# 設定配置（啟用 JSON 保存）
config = BatchConfig(
    output_format="markdown",
    save_json_intermediate=True,  # 啟用 JSON 保存
    json_output_dir="output/json"  # 指定 JSON 輸出目錄（可選）
)
processor.set_config(config)
```

**結果**：
- 主輸出檔案：`output/file1.md`
- JSON 檔案：`output/json/file1.json`

### 啟用多格式匯出

```python
# 設定配置（啟用格式匯出）
config = BatchConfig(
    output_format="markdown",
    export_additional_formats=["latex", "word", "text"],  # 匯出格式
    export_output_dir="output/exports"  # 指定匯出目錄（可選）
)
processor.set_config(config)

# 需要提供格式轉換器
from ai_tutor_gui.modules.format_converter import FormatConverter
processor = BatchProcessor(
    ocr_processor=ocr_processor,
    file_manager=file_manager,
    format_converter=FormatConverter()  # 添加格式轉換器
)
```

**結果**：
- 主輸出檔案：`output/file1.md`
- LaTeX 檔案：`output/exports/file1_from_json.tex`
- Word 檔案：`output/exports/file1_from_json.docx`
- Text 檔案：`output/exports/file1_from_json.txt`

### 啟用所有功能

```python
# 設定配置（啟用所有功能）
config = BatchConfig(
    output_format="markdown",
    enable_vector_index=True,
    enable_cloud_upload=True,
    save_json_intermediate=True,  # 新功能
    export_additional_formats=["latex", "word"],  # 新功能
    json_output_dir="output/json",
    export_output_dir="output/exports"
)
processor.set_config(config)
```

**結果**：
- 主輸出檔案：`output/file1.md`
- JSON 檔案：`output/json/file1.json`
- LaTeX 檔案：`output/exports/file1_from_json.tex`
- Word 檔案：`output/exports/file1_from_json.docx`
- 向量索引：已建立
- 雲端上傳：已完成

## 📊 配置選項

### BatchConfig 參數

#### 現有參數（完全不變）

| 參數 | 類型 | 預設值 | 說明 |
|------|------|--------|------|
| `output_format` | str | `"markdown"` | 主輸出格式 |
| `enable_vector_index` | bool | `False` | 是否建立向量索引 |
| `enable_cloud_upload` | bool | `False` | 是否上傳到雲端 |
| `auto_extract_title` | bool | `True` | 是否自動提取標題 |

#### 新增參數（預設關閉）

| 參數 | 類型 | 預設值 | 說明 |
|------|------|--------|------|
| `save_json_intermediate` | bool | `False` | 是否保存 JSON 中間檔案 |
| `export_additional_formats` | List[str] | `[]` | 額外匯出的格式列表 |
| `json_output_dir` | str | `""` | JSON 輸出目錄（空則使用預設） |
| `export_output_dir` | str | `""` | 匯出檔案輸出目錄（空則使用預設） |

## 🔍 檔案結構

### JSON 檔案結構

```json
{
  "success": true,
  "results": {
    "text": "完整的文字內容",
    "markdown": "# Markdown 格式內容",
    "json": "{...}"
  },
  "metadata": {
    "total_pages": 10,
    "processing_time": 5.2
  },
  "pages": [
    {
      "page_number": 1,
      "text": "第一頁內容",
      "confidence": 0.95
    }
  ]
}
```

### 匯出檔案命名規則

- **JSON 檔案**：`{原檔名}.json`
- **匯出檔案**：`{原檔名}_from_json.{格式}`

例如：
- 原檔案：`test.pdf`
- JSON：`test.json`
- LaTeX：`test_from_json.tex`
- Word：`test_from_json.docx`

## 🧪 測試

### 執行測試腳本

```bash
cd /home/ubuntu/ai_tutor_helper
python3 test_batch_processor_enhanced.py
```

### 測試內容

1. **向後相容性測試**：驗證現有功能不受影響
2. **JSON 保存測試**：驗證 JSON 檔案正確保存
3. **格式匯出測試**：驗證多格式匯出功能
4. **組合測試**：驗證所有功能可以組合使用

### 預期結果

```
✅ 所有測試通過！
總結:
  ✅ 現有功能不受影響（向後相容）
  ✅ JSON 保存功能正常
  ✅ 格式匯出功能正常
  ✅ 所有功能可以組合使用
```

## 📦 依賴套件

### 必需套件

- Python 3.7+
- 現有的 OCR 處理器模組

### 可選套件

- `python-docx`：用於 Word 格式匯出
  ```bash
  pip install python-docx
  ```

## ⚠️ 注意事項

### 1. 向後相容性

- ✅ 所有新功能預設關閉
- ✅ 不修改任何現有參數的預設值
- ✅ 新功能失敗不影響主流程

### 2. 錯誤處理

- JSON 保存失敗：記錄警告，繼續處理
- 格式匯出失敗：記錄警告，繼續處理
- 主流程錯誤：正常報錯並停止

### 3. 效能影響

- JSON 保存：幾乎無影響（< 0.1 秒）
- 格式匯出：每種格式約 0.5-2 秒
- 建議：批次處理時謹慎選擇匯出格式

## 🎯 使用場景

### 場景 1：批次處理大量 PDF

```python
config = BatchConfig(
    output_format="markdown",
    save_json_intermediate=True,  # 保存 JSON 供後續使用
    enable_vector_index=True,
    enable_cloud_upload=True
)
```

**優勢**：JSON 檔案可供後續調整參數重新轉換，無需重新 OCR。

### 場景 2：多格式輸出

```python
config = BatchConfig(
    output_format="markdown",
    export_additional_formats=["latex", "word"],  # 同時輸出多種格式
)
```

**優勢**：一次處理，獲得多種格式的檔案。

### 場景 3：調試和分析

```python
config = BatchConfig(
    output_format="markdown",
    save_json_intermediate=True,  # 保存完整的 OCR 結果
    json_output_dir="debug/json"
)
```

**優勢**：可以檢查 OCR 的詳細結果，包括信心度、元資料等。

## 🔧 故障排除

### 問題 1：Word 匯出失敗

**錯誤訊息**：`需要安裝 python-docx 套件`

**解決方法**：
```bash
pip install python-docx
```

### 問題 2：JSON 檔案未生成

**可能原因**：
1. `save_json_intermediate` 未設為 `True`
2. 輸出目錄沒有寫入權限

**解決方法**：
1. 檢查配置
2. 檢查目錄權限

### 問題 3：格式匯出失敗

**可能原因**：
1. `format_converter` 未初始化
2. OCR 結果中沒有 JSON 資料

**解決方法**：
1. 確保創建 `FormatConverter` 實例
2. 檢查 OCR 處理器是否輸出 JSON 格式

## 📝 更新日誌

### v2.0.0 (2026-02-01)

**新增功能**：
- ✨ JSON 中間檔案保存
- ✨ 多格式匯出（Markdown, LaTeX, Word, Text）
- ✨ 格式轉換器模組

**改進**：
- ✅ 完全向後相容
- ✅ 錯誤處理增強
- ✅ 完整的測試覆蓋

## 🤝 貢獻

如需報告問題或建議新功能，請聯繫開發團隊。

## 📄 授權

與主專案相同。
