@echo off
chcp 65001 >nul
echo ========================================
echo AI 課輔助教系統 - 本地端 GUI
echo ========================================
echo.

REM 檢查 Python 是否安裝
python --version >nul 2>&1
if errorlevel 1 (
    echo [錯誤] 未檢測到 Python，請先安裝 Python 3.8+
    echo.
    echo 請前往 https://www.python.org/downloads/ 下載並安裝 Python
    pause
    exit /b 1
)

echo [1/3] 檢查 Python 版本...
python --version

echo.
echo [2/3] 檢查依賴套件...
pip install -r requirements.txt --quiet
if errorlevel 1 (
    echo [警告] 安裝依賴套件時發生錯誤
    echo 嘗試繼續啟動...
)

echo.
echo [3/3] 檢查設定檔...
if not exist config.json (
    echo [提示] 未找到 config.json，將使用預設設定
    echo 首次啟動後，請在「設定」分頁中配置服務 URL 和 API 金鑰
)

echo.
echo ========================================
echo 正在啟動 GUI...
echo ========================================
echo.

REM 啟動 GUI
python ai_tutor_gui.py

REM 如果程式異常退出，暫停以查看錯誤訊息
if errorlevel 1 (
    echo.
    echo [錯誤] 程式異常退出
    pause
)
