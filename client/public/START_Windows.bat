@echo off
chcp 65001 >nul 2>&1
title Face Mosaic Tool - Batch Video

echo ================================================
echo   Face Mosaic Tool - Batch Video
echo ================================================
echo.

cd /d "%~dp0"

python --version >nul 2>&1
if %errorlevel% == 0 (
    set PYTHON=python
    goto :found
)
python3 --version >nul 2>&1
if %errorlevel% == 0 (
    set PYTHON=python3
    goto :found
)

echo [ERROR] Python not found!
echo Please install Python from: https://www.python.org/downloads/
echo Make sure to check "Add Python to PATH" during install.
echo.
pause
exit /b 1

:found
echo [OK] Python found. Starting local server...
echo.

set PORT=8787
start /b %PYTHON% -m http.server %PORT% --bind 127.0.0.1
timeout /t 2 /nobreak >nul

echo [OK] Server running at http://localhost:%PORT%
echo [OK] Opening Batch Video tool...
echo.
start "" "http://localhost:%PORT%/face-mosaic-batch-v2.html"

echo.
echo ================================================
echo   Tool is now open in your browser.
echo   DO NOT close this window (server will stop).
echo   Press any key to stop the server and exit.
echo ================================================
echo.
pause >nul

taskkill /f /im python.exe >nul 2>&1
taskkill /f /im python3.exe >nul 2>&1
echo Server stopped. Goodbye!
