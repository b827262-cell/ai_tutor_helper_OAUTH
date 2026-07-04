# NSIS 安裝程式製作指南

**作者：** Manus AI
**日期：** 2026年01月31日
**版本：** 1.0

---

## 1. 簡介

本指南將詳細說明如何使用 **NSIS (Nullsoft Scriptable Install System)** 為「AI 課輔助教系統」建立一個專業、可靠的 Windows 安裝程式。NSIS 是一個開源、輕量且功能強大的工具，可以透過腳本建立安裝程式，提供高度的客製化彈性。

### 1.1. 為何選擇 NSIS？

| 特性 | 說明 |
| :--- | :--- |
| **開源免費** | 完全免費，適合商業和個人專案。 |
| **輕量高效** | 產生的安裝程式體積小，執行速度快。 |
| **高度客製化** | 透過腳本可以完全控制安裝流程、介面和邏輯。 |
| **功能豐富** | 支援多國語言、外掛程式、登錄檔修改、捷徑建立等。 |
| **社群成熟** | 擁有龐大的用戶社群和豐富的文件資源。 [1] |

## 2. 前置準備

在開始製作安裝程式之前，請確保您已完成以下步驟：

1.  **成功打包執行檔**：您必須已經使用 `build_exe.py` 成功打包出 `dist\AI課輔助教.exe` 檔案，並且該執行檔可以獨立正常運作。
2.  **準備相關文件**：將所有需要包含在安裝程式中的文件（如 `README.md`, `LICENSE` 等）放在專案根目錄。

## 3. 製作步驟

### 步驟 1：安裝 NSIS

首先，您需要在您的 Windows 開發環境中安裝 NSIS。

1.  **下載 NSIS**：
    前往 [NSIS 官方下載頁面](https://nsis.sourceforge.io/Download)。
    建議下載最新的穩定版本（例如 `nsis-3.09-setup.exe`）。

2.  **安裝 NSIS**：
    執行下載的安裝程式。按照預設選項安裝即可。安裝程式會自動將 `makensis.exe` (NSIS 編譯器) 的路徑添加到系統環境變數 `PATH` 中。

3.  **驗證安裝**：
    打開新的命令提示字元 (CMD) 或 PowerShell，執行以下命令：
    ```bash
    makensis /VERSION
    ```
    如果成功安裝，您會看到 NSIS 的版本號，例如 `v3.09`。

### 步驟 2：準備專案檔案

我們已經為您準備好了一個優化的 NSIS 腳本 `installer.nsi`。請確保您的專案目錄結構如下：

```
ai_tutor_helper/
├── dist/
│   └── AI課輔助教.exe       (由 PyInstaller 生成)
├── ai_tutor_gui/
│   ├── modules/
│   └── ai_tutor_gui.py
├── build_exe.py
├── installer.nsi          (我們提供的 NSIS 腳本)
├── LICENSE
├── QUICK_START.md
├── BATCH_PROCESSING_GUIDE.md
├── PACKAGING_GUIDE.md
└── README.md
```

### 步驟 3：理解 `installer.nsi` 腳本

我們提供的 `installer.nsi` 腳本包含了以下優化功能：

- **現代化 UI**：使用 `MUI2.nsh` 提供美觀的安裝介面。
- **自動化流程**：安裝完成後可選擇立即啟動程式、查看快速指南。
- **詳細的安裝資訊**：在控制台顯示詳細的安裝步驟。
- **智慧型路徑管理**：自動偵測舊版本安裝路徑並提示覆蓋。
- **完整的解除安裝**：提供乾淨的解除安裝流程，並可選擇是否保留用戶數據（`output` 目錄）。
- **專業的登錄檔管理**：在 Windows「程式和功能」中建立完整的應用程式資訊。

### 步驟 4：編譯安裝程式

這是最關鍵的一步。我們提供了**三種方法**來編譯 NSIS 腳本，您可以選擇最適合的方式。

#### 方法 1：使用一鍵批次腳本（推薦）

我們已經為您準備了一個自動化批次腳本 `build_installer.bat`，它會自動尋找 NSIS 安裝路徑並編譯。

在專案根目錄雙擊執行：
```
build_installer.bat
```

腳本會自動完成以下操作：
- 檢查 `installer.nsi` 是否存在
- 檢查 `dist\AI課輔助教.exe` 是否存在
- 自動尋找 NSIS 安裝路徑
- 執行編譯並顯示結果

#### 方法 2：使用 NSIS 圖形介面

如果命令列出現問題，您可以使用 NSIS 的圖形介面：

1. 在 Windows 開始選單搜尋「**NSIS**」
2. 開啟「**NSIS Menu**」或「**Compile NSI scripts**」
3. 在 NSIS Menu 視窗中，點擊「**Compiler**」區域的「**Compile NSI scripts**」
4. 在檔案選擇對話框中，瀏覽到您的專案目錄，選擇 `installer.nsi`
5. 點擊「開啟」開始編譯
6. 編譯完成後會顯示詳細日誌

#### 方法 3：使用命令列（需要設定 PATH）

如果您的系統 PATH 已正確設定，可以直接使用命令列：

```bash
cd D:\path\to\your\ai_tutor_helper
makensis installer.nsi
```

編譯過程會顯示詳細的日誌。如果一切順利，您會在日誌結尾看到類似以下的訊息：

```
Output: "AI課輔助教_Setup_v1.0.0.exe"
Install: 1 page (1024 bytes), 1 section (1044 bytes), 1 function (40 bytes).
Uninstall: 1 page (1024 bytes), 1 section (1044 bytes), 1 function (40 bytes).
... (省略部分訊息)
Process finished successfully.
```

編譯成功後，您會在專案根目錄下找到一個名為 `AI課輔助教_Setup_v1.0.0.exe` 的檔案。這就是您最終的安裝程式！

### 步驟 5：測試安裝程式

在分發安裝程式之前，務必在乾淨的環境（或虛擬機）中進行完整測試。

1.  **測試安裝**：
    - 執行 `AI課輔助教_Setup_v1.0.0.exe`。
    - 檢查歡迎頁面、授權協議、安裝路徑選擇等是否正常。
    - 完成安裝後，確認桌面和開始選單是否已建立捷徑。
    - 透過捷徑啟動程式，確保程式可以正常運作。

2.  **測試解除安裝**：
    - 前往 Windows 的「控制台」->「程式和功能」。
    - 找到「AI課輔助教」，點擊「解除安裝」。
    - 檢查解除安裝過程是否順利。
    - 確認所有相關檔案、目錄和捷徑都已被移除。
    - 確認詢問是否刪除 `output` 目錄的對話框是否正常運作。

## 4. 疑難排解

| 問題 | 可能原因與解決方案 |
| :--- | :--- |
| **`makensis` 命令找不到** | - **原因**：NSIS 未正確安裝或環境變數未設定。 <br> - **解決方案 1**：使用 `build_installer.bat` 批次腳本（會自動尋找 NSIS）。 <br> - **解決方案 2**：使用 NSIS 圖形介面（見上方「方法 2」）。 <br> - **解決方案 3**：手動設定 PATH：將 `C:\Program Files (x86)\NSIS` 加入系統環境變數，然後重啟 PowerShell。 |
| **編譯時出現 `File not found` 錯誤** | - **原因**：腳本中指定的檔案（如 `dist\AI課輔助教.exe`）不存在。 <br> - **解決方案**：確認您已成功執行 `python build_exe.py`，並且 `dist` 目錄下有 `AI課輔助教.exe` 檔案。 |
| **安裝後的程式無法啟動** | - **原因**：PyInstaller 打包時可能遺漏了某些依賴。 <br> - **解決方案**：回到 PyInstaller 打包階段，使用 `--onedir` 模式進行偵錯，檢查 `dist` 目錄中的檔案是否齊全。 |

---

## 5. 參考資料

[1] NSIS Users Manual. (2023). *Nullsoft Scriptable Install System*. [https://nsis.sourceforge.io/Docs/](https://nsis.sourceforge.io/Docs/)
