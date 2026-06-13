@echo off
setlocal
cd /d "%~dp0"
python smart_book_package_gui.py %*
pause
