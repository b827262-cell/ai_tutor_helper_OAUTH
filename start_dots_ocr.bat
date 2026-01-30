@echo off
chcp 65001 >nul
echo ========================================
echo    dots.ocr 服務啟動腳本
echo    AI 課輔助教系統 v1.0.0
echo ========================================
echo.

REM 檢查 Docker 是否運行
echo [1/4] 檢查 Docker 服務...
docker info >nul 2>&1
if %errorlevel% neq 0 (
    echo [錯誤] Docker 未運行！
    echo.
    echo 請先啟動 Docker Desktop，然後重新執行此腳本。
    echo.
    pause
    exit /b 1
)
echo [✓] Docker 服務正常運行
echo.

REM 檢查 NVIDIA GPU 支援
echo [2/4] 檢查 NVIDIA GPU 支援...
docker run --rm --gpus all nvidia/cuda:11.8.0-base-ubuntu22.04 nvidia-smi >nul 2>&1
if %errorlevel% neq 0 (
    echo [警告] 無法檢測到 GPU 支援
    echo.
    echo 這可能是因為：
    echo - 未安裝 NVIDIA Container Toolkit
    echo - GPU 驅動未正確安裝
    echo - Docker 未啟用 GPU 支援
    echo.
    echo 是否繼續使用 CPU 模式？（速度會較慢）
    choice /C YN /M "繼續 (Y) 或 取消 (N)"
    if errorlevel 2 exit /b 1
    set GPU_FLAG=
) else (
    echo [✓] GPU 支援正常
    set GPU_FLAG=--gpus all
)
echo.

REM 停止現有容器
echo [3/4] 停止現有的 dots.ocr 容器...
docker stop dots-ocr-service >nul 2>&1
docker rm dots-ocr-service >nul 2>&1
echo [✓] 清理完成
echo.

REM 啟動 dots.ocr 服務
echo [4/4] 啟動 dots.ocr 服務...
echo.
echo 正在拉取並啟動 Docker 容器...
echo （首次運行會下載約 10GB 的模型，請耐心等待）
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
    echo [錯誤] 啟動失敗！
    echo.
    echo 請檢查：
    echo 1. Docker Desktop 是否正常運行
    echo 2. 8000 端口是否被佔用
    echo 3. 磁碟空間是否足夠（需要約 15GB）
    echo.
    pause
    exit /b 1
)

echo.
echo ========================================
echo [✓] dots.ocr 服務啟動成功！
echo ========================================
echo.
echo 服務資訊：
echo - 容器名稱: dots-ocr-service
echo - API 端點: http://localhost:8000
echo - 健康檢查: http://localhost:8000/health
echo.
echo 等待服務初始化（約 30-60 秒）...
echo.

REM 等待服務就緒
set /a count=0
:wait_loop
timeout /t 5 /nobreak >nul
set /a count+=1
curl -s http://localhost:8000/health >nul 2>&1
if %errorlevel% equ 0 goto service_ready
if %count% lss 12 goto wait_loop

echo [警告] 服務可能需要更多時間啟動
echo 請稍後手動檢查服務狀態
goto end_script

:service_ready
echo [✓] 服務已就緒！
echo.
echo 您現在可以：
echo 1. 啟動 AI 課輔助教 GUI（執行 start_gui.bat）
echo 2. 在 GUI 中檢查服務狀態
echo 3. 開始處理 PDF 文件
echo.

:end_script
echo ========================================
echo 常用命令：
echo ========================================
echo 查看日誌: docker logs -f dots-ocr-service
echo 停止服務: docker stop dots-ocr-service
echo 重啟服務: docker restart dots-ocr-service
echo 刪除容器: docker rm -f dots-ocr-service
echo ========================================
echo.
pause
