@echo off
setlocal

cd /d "%~dp0"

if "%~1"=="" (
    python smart_book_chapter_analysis_gui.py
    exit /b 1
)

python analyze_full_pdf.py "%~1" --dpi 100 --timeout 900 --sleep-between-pages 15 --resume

echo.
echo Finished. Check full_pdf_analysis_outputs.
pause
