@echo off
setlocal

cd /d "%~dp0"

echo Starting question splitter test GUI...
python question_splitter_gui.py

if errorlevel 1 (
    echo.
    echo Failed to start question splitter GUI.
    pause
)
