# iBrain 智匯 - 本地部署指南

## 🚀 快速開始

### 前置需求

1. **Docker Desktop** (已安裝並運行)
2. **Ollama** (已安裝並運行在本地)
3. **已下載的模型**：qwen2.5:14b

### 部署步驟

#### 1. 確認Ollama運行狀態

```bash
# 確認Ollama服務正在運行
ollama list

# 應該看到 qwen2.5:14b 模型
```

#### 2. 解壓專案檔案

將下載的部署包解壓到任意目錄，例如：
```bash
cd ~/Projects
unzip ai_tutor_helper_deploy.zip
cd ai_tutor_helper
```

#### 3. 配置環境變數

複製環境變數範例檔案：
```bash
cp .env.example .env
```

編輯 `.env` 檔案，**必須修改**以下變數：

```bash
# Manus API金鑰（如果要使用Manus AI GPT-4o）
BUILT_IN_FORGE_API_KEY=your_manus_api_key_here

# 資料庫密碼（建議修改為強密碼）
MYSQL_ROOT_PASSWORD=your_secure_password_here
DATABASE_URL=mysql://root:your_secure_password_here@db:3306/ai_tutor
```

**取得Manus API金鑰：**
1. 登入 https://manus.im
2. 進入設定 → API金鑰
3. 建立新的API金鑰
4. 複製並貼到 `.env` 檔案中

#### 4. 啟動服務

```bash
# 啟動所有服務（前端、後端、資料庫）
docker-compose up -d

# 查看服務狀態
docker-compose ps

# 查看日誌（如果有問題）
docker-compose logs -f
```

#### 5. 訪問應用

打開瀏覽器訪問：
- **前端介面**：http://localhost:3002
- **後端API**：http://localhost:5000

#### 6. 初始化資料庫

首次啟動時，資料庫會自動初始化。如果需要手動執行：

```bash
# 進入後端容器
docker-compose exec app sh

# 執行資料庫遷移
pnpm db:push

# 退出容器
exit
```

---

## 🔧 常見問題

### Q1: Ollama無法連接

**症狀**：選擇「本地Ollama」模式時顯示錯誤

**解決方案**：
```bash
# 1. 確認Ollama正在運行
ollama list

# 2. 確認Ollama監聽正確的端口
# 在 docker-compose.yml 中，app服務使用 host.docker.internal:11434 連接

# 3. Windows/Mac用戶：確保Docker Desktop的設置中啟用了「Use the WSL 2 based engine」
```

### Q2: 資料庫連接失敗

**症狀**：應用啟動時顯示資料庫連接錯誤

**解決方案**：
```bash
# 1. 檢查資料庫容器狀態
docker-compose ps

# 2. 查看資料庫日誌
docker-compose logs db

# 3. 確認 .env 中的 DATABASE_URL 與 docker-compose.yml 中的密碼一致

# 4. 重新啟動服務
docker-compose restart
```

### Q3: 前端無法訪問

**症狀**：http://localhost:3002 無法打開

**解決方案**：
```bash
# 1. 檢查端口是否被佔用
# Windows:
netstat -ano | findstr :3002

# Mac/Linux:
lsof -i :3002

# 2. 如果端口被佔用，修改 docker-compose.yml 中的端口映射
# 將 "3002:3000" 改為 "3003:3000"（或其他未使用的端口）

# 3. 重新啟動
docker-compose down
docker-compose up -d
```

### Q4: Manus AI無法使用

**症狀**：選擇「Manus AI」模式時顯示錯誤

**解決方案**：
1. 確認 `.env` 中的 `BUILT_IN_FORGE_API_KEY` 已正確設定
2. 確認API金鑰有效且有足夠的額度
3. 檢查網路連接是否正常

---

## 📊 服務管理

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
# 查看所有服務日誌
docker-compose logs -f

# 查看特定服務日誌
docker-compose logs -f app
docker-compose logs -f db
```

### 更新代碼
```bash
# 1. 停止服務
docker-compose down

# 2. 更新代碼（如果從Git拉取）
git pull

# 3. 重新構建並啟動
docker-compose up -d --build
```

---

## 🔒 安全建議

1. **修改預設密碼**：務必修改 `.env` 中的資料庫密碼
2. **保護API金鑰**：不要將 `.env` 檔案提交到版本控制系統
3. **防火牆設定**：如果需要從外網訪問，請配置防火牆規則
4. **定期備份**：定期備份資料庫數據

### 資料庫備份

```bash
# 備份資料庫
docker-compose exec db mysqldump -u root -p ai_tutor > backup_$(date +%Y%m%d).sql

# 恢復資料庫
docker-compose exec -T db mysql -u root -p ai_tutor < backup_20260120.sql
```

---

## 📈 效能優化

### 針對RTX-4090優化Ollama

在您的本地電腦上（非Docker容器內）：

```bash
# 設定Ollama使用GPU
export OLLAMA_GPU_LAYERS=50

# 設定並行請求數
export OLLAMA_NUM_PARALLEL=4

# 設定上下文長度
export OLLAMA_NUM_CTX=4096

# 重啟Ollama服務
# Windows: 從任務管理器重啟Ollama
# Mac/Linux: 
killall ollama
ollama serve
```

---

## 🆘 需要幫助？

如果遇到問題：

1. 查看日誌：`docker-compose logs -f`
2. 檢查Docker狀態：`docker-compose ps`
3. 確認環境變數：`cat .env`
4. 查看Ollama狀態：`ollama list`

---

## 📝 系統架構

```
┌─────────────────────────────────────────┐
│         瀏覽器 (localhost:3002)          │
└─────────────────┬───────────────────────┘
                  │
┌─────────────────▼───────────────────────┐
│      前端容器 (React + Vite)             │
│      端口: 3000 (映射到 3002)            │
└─────────────────┬───────────────────────┘
                  │
┌─────────────────▼───────────────────────┐
│   後端容器 (Node.js + tRPC + Express)   │
│      端口: 5000                          │
└─────────┬───────────────┬───────────────┘
          │               │
┌─────────▼─────┐  ┌──────▼──────────────┐
│ MySQL容器     │  │ 本地Ollama服務      │
│ 端口: 3307    │  │ 端口: 11434         │
│ (映射到3307)  │  │ (host.docker...)    │
└───────────────┘  └─────────────────────┘
```

---

## 🎯 使用建議

### 選擇AI模式

- **本地Ollama**：適合日常練習、隱私敏感內容、離線使用
- **Manus AI (GPT-4o)**：適合複雜推理、需要更高準確度的問題

### 選擇教學模式

- **引導式教學（預設）**：透過提問引導學生思考，培養解題能力
- **直接解答**：快速獲得完整答案和步驟

### 提示系統

在引導式教學模式下，可以使用三級提示：
- 👁️ **小提示**：方向性引導
- 👋 **更多幫助**：具體的下一步
- 📖 **詳細引導**：完整的步驟說明

---

## 📞 聯絡資訊

如有任何問題或建議，請聯繫開發團隊。

祝您使用愉快！🎉
