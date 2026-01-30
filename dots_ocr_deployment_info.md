# dots.ocr 服務部署資訊

## 官方資訊

- **GitHub**: https://github.com/rednote-hilab/dots.ocr
- **Docker Hub**: https://hub.docker.com/r/rednotehilab/dots.ocr
- **官網**: https://www.dotsocr.net/
- **模型**: rednote-hilab/dots.ocr (Hugging Face)

## Docker 部署方式

### 方式 1：使用官方 Docker 映像（推薦）

從 vLLM 0.11.0 開始，dots.ocr 已經整合到 vLLM 中：

```bash
docker run --runtime nvidia --gpus all \
    -v ~/.cache/huggingface:/root/.cache/huggingface \
    -p 8000:8000 \
    --ipc=host \
    vllm/vllm-openai:v0.11.0 \
    --model rednote-hilab/dots.ocr \
    --trust-remote-code \
    --max-model-len 8192
```

### 方式 2：使用 dots.ocr 官方映像

```bash
docker pull rednotehilab/dots.ocr:vllm-openai-v0.9.1

docker run --runtime nvidia --gpus all \
    -v ~/.cache/huggingface:/root/.cache/huggingface \
    -p 8000:8000 \
    --ipc=host \
    rednotehilab/dots.ocr:vllm-openai-v0.9.1
```

## API 端點

部署後，服務會在 `http://localhost:8000` 提供 OpenAI 相容的 API：

### 健康檢查
```bash
curl http://localhost:8000/health
```

### OCR 處理（OpenAI Chat Completions API）
```bash
curl http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "rednote-hilab/dots.ocr",
    "messages": [
      {
        "role": "user",
        "content": [
          {"type": "text", "text": "請識別這張圖片中的文字"},
          {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,..."}}
        ]
      }
    ]
  }'
```

## 系統需求

- **GPU**: NVIDIA GPU（建議 RTX 4090 或更高）
- **VRAM**: 至少 8GB（建議 16GB+）
- **Docker**: 支援 NVIDIA Container Toolkit
- **磁碟空間**: 約 15GB（模型下載）

## Windows 部署注意事項

1. 需要安裝 **Docker Desktop for Windows**
2. 需要安裝 **NVIDIA Container Toolkit**
3. 需要啟用 **WSL 2**

## 與 AI 課輔助教 GUI 整合

部署後，在 GUI 的 `config.json` 中設定：

```json
{
  "services": {
    "ocr_url": "http://localhost:8000",
    "enable_qdrant": false
  }
}
```

## 模型下載

首次啟動時，Docker 會自動從 Hugging Face 下載模型（約 10GB）。

如果下載速度慢，可以使用鏡像站：

```bash
export HF_ENDPOINT=https://hf-mirror.com
```

## 效能優化

- 使用 `--tensor-parallel-size` 參數啟用多 GPU
- 調整 `--max-model-len` 控制最大輸入長度
- 使用 `--dtype half` 減少記憶體使用

## 故障排除

### 問題 1：GPU 不可用
確認 NVIDIA 驅動和 Docker GPU 支援：
```bash
nvidia-smi
docker run --rm --gpus all nvidia/cuda:11.8.0-base-ubuntu22.04 nvidia-smi
```

### 問題 2：模型下載失敗
手動下載模型：
```bash
huggingface-cli download rednote-hilab/dots.ocr --local-dir ./models/dots.ocr
```

### 問題 3：記憶體不足
減少 batch size 或使用量化：
```bash
--max-num-seqs 16 --dtype half
```
