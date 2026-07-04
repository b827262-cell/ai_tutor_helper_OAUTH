@echo off
REM ========================================
REM AI Tutor Helper System - Local GUI
REM ========================================

echo ========================================
echo AI Tutor Helper System - Local GUI
echo ========================================
echo.

REM Check if Python is installed
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python not detected. Please install Python 3.8+
    echo.
    echo Download from: https://www.python.org/downloads/
    pause
    exit /b 1
)

echo [1/3] Checking Python version...
python --version

echo.
echo [2/3] Installing dependencies...
pip install -r requirements.txt --quiet
if errorlevel 1 (
    echo [WARNING] Error occurred while installing dependencies
    echo Attempting to continue...
)

echo.
echo [3/3] Checking configuration file...
if not exist config.json (
    echo [INFO] config.json not found, using default settings
    echo Please configure service URLs and API keys in Settings tab after first launch
)

echo.
echo ========================================
echo Starting GUI...
echo ========================================
echo.

REM Start GUI
python ai_tutor_gui.py

REM If program exits abnormally, pause to view error messages
if errorlevel 1 (
    echo.
    echo [ERROR] Program exited abnormally
    pause
)
