# 啟動腳本使用說明

**版本：** 1.0.0  
**更新日期：** 2026-01-30

---

## 📋 關於中文顯示問題

由於 Windows 命令提示字元（CMD）的編碼限制，我們的啟動腳本使用**英文介面**以避免亂碼問題。

所有功能和操作說明都在本文件中以中文提供。

---

## 🚀 啟動腳本清單

### 1. `start_dots_ocr.bat` - 啟動 dots.ocr 服務

**位置：** 專案根目錄  
**功能：** 自動啟動 dots.ocr OCR 服務（Docker 容器）

**使用方法：**
1. 確保 Docker Desktop 已啟動
2. 雙擊 `start_dots_ocr.bat`
3. 等待服務啟動完成（首次約需下載 10GB 模型）

**輸出訊息對照：**

| 英文訊息 | 中文說明 |
|---------|---------|
| `[1/4] Checking Docker service...` | 正在檢查 Docker 服務 |
| `[OK] Docker service is running` | Docker 服務正常運行 |
| `[ERROR] Docker is not running!` | Docker 未運行，請先啟動 Docker Desktop |
| `[2/4] Checking NVIDIA GPU support...` | 正在檢查 NVIDIA GPU 支援 |
| `[OK] GPU support detected` | 檢測到 GPU 支援 |
| `[WARNING] GPU support not detected` | 未檢測到 GPU 支援 |
| `Continue with CPU mode? (slower)` | 是否使用 CPU 模式？（較慢） |
| `[3/4] Stopping existing dots.ocr container...` | 正在停止現有的 dots.ocr 容器 |
| `[OK] Cleanup complete` | 清理完成 |
| `[4/4] Starting dots.ocr service...` | 正在啟動 dots.ocr 服務 |
| `Pulling and starting Docker container...` | 正在拉取並啟動 Docker 容器 |
| `(First run will download ~10GB model, please be patient)` | 首次運行會下載約 10GB 模型，請耐心等待 |
| `[OK] dots.ocr service started!` | dots.ocr 服務啟動成功 |
| `Waiting for service initialization (30-60 seconds)...` | 等待服務初始化（30-60 秒） |
| `[OK] Service is ready!` | 服務已就緒 |
| `[WARNING] Service may need more time to start` | 服務可能需要更多時間啟動 |
| `[ERROR] Failed to start service!` | 啟動服務失敗 |

**常見問題：**

1. **Docker is not running**
   - 解決方法：啟動 Docker Desktop，等待完全啟動後重試

2. **GPU support not detected**
   - 解決方法：安裝 NVIDIA Container Toolkit，或選擇 CPU 模式繼續

3. **Port 8000 is not in use**
   - 解決方法：關閉佔用 8000 端口的程式，或修改腳本使用其他端口

---

### 2. `ai_tutor_gui/start_gui.bat` - 啟動 GUI 應用程式

**位置：** `ai_tutor_gui/` 目錄  
**功能：** 啟動 AI 課輔助教系統的圖形介面

**使用方法：**
1. 確保已安裝 Python 3.8+
2. 進入 `ai_tutor_gui` 目錄
3. 雙擊 `start_gui.bat`

**輸出訊息對照：**

| 英文訊息 | 中文說明 |
|---------|---------|
| `[ERROR] Python not detected. Please install Python 3.8+` | 未檢測到 Python，請安裝 Python 3.8+ |
| `[1/3] Checking Python version...` | 正在檢查 Python 版本 |
| `[2/3] Installing dependencies...` | 正在安裝依賴套件 |
| `[WARNING] Error occurred while installing dependencies` | 安裝依賴套件時發生錯誤 |
| `Attempting to continue...` | 嘗試繼續執行 |
| `[3/3] Checking configuration file...` | 正在檢查設定檔 |
| `[INFO] config.json not found, using default settings` | 未找到 config.json，使用預設設定 |
| `Please configure service URLs and API keys in Settings tab after first launch` | 首次啟動後，請在「設定」分頁中配置服務 URL 和 API 金鑰 |
| `Starting GUI...` | 正在啟動 GUI |
| `[ERROR] Program exited abnormally` | 程式異常退出 |

**常見問題：**

1. **Python not detected**
   - 解決方法：從 https://www.python.org/downloads/ 下載並安裝 Python

2. **Error occurred while installing dependencies**
   - 解決方法：手動執行 `pip install -r requirements.txt`

3. **Program exited abnormally**
   - 解決方法：檢查錯誤訊息，確認所有依賴套件已正確安裝

---

## 🔧 管理命令

### dots.ocr 服務管理

```bash
# 查看服務日誌
docker logs -f dots-ocr-service

# 停止服務
docker stop dots-ocr-service

# 重啟服務
docker restart dots-ocr-service

# 刪除容器
docker rm -f dots-ocr-service

# 查看容器狀態
docker ps -a | findstr dots-ocr

# 查看 GPU 使用情況
nvidia-smi
```

### GUI 應用程式管理

```bash
# 手動安裝依賴
cd ai_tutor_gui
pip install -r requirements.txt

# 直接啟動（不使用腳本）
python ai_tutor_gui.py

# 檢查 Python 版本
python --version
```

---

## 📊 完整啟動流程

### 步驟 1：啟動 dots.ocr 服務

1. 確保 Docker Desktop 已啟動
2. 雙擊專案根目錄的 `start_dots_ocr.bat`
3. 等待看到 `[OK] Service is ready!` 訊息

### 步驟 2：啟動 GUI 應用程式

1. 進入 `ai_tutor_gui` 目錄
2. 雙擊 `start_gui.bat`
3. 等待 GUI 視窗出現

### 步驟 3：檢查服務狀態

1. 在 GUI 中切換到「服務狀態」分頁
2. 確認 dots.ocr 顯示為綠色「● 正常」
3. 如果顯示為紅色「● 離線」，點擊「檢查」按鈕重新檢測

### 步驟 4：開始使用

1. 切換到「PDF 處理」分頁
2. 選擇要處理的 PDF 檔案
3. 選擇輸出格式
4. 點擊「開始處理」

---

## 💡 提示

1. **首次啟動較慢**
   - dots.ocr 首次啟動需要下載約 10GB 的模型
   - 請確保網路連線穩定
   - 下載完成後，後續啟動會很快

2. **建議啟動順序**
   - 先啟動 dots.ocr 服務
   - 再啟動 GUI 應用程式
   - 這樣 GUI 啟動時就能立即檢測到服務

3. **關閉順序**
   - 先關閉 GUI 應用程式
   - 再停止 dots.ocr 服務（可選，服務會持續運行）

4. **服務持續運行**
   - dots.ocr 服務啟動後會持續在背景運行
   - 即使關閉 GUI，服務仍會繼續運行
   - 如需停止服務，執行 `docker stop dots-ocr-service`

---

## 🐛 故障排除

### 問題 1：腳本顯示亂碼

**原因：** Windows CMD 編碼問題

**解決方法：**
- 腳本已改用英文介面
- 參考本文件的訊息對照表理解輸出內容

### 問題 2：Docker 無法啟動

**原因：** Docker Desktop 未運行或未正確安裝

**解決方法：**
1. 確認 Docker Desktop 已安裝
2. 啟動 Docker Desktop
3. 等待 Docker 完全啟動（系統托盤圖示變為綠色）
4. 重新執行啟動腳本

### 問題 3：GPU 不可用

**原因：** NVIDIA Container Toolkit 未安裝或驅動問題

**解決方法：**
1. 更新 NVIDIA 顯卡驅動
2. 安裝 NVIDIA Container Toolkit
3. 重啟 Docker Desktop
4. 或選擇 CPU 模式繼續（較慢）

### 問題 4：端口被佔用

**原因：** 8000 端口已被其他程式使用

**解決方法：**
1. 找出佔用端口的程式：`netstat -ano | findstr :8000`
2. 關閉該程式
3. 或修改腳本使用其他端口

### 問題 5：Python 未安裝

**原因：** 系統未安裝 Python 或未加入 PATH

**解決方法：**
1. 從 https://www.python.org/downloads/ 下載 Python
2. 安裝時勾選「Add Python to PATH」
3. 重新開啟命令提示字元
4. 執行 `python --version` 確認安裝成功

---

## 📚 參考資源

- **專案 README**: `README.md`
- **dots.ocr 使用指南**: `DOTS_OCR_GUIDE.md`
- **部署指南**: `DEPLOYMENT_GUIDE.md`
- **快速開始**: `QUICK_START.md`

---

**如有任何問題，請參考相關文件或查看 GitHub Issues。**
