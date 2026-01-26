# iBrain 智匯 - Docker部署指南

本文檔說明如何使用Docker在本地端部署 iBrain 智匯系統。

## 系統需求

- Docker 20.10+
- Docker Compose 2.0+
- Ollama (已安裝並運行在本機)
- 至少16GB RAM
- NVIDIA GPU (RTX-4090) 配備CUDA支援

## 前置準備

### 1. 確認Ollama運行狀態

確保Ollama已在本機運行並可訪問：

```bash
# 檢查ollama服務
curl http://localhost:11434/api/tags

# 確認qwen2.5:14b模型已安裝
ollama list | grep qwen2.5:14b
```

如果模型未安裝，請執行：

```bash
ollama pull qwen2.5:14b
```

### 2. 配置環境變數

系統已預設配置大部分環境變數。對於Docker部署，您只需要設定以下變數：

**資料庫配置**（可選，使用預設值即可）：
- `DB_ROOT_PASSWORD`: MySQL root密碼（預設：rootpassword）
- `DB_NAME`: 資料庫名稱（預設：ai_tutor）
- `DB_USER`: 資料庫使用者（預設：aiuser）
- `DB_PASSWORD`: 資料庫密碼（預設：aipassword）

**Ollama配置**：
- `OLLAMA_BASE_URL`: Ollama API端點（預設：http://host.docker.internal:11434）

## 部署步驟

### 1. 構建並啟動服務

在專案根目錄執行：

```bash
# 構建並啟動所有服務
docker-compose up -d --build

# 查看服務狀態
docker-compose ps

# 查看日誌
docker-compose logs -f app
```

### 2. 初始化資料庫

首次啟動時，資料庫會自動初始化。等待約30秒讓資料庫完全啟動。

### 3. 訪問應用

應用將在以下端口運行：

- **前端/後端**: http://localhost:3002
- **MySQL資料庫**: localhost:3307

## 端口配置

系統使用以下端口，避開了您現有的Docker服務：

| 服務 | 內部端口 | 外部端口 | 說明 |
|------|---------|---------|------|
| AI Tutor App | 5000 | 3002 | 前端和後端API |
| MySQL | 3306 | 3307 | 資料庫 |
| Ollama | 11434 | 11434 | 本機Ollama服務 |

## 管理命令

### 啟動服務
```bash
docker-compose up -d
```

### 停止服務
```bash
docker-compose down
```

### 重啟服務
```bash
docker-compose restart
```

### 查看日誌
```bash
# 所有服務
docker-compose logs -f

# 僅應用服務
docker-compose logs -f app

# 僅資料庫
docker-compose logs -f db
```

### 進入容器
```bash
# 進入應用容器
docker-compose exec app sh

# 進入資料庫容器
docker-compose exec db bash
```

### 清理並重新部署
```bash
# 停止並移除所有容器、網路
docker-compose down

# 移除所有數據卷（注意：會刪除資料庫數據）
docker-compose down -v

# 重新構建並啟動
docker-compose up -d --build
```

## 資料持久化

系統使用Docker volumes持久化數據：

- `mysql_data`: MySQL資料庫數據
- `app_storage`: 應用上傳的檔案

這些數據在容器重啟後會保留。

## Ollama連接

Docker容器使用 `host.docker.internal` 連接到本機的Ollama服務。這需要：

1. Ollama在本機（非Docker）運行
2. Ollama監聽 `0.0.0.0:11434` 或 `localhost:11434`

如果連接失敗，請檢查：

```bash
# 檢查Ollama是否運行
ps aux | grep ollama

# 檢查Ollama端口
netstat -tulpn | grep 11434

# 測試連接
curl http://localhost:11434/api/tags
```

## GPU支援

如果您想在Docker容器內使用GPU（可選），需要：

1. 安裝NVIDIA Container Toolkit
2. 修改docker-compose.yml添加GPU支援：

```yaml
services:
  app:
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

**注意**：由於Ollama運行在本機，GPU已經可用，通常不需要在容器內配置GPU。

## 故障排除

### 1. 無法連接到Ollama

**錯誤**: `Failed to connect to Ollama`

**解決方案**:
- 確認Ollama在本機運行：`ollama list`
- 檢查防火牆設置
- 確認OLLAMA_BASE_URL正確

### 2. 資料庫連接失敗

**錯誤**: `Database connection failed`

**解決方案**:
- 等待資料庫完全啟動（約30秒）
- 檢查資料庫容器狀態：`docker-compose ps db`
- 查看資料庫日誌：`docker-compose logs db`

### 3. 端口衝突

**錯誤**: `Port already in use`

**解決方案**:
- 修改docker-compose.yml中的端口映射
- 停止衝突的服務

### 4. 記憶體不足

**錯誤**: `Out of memory`

**解決方案**:
- 確保系統至少有16GB可用RAM
- 調整Docker的記憶體限制
- 考慮使用較小的Ollama模型

## 效能優化

### RTX-4090 GPU優化

Ollama會自動使用GPU加速。確認GPU使用：

```bash
# 監控GPU使用
nvidia-smi -l 1

# 檢查Ollama GPU使用
ollama ps
```

### 調整並發設定

在docker-compose.yml中添加環境變數：

```yaml
environment:
  OLLAMA_NUM_PARALLEL: 1  # 並發請求數
  OLLAMA_MAX_LOADED_MODELS: 1  # 同時載入的模型數
```

## 安全建議

1. **修改預設密碼**: 在生產環境中修改資料庫密碼
2. **使用HTTPS**: 配置反向代理（如Nginx）提供HTTPS
3. **限制訪問**: 使用防火牆限制端口訪問
4. **定期備份**: 備份資料庫和上傳的檔案

## 備份與恢復

### 備份資料庫

```bash
docker-compose exec db mysqldump -u root -p ai_tutor > backup.sql
```

### 恢復資料庫

```bash
docker-compose exec -T db mysql -u root -p ai_tutor < backup.sql
```

## 更新應用

```bash
# 拉取最新代碼
git pull

# 重新構建並啟動
docker-compose up -d --build

# 執行資料庫遷移（如有需要）
docker-compose exec app pnpm db:push
```

## 支援

如遇問題，請檢查：
1. Docker日誌：`docker-compose logs`
2. Ollama日誌：`ollama logs`
3. 系統資源使用：`docker stats`
