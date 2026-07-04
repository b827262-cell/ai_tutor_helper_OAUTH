# Windows 安裝 Poppler 指南

**版本：** 1.0.0  
**更新日期：** 2026-01-30

---

## 為什麼需要 Poppler？

`pdf2image` 套件需要 **Poppler** 工具來將 PDF 轉換為圖片。在 Windows 上，Poppler 需要手動安裝。

---

## 🚀 快速安裝步驟

### 方法 1：使用預編譯的二進位檔（推薦）⭐

#### 步驟 1：下載 Poppler

1. 前往 Poppler Windows 版本下載頁面：
   - **官方來源**：https://github.com/oschwartz10612/poppler-windows/releases/
   - **備用來源**：https://blog.alivate.com.au/poppler-windows/

2. 下載最新版本的 **Release-XX.XX.X-X.zip**（例如：Release-24.02.0-0.zip）

#### 步驟 2：解壓縮

1. 將下載的 ZIP 檔案解壓縮到一個固定位置，例如：
   ```
   C:\Program Files\poppler-24.02.0
   ```

2. 解壓後，目錄結構應該類似：
   ```
   C:\Program Files\poppler-24.02.0\
   ├── Library\
   │   └── bin\
   │       ├── pdftoppm.exe
   │       ├── pdfinfo.exe
   │       └── ... (其他工具)
   └── ...
   ```

#### 步驟 3：添加到系統 PATH

**選項 A：手動添加（推薦）**

1. 按 `Win + X`，選擇「系統」
2. 點擊「進階系統設定」
3. 點擊「環境變數」
4. 在「系統變數」區域中，找到並選擇 `Path`
5. 點擊「編輯」
6. 點擊「新增」
7. 輸入 Poppler 的 `bin` 目錄路徑：
   ```
   C:\Program Files\poppler-24.02.0\Library\bin
   ```
8. 點擊「確定」保存所有設定

**選項 B：使用命令列（需要管理員權限）**

開啟 **PowerShell（管理員）**，執行：

```powershell
[Environment]::SetEnvironmentVariable("Path", $env:Path + ";C:\Program Files\poppler-24.02.0\Library\bin", "Machine")
```

#### 步驟 4：驗證安裝

1. **重新開啟命令提示字元或 PowerShell**（重要！）
2. 執行以下命令驗證：

```bash
pdftoppm -v
```

如果顯示版本資訊，表示安裝成功！

---

### 方法 2：使用 Chocolatey（需要先安裝 Chocolatey）

如果您已經安裝了 [Chocolatey](https://chocolatey.org/)，可以使用以下命令：

```bash
choco install poppler
```

---

## 🔧 在 Python 中使用

安裝完成後，您可以在 Python 中使用 `pdf2image`：

```python
from pdf2image import convert_from_path

# 轉換 PDF 的第一頁為圖片
images = convert_from_path('example.pdf', first_page=1, last_page=1, dpi=200)

# 保存圖片
images[0].save('output.jpg', 'JPEG')
```

---

## 🐛 故障排除

### 問題 1：找不到 pdftoppm

**錯誤訊息：**
```
PDFInfoNotInstalledError: Unable to get page count. Is poppler installed and in PATH?
```

**解決方法：**
1. 確認 Poppler 已正確安裝
2. 確認 `Library\bin` 目錄已添加到系統 PATH
3. **重新開啟命令提示字元或 PowerShell**
4. 執行 `pdftoppm -v` 驗證

### 問題 2：PATH 設定後仍然無法使用

**解決方法：**
1. 確認您已經**重新開啟**命令提示字元或 PowerShell
2. 在 PowerShell 中執行 `$env:Path` 檢查 PATH 是否包含 Poppler 路徑
3. 如果沒有，嘗試重新啟動電腦

### 問題 3：在 Python 中指定 Poppler 路徑

如果不想修改系統 PATH，可以在程式碼中直接指定：

```python
from pdf2image import convert_from_path

poppler_path = r"C:\Program Files\poppler-24.02.0\Library\bin"

images = convert_from_path(
    'example.pdf',
    poppler_path=poppler_path
)
```

---

## 📝 在 AI 課輔助教 GUI 中使用

安裝 Poppler 後，GUI 的 OCR 處理功能將能夠：

1. ✅ 自動將 PDF 轉換為圖片
2. ✅ 將圖片發送到 dots.ocr 進行 OCR 識別
3. ✅ 支援多頁 PDF 處理

### 如果不想安裝 Poppler

您仍然可以：
- 使用圖片檔案（PNG, JPG）進行 OCR
- 手動將 PDF 轉換為圖片後再處理

---

## 🔗 參考資源

- **Poppler Windows 版本**：https://github.com/oschwartz10612/poppler-windows
- **pdf2image 文件**：https://github.com/Belval/pdf2image
- **Chocolatey**：https://chocolatey.org/

---

**安裝完成後，請重新啟動 AI 課輔助教 GUI 以使用 PDF OCR 功能！**
