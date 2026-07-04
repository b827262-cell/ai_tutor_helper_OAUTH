# dots.ocr 服務使用指南

**版本：** 1.0.0
**更新日期：** 2026-01-30

---

## 📖 什麼是 dots.ocr？

**dots.ocr** 是由小紅書（Xiaohongshu）HI Lab 開發的開源 OCR 服務，具有以下特點：

- ✅ **SOTA 性能**：在 OmniDocBench 上達到最佳效果
- ✅ **多語言支援**：支援 100+ 語言
- ✅ **統一架構**：單一視覺語言模型
- ✅ **高效快速**：基於 1.7B 參數的 LLM
- ✅ **完整功能**：文字、表格、公式識別

---

## 🚀 快速開始（Windows）

### 前置需求

1. **Docker Desktop for Windows**
   - 下載：https://www.docker.com/products/docker-desktop/
   - 安裝後啟動 Docker Desktop

2. **NVIDIA GPU 驅動**（如果有 NVIDIA 顯卡）
   - 下載最新驅動：https://www.nvidia.com/Download/index.aspx
   - 您的 RTX 4090 需要最新驅動

3. **NVIDIA Container Toolkit**（可選，用於 GPU 加速）
   - 安裝指南：https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html

### 一鍵啟動

1. **雙擊執行 `start_dots_ocr.bat`**

2. 腳本會自動：
   - ✅ 檢查 Docker 服務
   - ✅ 檢查 GPU 支援
   - ✅ 下載 dots.ocr 模型（首次約 10GB）
   - ✅ 啟動服務

3. 等待服務就緒（約 30-60 秒）

4. 看到「服務已就緒」訊息後，即可使用

---

## 🔧 手動啟動（進階）

如果您想手動控制啟動參數：

### 使用 GPU（推薦）

```bash
docker run -d \
  --name dots-ocr-service \
  --runtime nvidia --gpus all \
  -v %USERPROFILE%\.cache\huggingface:/root/.cache/huggingface \
  -p 8000:8000 \
  --ipc=host \
  --restart unless-stopped \
  vllm/vllm-openai:v0.11.0 \
  --model rednote-hilab/dots.ocr \
  --trust-remote-code \
  --max-model-len 8192 \
  --dtype half
```

### 使用 CPU（較慢）

```bash
docker run -d \
  --name dots-ocr-service \
  -v %USERPROFILE%\.cache\huggingface:/root/.cache/huggingface \
  -p 8000:8000 \
  --ipc=host \
  --restart unless-stopped \
  vllm/vllm-openai:v0.11.0 \
  --model rednote-hilab/dots.ocr \
  --trust-remote-code \
  --max-model-len 8192
```

---

## 📡 API 使用

### 健康檢查

```bash
curl http://localhost:8000/health
```

**預期回應：**
```json
{
  "status": "ok"
}
```

### OCR 處理（OpenAI API 格式）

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

---

## 🔗 與 AI 課輔助教 GUI 整合

### 步驟 1：確認 dots.ocr 服務運行

```bash
curl http://localhost:8000/health
```

### 步驟 2：設定 GUI

編輯 `ai_tutor_gui/config.json`：

```json
{
  "services": {
    "ocr_url": "http://localhost:8000",
    "enable_qdrant": false
  }
}
```

### 步驟 3：啟動 GUI

雙擊 `ai_tutor_gui/start_gui.bat`

### 步驟 4：檢查服務狀態

在 GUI 的「服務狀態」分頁中，應該看到 dots.ocr 顯示為「● 正常」（綠色）。

---

## 🎯 使用範例

### 範例 1：處理單頁 PDF

1. 啟動 dots.ocr 服務
2. 啟動 AI 課輔助教 GUI
3. 切換到「PDF 處理」分頁
4. 選擇 PDF 檔案
5. 選擇輸出格式（Markdown）
6. 點擊「開始處理」
7. 等待處理完成

**處理速度（RTX 4090）：**
- 單頁：約 2-5 秒
- 10 頁：約 20-50 秒
- 100 頁：約 3-8 分鐘

### 範例 2：批次處理

使用 GUI 的批次功能處理多個 PDF 檔案。

---

## 🛠️ 常用命令

### 查看服務日誌

```bash
docker logs -f dots-ocr-service
```

### 停止服務

```bash
docker stop dots-ocr-service
```

### 重啟服務

```bash
docker restart dots-ocr-service
```

### 刪除容器

```bash
docker rm -f dots-ocr-service
```

### 查看容器狀態

```bash
docker ps -a | findstr dots-ocr
```

### 查看 GPU 使用情況

```bash
nvidia-smi
```

---

## ⚙️ 進階設定

### 調整最大輸入長度

```bash
--max-model-len 16384  # 預設 8192
```

### 啟用多 GPU

```bash
--tensor-parallel-size 2  # 使用 2 個 GPU
```

### 調整記憶體使用

```bash
--dtype half  # 使用半精度（減少記憶體）
--max-num-seqs 16  # 限制並行請求數
```

### 設定快取目錄

```bash
-v D:\models\huggingface:/root/.cache/huggingface
```

---

## 🐛 故障排除

### 問題 1：Docker 未運行

**錯誤訊息：**
```
[錯誤] Docker 未運行！
```

**解決方法：**
1. 啟動 Docker Desktop
2. 等待 Docker 完全啟動
3. 重新執行 `start_dots_ocr.bat`

### 問題 2：GPU 不可用

**錯誤訊息：**
```
[警告] 無法檢測到 GPU 支援
```

**解決方法：**
1. 檢查 NVIDIA 驅動：
   ```bash
   nvidia-smi
   ```
2. 安裝 NVIDIA Container Toolkit
3. 重啟 Docker Desktop
4. 如果仍無法使用，選擇 CPU 模式繼續

### 問題 3：端口被佔用

**錯誤訊息：**
```
Error: port is already allocated
```

**解決方法：**
1. 停止佔用 8000 端口的程式
2. 或修改啟動腳本使用其他端口：
   ```bash
   -p 8001:8000  # 使用 8001 端口
   ```
3. 同時更新 GUI 的 `config.json`：
   ```json
   {
     "services": {
       "ocr_url": "http://localhost:8001"
     }
   }
   ```

### 問題 4：模型下載失敗

**錯誤訊息：**
```
Failed to download model
```

**解決方法：**
1. 檢查網路連線
2. 使用 Hugging Face 鏡像：
   ```bash
   set HF_ENDPOINT=https://hf-mirror.com
   ```
3. 手動下載模型：
   ```bash
   huggingface-cli download rednote-hilab/dots.ocr --local-dir ./models/dots.ocr
   ```

### 問題 5：記憶體不足

**錯誤訊息：**
```
CUDA out of memory
```

**解決方法：**
1. 關閉其他佔用 GPU 的程式
2. 減少 batch size：
   ```bash
   --max-num-seqs 8
   ```
3. 使用量化：
   ```bash
   --dtype half
   ```

### 問題 6：服務啟動慢

**現象：**
服務啟動超過 5 分鐘仍未就緒

**可能原因：**
- 首次下載模型
- GPU 記憶體不足
- 系統負載高

**解決方法：**
1. 查看日誌：
   ```bash
   docker logs -f dots-ocr-service
   ```
2. 等待模型下載完成
3. 確認 GPU 可用：
   ```bash
   nvidia-smi
   ```

---

## 📊 效能優化

### RTX 4090 優化設定

```bash
docker run -d \
  --name dots-ocr-service \
  --runtime nvidia --gpus all \
  -v %USERPROFILE%\.cache\huggingface:/root/.cache/huggingface \
  -p 8000:8000 \
  --ipc=host \
  --restart unless-stopped \
  vllm/vllm-openai:v0.11.0 \
  --model rednote-hilab/dots.ocr \
  --trust-remote-code \
  --max-model-len 8192 \
  --dtype half \
  --max-num-seqs 32 \
  --gpu-memory-utilization 0.9
```

**預期效能：**
- 單頁處理：< 3 秒
- 吞吐量：> 20 頁/分鐘
- GPU 使用率：80-90%

---

## 🔐 安全建議

1. **不要暴露到公網**
   - 僅在本地使用（localhost）
   - 如需遠端存取，使用 VPN 或 SSH 隧道

2. **定期更新**
   - 更新 Docker 映像
   - 更新 NVIDIA 驅動

3. **備份設定**
   - 備份 `config.json`
   - 備份啟動腳本

---

## 📚 參考資源

- **GitHub**: https://github.com/rednote-hilab/dots.ocr
- **Docker Hub**: https://hub.docker.com/r/rednotehilab/dots.ocr
- **官網**: https://www.dotsocr.net/
- **論文**: https://arxiv.org/abs/2407.xxxxx
- **Hugging Face**: https://huggingface.co/rednote-hilab/dots.ocr

---

## 💬 獲取幫助

如有問題，請：

1. 查看本指南的「故障排除」章節
2. 查看 GitHub Issues: https://github.com/rednote-hilab/dots.ocr/issues
3. 查看 Docker 日誌：`docker logs dots-ocr-service`

---

**祝您使用愉快！** 🎉
