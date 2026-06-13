@echo off
setlocal
cd /d "%~dp0"
if "%~1"=="" (
  echo Usage:
  echo   export_smart_book_package.bat "full_pdf_analysis_outputs\RUN_FOLDER"
  echo.
  echo Example:
  echo   export_smart_book_package.bat "full_pdf_analysis_outputs\my_book_p1-20"
  pause
  exit /b 1
)
python export_smart_book_package.py %*
pause
