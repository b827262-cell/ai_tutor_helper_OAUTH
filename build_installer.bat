@echo off
REM ================================================================
REM AI 課輔助教系統 - NSIS 安裝程式編譯腳本
REM ================================================================
REM 此腳本會自動尋找 NSIS 安裝路徑並編譯安裝程式
REM ================================================================

echo ================================================================
echo AI 課輔助教系統 - NSIS 安裝程式編譯工具
echo ================================================================
echo.

REM 檢查 installer.nsi 是否存在
if not exist "installer.nsi" (
    echo [錯誤] 找不到 installer.nsi 腳本檔案
    echo 請確認您在專案根目錄執行此腳本
    pause
    exit /b 1
)

REM 檢查 dist\AI課輔助教.exe 是否存在
if not exist "dist\AI課輔助教.exe" (
    echo [錯誤] 找不到 dist\AI課輔助教.exe
    echo 請先執行 build_exe.py 完成打包
    pause
    exit /b 1
)

echo [檢查] 正在尋找 NSIS 安裝路徑...
echo.

REM 嘗試常見的 NSIS 安裝路徑
set NSIS_PATH=
if exist "C:\Program Files (x86)\NSIS\makensis.exe" (
    set NSIS_PATH=C:\Program Files (x86)\NSIS\makensis.exe
    echo [找到] NSIS 安裝在: C:\Program Files (x86)\NSIS\
) else if exist "C:\Program Files\NSIS\makensis.exe" (
    set NSIS_PATH=C:\Program Files\NSIS\makensis.exe
    echo [找到] NSIS 安裝在: C:\Program Files\NSIS\
) else (
    echo [錯誤] 找不到 NSIS 安裝
    echo.
    echo 請執行以下其中一種方法：
    echo.
    echo 方法 1：使用 NSIS 圖形介面
    echo   1. 在開始選單搜尋 "NSIS"
    echo   2. 開啟 "NSIS Menu" 或 "Compile NSI scripts"
    echo   3. 點擊 "Compiler" -^> "Compile NSI scripts"
    echo   4. 選擇本專案的 installer.nsi 檔案
    echo.
    echo 方法 2：手動設定路徑
    echo   1. 找到您的 NSIS 安裝目錄
    echo   2. 編輯此腳本，修改 NSIS_PATH 變數
    echo.
    pause
    exit /b 1
)

echo.
echo [編譯] 正在編譯 NSIS 安裝程式...
echo.

REM 執行 NSIS 編譯
"%NSIS_PATH%" installer.nsi

REM 檢查編譯結果
if %ERRORLEVEL% EQU 0 (
    echo.
    echo ================================================================
    echo [成功] 安裝程式編譯完成！
    echo ================================================================
    echo.
    echo 輸出檔案: AI課輔助教_Setup_v1.0.0.exe
    echo.
    echo 下一步：
    echo 1. 測試安裝程式
    echo 2. 分發給用戶使用
    echo.
) else (
    echo.
    echo ================================================================
    echo [失敗] 編譯過程發生錯誤
    echo ================================================================
    echo.
    echo 請檢查上方的錯誤訊息
    echo.
)

pause
