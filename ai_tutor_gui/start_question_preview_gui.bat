@echo off
setlocal
cd /d "%~dp0"
python question_preview_gui.py
if errorlevel 1 (
    echo.
    echo Failed to start question preview GUI.
    pause
)
