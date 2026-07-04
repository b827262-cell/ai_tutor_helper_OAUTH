# 手動更新指南

**版本：** 1.0.0  
**更新日期：** 2026-01-30

---

## 📋 更新內容

此次更新修正了 OCR 處理模組的 HTTP 404 錯誤，使其能夠正確調用 dots.ocr API。

**修正的檔案：**
1. `ai_tutor_gui/modules/ocr_processor.py` - OCR 處理模組
2. `ai_tutor_gui/requirements.txt` - 依賴套件清單
3. `ai_tutor_gui/INSTALL_POPPLER_WINDOWS.md` - Poppler 安裝指南（新增）

---

## 🚀 方法 1：從 GitHub 下載（推薦）

### 步驟 1：下載最新程式碼

前往 GitHub 倉庫：
**https://github.com/iamflashon/ai_tutor_helper**

點擊綠色的「Code」按鈕，選擇「Download ZIP」。

### 步驟 2：解壓縮並替換

1. 將下載的 ZIP 檔案解壓縮
2. 將解壓後的 `ai_tutor_helper-main` 資料夾重新命名為 `ai_tutor_helper`
3. 將舊的 `C:\ai_tutor_helper` 資料夾備份或刪除
4. 將新的資料夾移動到 `C:\ai_tutor_helper`

### 步驟 3：安裝依賴套件

開啟 PowerShell 或命令提示字元：

```bash
cd C:\ai_tutor_helper\ai_tutor_gui
pip install -r requirements.txt
```

---

## 🔧 方法 2：手動替換檔案

如果您只想更新特定檔案，可以手動下載並替換：

### 步驟 1：下載修正後的檔案

從 GitHub 下載以下檔案：

1. **ocr_processor.py**
   - 路徑：`ai_tutor_gui/modules/ocr_processor.py`
   - GitHub 連結：https://github.com/iamflashon/ai_tutor_helper/blob/main/ai_tutor_gui/modules/ocr_processor.py
   - 點擊「Raw」按鈕，然後右鍵「另存新檔」

2. **requirements.txt**
   - 路徑：`ai_tutor_gui/requirements.txt`
   - GitHub 連結：https://github.com/iamflashon/ai_tutor_helper/blob/main/ai_tutor_gui/requirements.txt

3. **INSTALL_POPPLER_WINDOWS.md**（新檔案）
   - 路徑：`ai_tutor_gui/INSTALL_POPPLER_WINDOWS.md`
   - GitHub 連結：https://github.com/iamflashon/ai_tutor_helper/blob/main/ai_tutor_gui/INSTALL_POPPLER_WINDOWS.md

### 步驟 2：替換檔案

將下載的檔案複製到對應位置：

```
C:\ai_tutor_helper\ai_tutor_gui\modules\ocr_processor.py  （替換）
C:\ai_tutor_helper\ai_tutor_gui\requirements.txt          （替換）
C:\ai_tutor_helper\ai_tutor_gui\INSTALL_POPPLER_WINDOWS.md （新增）
```

### 步驟 3：安裝新的依賴套件

```bash
cd C:\ai_tutor_helper\ai_tutor_gui
pip install -r requirements.txt
```

---

## 📦 方法 3：使用 Git Clone（未來推薦）

如果您想要更方便地更新程式碼，建議使用 Git：

### 一次性設定

1. **安裝 Git for Windows**
   - 下載：https://git-scm.com/download/win
   - 安裝時保持預設選項

2. **Clone 倉庫**
   ```bash
   cd C:\
   git clone https://github.com/iamflashon/ai_tutor_helper.git
   ```

### 未來更新

每次需要更新時，只需執行：

```bash
cd C:\ai_tutor_helper
git pull origin main
```

---

## ⚠️ 重要：安裝 Poppler

更新程式碼後，**必須安裝 Poppler** 才能處理 PDF 檔案。

### 快速安裝步驟：

1. **下載 Poppler**
   - 前往：https://github.com/oschwartz10612/poppler-windows/releases/
   - 下載最新版本的 ZIP 檔案

2. **解壓縮**
   - 解壓到：`C:\Program Files\poppler-24.02.0`

3. **添加到 PATH**
   - 按 `Win + X`，選擇「系統」
   - 點擊「進階系統設定」→「環境變數」
   - 在「系統變數」中找到 `Path`，點擊「編輯」
   - 新增：`C:\Program Files\poppler-24.02.0\Library\bin`
   - 點擊「確定」保存

4. **驗證安裝**
   - **重新開啟命令提示字元**
   - 執行：`pdftoppm -v`
   - 如果顯示版本資訊，表示安裝成功

詳細說明請參考：`ai_tutor_gui/INSTALL_POPPLER_WINDOWS.md`

---

## ✅ 驗證更新

### 1. 檢查檔案是否更新

開啟 `C:\ai_tutor_helper\ai_tutor_gui\modules\ocr_processor.py`，查看第 176 行附近：

**舊版本（錯誤）：**
```python
response = requests.post(
    f"{self.ocr_url}/ocr",  # ❌ 錯誤的端點
    ...
)
```

**新版本（正確）：**
```python
response = requests.post(
    f"{self.ocr_url}/v1/chat/completions",  # ✅ 正確的端點
    ...
)
```

### 2. 測試 OCR 功能

1. 啟動 GUI：
   ```bash
   cd C:\ai_tutor_helper\ai_tutor_gui
   start_gui.bat
   ```

2. 在「PDF 處理」分頁中選擇一個 PDF 檔案

3. 點擊「開始處理」

4. 應該會看到成功的日誌訊息，而不是 HTTP 404 錯誤

---

## 🐛 故障排除

### 問題 1：pip install 失敗

**解決方法：**
```bash
# 升級 pip
python -m pip install --upgrade pip

# 重新安裝依賴
pip install -r requirements.txt
```

### 問題 2：找不到 pdf2image

**解決方法：**
```bash
pip install pdf2image PyPDF2
```

### 問題 3：仍然出現 HTTP 404

**檢查清單：**
1. ✅ 確認 `ocr_processor.py` 已更新
2. ✅ 確認 dots.ocr 服務正在運行
3. ✅ 重新啟動 GUI 應用程式

### 問題 4：PDF 處理失敗

**可能原因：**
- Poppler 未安裝或未正確設定 PATH

**解決方法：**
1. 確認 Poppler 已安裝
2. 執行 `pdftoppm -v` 驗證
3. 如果失敗，重新設定 PATH 並**重新開啟命令提示字元**

---

## 📞 需要協助？

如果遇到問題，請提供以下資訊：

1. 錯誤訊息的完整內容
2. 您使用的更新方法（方法 1/2/3）
3. Python 版本（執行 `python --version`）
4. 是否已安裝 Poppler（執行 `pdftoppm -v`）

---

**更新完成後，請重新啟動 GUI 並測試 OCR 功能！** 🎉
