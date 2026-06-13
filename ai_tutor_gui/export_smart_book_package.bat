@echo off
setlocal
cd /d "%~dp0"
python export_smart_book_package.py %*
pause
