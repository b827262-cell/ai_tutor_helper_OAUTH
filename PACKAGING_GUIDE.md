# AI 課輔助教系統 - 打包指南

本指南說明如何將 AI 課輔助教系統打包成獨立的 Windows 安裝程式。

---

## 📋 前置準備

### 1. 安裝必要工具

#### Python 環境
```bash
# 確認 Python 版本 (需要 3.8+)
python --version

# 安裝依賴套件
pip install -r ai_tutor_gui/requirements.txt

# 安裝 PyInstaller
pip install pyinstaller
```

#### NSIS (Nullsoft Scriptable Install System)
- 下載並安裝 NSIS: https://nsis.sourceforge.io/Download
- 安裝後確認 `makensis` 命令可用

### 2. 準備應用程式圖示

建立 `icon.ico` 檔案（256x256 像素，ICO 格式）並放在專案根目錄。

如果沒有圖示，可以暫時跳過此步驟（打包腳本會使用預設圖示）。

---

## 🔨 打包步驟

### 步驟 1：執行打包腳本

在專案根目錄執行：

```bash
python build_exe.py
```

這個腳本會：
1. 清理舊的建置目錄
2. 使用 PyInstaller 建置執行檔
3. 複製相關文件
4. 生成 NSIS 安裝程式腳本

### 步驟 2：測試執行檔

打包完成後，測試執行檔是否正常運作：

```bash
dist\AI課輔助教.exe
```

檢查項目：
- ✅ GUI 介面正常顯示
- ✅ 各個功能正常運作
- ✅ 授權驗證功能正常
- ✅ 硬體偵測功能正常

### 步驟 3：建立安裝程式

使用 NSIS 編譯安裝程式腳本：

```bash
makensis installer.nsi
```

這會生成 `AI課輔助教_Setup_v1.0.0.exe` 安裝程式。

### 步驟 4：測試安裝程式

1. 執行安裝程式
2. 選擇安裝路徑
3. 完成安裝
4. 測試已安裝的應用程式
5. 測試解除安裝功能

---

## 📦 打包輸出

### 執行檔 (dist/)
```
dist/
├─ AI課輔助教.exe          # 主程式執行檔
├─ README.md                # 說明文件
├─ LICENSE                  # 授權條款
├─ QUICK_START.md           # 快速開始
└─ BATCH_PROCESSING_GUIDE.md # 批次處理指南
```

### 安裝程式
```
AI課輔助教_Setup_v1.0.0.exe  # Windows 安裝程式
```

---

## ⚙️ 進階設定

### 自訂 PyInstaller 參數

編輯 `build_exe.py` 中的 `pyinstaller_args` 列表：

```python
pyinstaller_args = [
    'pyinstaller',
    '--name=AI課輔助教',
    '--windowed',              # 不顯示命令列視窗
    '--onefile',               # 打包成單一執行檔
    '--icon=icon.ico',         # 應用程式圖示
    
    # 包含資料檔案
    '--add-data=ai_tutor_gui/config.json;ai_tutor_gui',
    
    # 隱藏匯入
    '--hidden-import=tkinter',
    
    # 主程式
    'ai_tutor_gui/ai_tutor_gui.py'
]
```

### 自訂 NSIS 安裝程式

編輯 `installer.nsi` 腳本：

```nsis
; 修改版本號
!define APP_VERSION "1.0.0"

; 修改發行者
!define APP_PUBLISHER "您的公司名稱"

; 修改預設安裝路徑
InstallDir "$PROGRAMFILES\\${APP_NAME}"
```

---

## 🐛 常見問題

### 問題 1：PyInstaller 找不到模組

**解決方法：**
在 `build_exe.py` 中添加 `--hidden-import` 參數：

```python
'--hidden-import=模組名稱',
```

### 問題 2：執行檔過大

**解決方法：**
- 使用 `--onedir` 代替 `--onefile`（會建立目錄而非單一檔案）
- 排除不必要的模組：`--exclude-module=模組名稱`

### 問題 3：執行檔啟動緩慢

**原因：** `--onefile` 模式需要解壓縮檔案

**解決方法：**
- 使用 `--onedir` 模式
- 或接受較慢的啟動速度（僅首次啟動較慢）

### 問題 4：NSIS 編譯失敗

**檢查項目：**
- 確認 `installer.nsi` 編碼為 UTF-8
- 確認所有引用的檔案都存在
- 檢查 NSIS 錯誤訊息

---

## 📝 打包檢查清單

打包前：
- [ ] 更新版本號 (config.json, installer.nsi)
- [ ] 測試所有功能
- [ ] 更新文件
- [ ] 準備應用程式圖示

打包後：
- [ ] 測試執行檔
- [ ] 測試安裝程式
- [ ] 測試解除安裝
- [ ] 在不同 Windows 版本測試
- [ ] 在無 GPU 的電腦測試

---

## 🚀 發布流程

1. **建立版本標籤**
   ```bash
   git tag -a v1.0.0 -m "Release v1.0.0"
   git push origin v1.0.0
   ```

2. **上傳到 GitHub Releases**
   - 前往 GitHub 專案頁面
   - 點擊 "Releases" → "Create a new release"
   - 選擇版本標籤
   - 上傳安裝程式
   - 填寫更新說明

3. **分發給使用者**
   - 提供下載連結
   - 提供安裝說明
   - 提供授權碼

---

## 💡 最佳實踐

### 版本管理
- 使用語意化版本號 (Semantic Versioning)
- 格式：`主版本.次版本.修訂版本` (例如：1.0.0)

### 測試
- 在乾淨的 Windows 環境測試
- 測試不同硬體配置（有/無 GPU）
- 測試授權驗證流程

### 文件
- 保持文件更新
- 提供清晰的安裝說明
- 提供故障排除指南

---

## 📞 技術支援

如有任何打包相關問題，請：
1. 檢查本指南的「常見問題」章節
2. 查看 PyInstaller 官方文件：https://pyinstaller.org/
3. 查看 NSIS 官方文件：https://nsis.sourceforge.io/
4. 聯絡技術支援

---

**版本：** 1.0.0  
**更新日期：** 2026-01-31
