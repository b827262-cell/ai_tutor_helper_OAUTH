@echo off
REM ========================================
REM    dots.ocr Service Startup Script
REM    AI Tutor Helper System v1.0.0
REM ========================================

echo ========================================
echo    dots.ocr Service Startup
echo    AI Tutor Helper System v1.0.0
echo ========================================
echo.

REM Check if Docker is running
echo [1/4] Checking Docker service...
docker info >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Docker is not running!
    echo.
    echo Please start Docker Desktop first, then run this script again.
    echo.
    pause
    exit /b 1
)
echo [OK] Docker service is running
echo.

REM Check NVIDIA GPU support
echo [2/4] Checking NVIDIA GPU support...
docker run --rm --gpus all nvidia/cuda:11.8.0-base-ubuntu22.04 nvidia-smi >nul 2>&1
if %errorlevel% neq 0 (
    echo [WARNING] GPU support not detected
    echo.
    echo This may be because:
    echo - NVIDIA Container Toolkit not installed
    echo - GPU driver not properly installed
    echo - Docker GPU support not enabled
    echo.
    echo Continue with CPU mode? (slower)
    choice /C YN /M "Continue (Y) or Cancel (N)"
    if errorlevel 2 exit /b 1
    set GPU_FLAG=
) else (
    echo [OK] GPU support detected
    set GPU_FLAG=--gpus all
)
echo.

REM Stop existing container
echo [3/4] Stopping existing dots.ocr container...
docker stop dots-ocr-service >nul 2>&1
docker rm dots-ocr-service >nul 2>&1
echo [OK] Cleanup complete
echo.

REM Start dots.ocr service
echo [4/4] Starting dots.ocr service...
echo.
echo Pulling and starting Docker container...
echo (First run will download ~10GB model, please be patient)
echo.

docker run -d ^
    --name dots-ocr-service ^
    --runtime nvidia %GPU_FLAG% ^
    -v %USERPROFILE%\.cache\huggingface:/root/.cache/huggingface ^
    -p 8000:8000 ^
    --ipc=host ^
    --restart unless-stopped ^
    vllm/vllm-openai:v0.11.0 ^
    --model rednote-hilab/dots.ocr ^
    --trust-remote-code ^
    --max-model-len 8192 ^
    --dtype half

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Failed to start service!
    echo.
    echo Please check:
    echo 1. Docker Desktop is running properly
    echo 2. Port 8000 is not in use
    echo 3. Sufficient disk space (need ~15GB)
    echo.
    pause
    exit /b 1
)

echo.
echo ========================================
echo [OK] dots.ocr service started!
echo ========================================
echo.
echo Service Information:
echo - Container name: dots-ocr-service
echo - API endpoint: http://localhost:8000
echo - Health check: http://localhost:8000/health
echo.
echo Waiting for service initialization (30-60 seconds)...
echo.

REM Wait for service to be ready
set /a count=0
:wait_loop
timeout /t 5 /nobreak >nul
set /a count+=1
curl -s http://localhost:8000/health >nul 2>&1
if %errorlevel% equ 0 goto service_ready
if %count% lss 12 goto wait_loop

echo [WARNING] Service may need more time to start
echo Please check service status manually later
goto end_script

:service_ready
echo [OK] Service is ready!
echo.
echo You can now:
echo 1. Start AI Tutor GUI (run start_gui.bat)
echo 2. Check service status in GUI
echo 3. Start processing PDF files
echo.

:end_script
echo ========================================
echo Common Commands:
echo ========================================
echo View logs: docker logs -f dots-ocr-service
echo Stop service: docker stop dots-ocr-service
echo Restart service: docker restart dots-ocr-service
echo Remove container: docker rm -f dots-ocr-service
echo ========================================
echo.
pause
