@echo off
chcp 65001 >nul
echo ========================================
echo JSON 批次轉換工具
echo ========================================
echo.
echo 正在啟動...
echo.

python json_batch_converter.py

if errorlevel 1 (
    echo.
    echo [ERROR] 程式執行失敗
    pause
)
