# 考選部考古題下載器使用說明

## 簡介

考選部考古題下載器是一個 Python 腳本，用於自動下載考選部歷年考古題 PDF 文件。目前提供簡化版本，支持直接使用考試代碼批量下載。

## 功能特點

- ✅ 自動下載試題和答案 PDF
- ✅ 支持批量下載整個考試的所有科目
- ✅ 自動創建目錄結構（考試/類科/科目）
- ✅ 支持自定義下載間隔，避免對服務器造成壓力
- ✅ 自動重試機制（失敗後自動重試 3 次）
- ✅ 詳細的下載日誌和統計信息

## 安裝依賴

```bash
sudo pip3 install requests beautifulsoup4 urllib3
```

## 使用方法

### 1. 列出預定義的考試結構

```bash
python scripts/moex_downloader_simple.py --list-structure
```

輸出示例：
```
預定義的考試結構：

考試代碼: 114010
考試名稱: 114年公務人員初等考試
類科數量: 2

  類科代碼: 501
  類科名稱: 初等考試_一般行政
  科目數量: 4
    - 0101: 國文
    - 0102: 公民與英文
    - 0202: 法學大意
    - 0302: 行政學大意
```

### 2. 下載單個科目

```bash
python scripts/moex_downloader_simple.py \
  --code 114010 \
  --category 501 \
  --subject 0101 \
  --name "114年初等考試-一般行政-國文" \
  --output ./downloads
```

參數說明：
- `--code`：考試代碼（如 114010）
- `--category`：類科代碼（如 501）
- `--subject`：科目代碼（如 0101）
- `--name`：文件名稱（用於保存的文件名）
- `--output`：下載文件保存目錄（默認為 `./downloads`）

### 3. 下載整個考試的所有科目

```bash
python scripts/moex_downloader_simple.py \
  --code 114010 \
  --download-all \
  --output ./downloads
```

這會下載預定義結構中指定考試的所有類科和科目。

### 4. 只下載試題（不下載答案）

```bash
python scripts/moex_downloader_simple.py \
  --code 114010 \
  --download-all \
  --question-only \
  --output ./downloads
```

添加 `--question-only` 參數可以只下載試題，不下載答案。

### 5. 自定義下載間隔

```bash
python scripts/moex_downloader_simple.py \
  --code 114010 \
  --download-all \
  --delay 2.0 \
  --output ./downloads
```

`--delay` 參數設置每個請求之間的間隔時間（秒），默認為 1.0 秒。

## 下載的文件結構

```
downloads/
└── 114年公務人員初等考試/
    ├── 初等考試_一般行政/
    │   ├── 國文_試題.pdf
    │   ├── 國文_答案.pdf
    │   ├── 公民與英文_試題.pdf
    │   ├── 公民與英文_答案.pdf
    │   ├── 法學大意_試題.pdf
    │   ├── 法學大意_答案.pdf
    │   ├── 行政學大意_試題.pdf
    │   └── 行政學大意_答案.pdf
    └── 初等考試_一般民政/
        ├── 國文_試題.pdf
        ├── 國文_答案.pdf
        └── ...
```

## 測試結果

已成功測試下載 114 年公務人員初等考試的所有科目：

- ✅ 下載成功: 8 個文件
- ✅ 下載失敗: 0 個文件
- ✅ 文件大小: 282-601 KB
- ✅ 下載速度: 約 1-3 秒/文件

## 添加新的考試結構

要添加新的考試，請編輯 `scripts/moex_downloader_simple.py` 文件中的 `EXAM_STRUCTURES` 字典：

```python
EXAM_STRUCTURES = {
    "114010": {
        "name": "114年公務人員初等考試",
        "categories": {
            "501": {
                "name": "初等考試_一般行政",
                "subjects": {
                    "0101": "國文",
                    "0102": "公民與英文",
                    "0202": "法學大意",
                    "0302": "行政學大意"
                }
            }
        }
    },
    # 添加新的考試...
}
```

## 注意事項

1. **SSL 證書問題**：腳本已自動禁用 SSL 證書驗證，因為考選部網站的證書可能有問題。
2. **下載間隔**：建議保持至少 1 秒的下載間隔，避免對服務器造成過大壓力。
3. **重試機制**：如果下載失敗，腳本會自動重試 3 次。
4. **文件格式**：只下載 PDF 格式的文件，其他格式會被跳過。

## 常見問題

### Q: 如何獲取考試代碼、類科代碼和科目代碼？

A: 可以訪問考選部網站 https://wwwq.moex.gov.tw/exam/wFrmExamQandASearch.aspx 查看考試列表，然後查看試題連結的 URL：

```
https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=Q&code=114010&c=501&s=0101&q=1
```

其中：
- `code=114010`：考試代碼
- `c=501`：類科代碼
- `s=0101`：科目代碼

### Q: 下載失敗怎麼辦？

A: 腳本會自動重試 3 次。如果仍然失敗，可以：
1. 檢查網路連接
2. 增加 `--delay` 參數的值（如 2.0 或 3.0）
3. 手動訪問 URL 確認文件是否存在

### Q: 如何下載其他年度的考試？

A: 首先需要獲取該年度考試的代碼，然後添加到 `EXAM_STRUCTURES` 字典中，或者直接使用 `--code`、`--category`、`--subject` 參數下載單個科目。

## 未來計劃

- [ ] 實現完整的 HTML 解析功能，自動提取所有考試結構
- [ ] 支持按年度範圍批量下載（如 2020-2025）
- [ ] 自動上傳到知識庫功能
- [ ] 自動解析 PDF 並創建考卷和題目
- [ ] 提供 Web 界面
