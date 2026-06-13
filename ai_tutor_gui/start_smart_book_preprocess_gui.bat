@echo off
setlocal
cd /d "%~dp0"
python smart_book_preprocess_gui.py
if errorlevel 1 (
    echo.
    echo Failed to start iBrain local preprocess GUI.
    pause
)
