@echo off
chcp 65001 >nul
echo ========================================
echo 向量索引資料匯出工具
echo ========================================
echo.

REM 設定資料庫連線資訊
set DB_HOST=gateway01.ap-southeast-1.prod.aws.tidbcloud.com
set DB_PORT=4000
set DB_USER=你的資料庫使用者名稱
set DB_PASSWORD=你的資料庫密碼
set DB_NAME=ai_tutor

REM 設定輸出目錄
set OUTPUT_DIR=C:\vector_data_export

echo 📋 資料庫資訊:
echo    主機: %DB_HOST%
echo    埠: %DB_PORT%
echo    資料庫: %DB_NAME%
echo.
echo 📁 輸出目錄: %OUTPUT_DIR%
echo.

REM 檢查 Python 是否安裝
python --version >nul 2>&1
if errorlevel 1 (
    echo ❌ 錯誤: 找不到 Python，請先安裝 Python 3.x
    pause
    exit /b 1
)

REM 檢查 mysql-connector-python 是否安裝
python -c "import mysql.connector" >nul 2>&1
if errorlevel 1 (
    echo 📦 正在安裝 mysql-connector-python...
    pip install mysql-connector-python
)

echo.
echo 🚀 開始匯出資料...
echo.

REM 執行匯出腳本
python export_vector_data.py ^
    --host %DB_HOST% ^
    --port %DB_PORT% ^
    --user %DB_USER% ^
    --password %DB_PASSWORD% ^
    --database %DB_NAME% ^
    --output "%OUTPUT_DIR%" ^
    --separate

echo.
echo ========================================
echo 匯出完成！
echo ========================================
echo.
echo 📂 請查看輸出目錄: %OUTPUT_DIR%
echo.

pause
