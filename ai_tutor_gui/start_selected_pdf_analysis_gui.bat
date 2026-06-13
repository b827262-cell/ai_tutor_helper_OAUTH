@echo off
setlocal

cd /d "%~dp0"

echo Starting selected-page PDF analysis GUI...
python selected_pdf_analysis_gui.py

if errorlevel 1 (
    echo.
    echo Failed to start selected-page PDF analysis GUI.
    pause
)
