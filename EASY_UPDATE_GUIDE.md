# 超簡單圖文更新指南

**版本：** 1.0.0  
**更新日期：** 2026-01-30

---

## 🎯 目標

修正 OCR 處理 PDF 時的 HTTP 404 錯誤。

## 📋 總共 3 個步驟

1. **下載新程式碼**
2. **安裝 Poppler 工具**
3. **安裝新依賴**

---

## 步驟 1：下載新程式碼

### 1. 前往 GitHub

點擊以下連結：
**https://github.com/iamflashon/ai_tutor_helper**

### 2. 下載 ZIP 檔案

在頁面右側，點擊綠色的「**Code**」按鈕，然後點擊「**Download ZIP**」。

![下載 ZIP](https://i.imgur.com/3jZqYqU.png)

### 3. 替換舊資料夾

1. **備份舊資料夾**：將您現有的 `C:\ai_tutor_helper` 資料夾重新命名為 `C:\ai_tutor_helper_old`。

2. **解壓縮新檔案**：將下載的 `ai_tutor_helper-main.zip` 解壓縮。

3. **重新命名並移動**：將解壓後的 `ai_tutor_helper-main` 資料夾重新命名為 `ai_tutor_helper`，並移動到 `C:\`。

---

## 步驟 2：安裝 Poppler 工具

### 1. 下載 Poppler

點擊以下連結下載 Poppler：
**https://github.com/oschwartz10612/poppler-windows/releases/download/v24.02.0-0/Release-24.02.0-0.zip**

### 2. 解壓縮

將下載的 ZIP 檔案解壓縮到 `C:\Program Files`。解壓後路徑應該是：
`C:\Program Files\poppler-24.02.0`

![解壓縮 Poppler](https://i.imgur.com/sXy8z9k.png)

### 3. 設定環境變數

1. **開啟設定**：按 `Win + I` 開啟設定，搜尋「環境變數」。

2. **編輯系統環境變數**：點擊「編輯系統環境變數」。

3. **環境變數**：點擊「環境變數」按鈕。

4. **編輯 Path**：在「系統變數」中找到 `Path`，點擊「編輯」。

5. **新增路徑**：點擊「新增」，然後貼上 Poppler 的 `bin` 目錄路徑：
   ```
   C:\Program Files\poppler-24.02.0\Library\bin
   ```

6. **儲存**：點擊所有「確定」按鈕保存設定。

![設定環境變數](https://i.imgur.com/gW3bJ2e.gif)

### 4. 驗證安裝

1. **開啟新的命令提示字元**：按 `Win + R`，輸入 `cmd`，按 Enter。

2. **執行驗證命令**：
   ```bash
   pdftoppm -v
   ```

   如果看到版本資訊，表示安裝成功！

---

## 步驟 3：安裝新依賴

### 1. 開啟 PowerShell

在 `C:\ai_tutor_helper\ai_tutor_gui` 目錄中，按住 `Shift` 鍵，然後右鍵點擊空白處，選擇「**在此處開啟 PowerShell 視窗**」。

### 2. 執行安裝命令

在 PowerShell 視窗中，貼上並執行以下命令：

```powershell
pip install -r requirements.txt
```

---

## ✅ 完成！

現在您可以：

1. **啟動 dots.ocr 服務**：
   - 雙擊 `C:\ai_tutor_helper\start_dots_ocr.bat`

2. **啟動 GUI 應用程式**：
   - 雙擊 `C:\ai_tutor_helper\ai_tutor_gui\start_gui.bat`

3. **測試 PDF 處理功能**

---

## 🐛 遇到問題？

### 問題 1：pip install 失敗

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 問題 2：找不到 pdftoppm

- 確認 Poppler 路徑已正確添加到 PATH
- **重新開啟**命令提示字元

### 問題 3：仍然出現 HTTP 404

- 確認您已使用**新的程式碼**
- 確認 dots.ocr 服務正在運行

---

**請按照以上步驟操作，如有任何問題，請隨時告訴我！** 😊**
