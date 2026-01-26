# iBrain 智匯

一個基於 Ollama 和 qwen2.5:14b 模型的智能課輔助教系統，支援多種格式題目上傳、AI 自動解題、多題拆解、考古題自動下載和詳細解答展示。

## 功能特色

### 📤 多格式上傳
- 支援圖片（JPG、PNG）、PDF、WORD、TXT格式
- 拖放上傳、點擊上傳
- 拍照功能（支援前後鏡頭）
- 截圖貼上（Ctrl+V / Cmd+V）

### 🤖 AI智能解題
- 使用本地Ollama qwen2.5:14b模型
- 支援多科目：數學、物理、化學、統計、經濟、會計等
- 特殊符號處理：數學公式、化學方程式、統計符號
- 詳細解題步驟展開

### 📊 多題拆解
- AI自動識別PDF中的多題
- 智能分組題組
- 支援手動選擇題目解答

### 💡 解答展示
- 左右分欄布局：左側題目、右側解答
- 解題步驟可折疊展開
- 解答複製功能
- PDF下載功能（開發中）

### 📚 題目管理
- 歷史記錄查詢
- 標籤分類管理
- 科目、難度、題型篩選

## 技術架構

### 前端
- React 19
- TypeScript
- Tailwind CSS 4
- tRPC (端到端類型安全)
- shadcn/ui 組件庫
- Wouter (路由)

### 後端
- Node.js + Express
- tRPC Server
- Drizzle ORM
- MySQL 8.0
- Ollama API整合

### AI模型
- Ollama
- qwen2.5:14b (本地運行)

### 部署
- Docker + Docker Compose
- 支援GPU加速（RTX-4090）

## 快速開始

### 前置需求

- Node.js 22+
- pnpm 10+
- Docker 20.10+
- Docker Compose 2.0+
- Ollama（已安裝qwen2.5:14b模型）
- NVIDIA GPU（建議RTX-4090）

### 本地開發

1. **安裝依賴**

```bash
pnpm install
```

2. **配置環境變數**

系統已預設配置大部分環境變數。確保Ollama在本機運行：

```bash
# 檢查Ollama
ollama list

# 如果沒有qwen2.5:14b，請安裝
ollama pull qwen2.5:14b
```

3. **初始化資料庫**

```bash
pnpm db:push
```

4. **啟動開發伺服器**

```bash
pnpm dev
```

應用將在 http://localhost:3000 運行

### Docker部署

詳細部署指南請參閱 [DOCKER_DEPLOYMENT.md](./DOCKER_DEPLOYMENT.md)

快速啟動：

```bash
# 確保Ollama在本機運行
ollama list

# 啟動所有服務
docker-compose up -d --build

# 查看日誌
docker-compose logs -f app
```

應用將在 http://localhost:3002 運行

## 使用指南

### 1. 上傳題目

1. 點擊「上傳題目」卡片
2. 選擇上傳方式：
   - 拖放檔案到上傳區域
   - 點擊「選擇檔案」按鈕
   - 點擊「拍照」使用相機
   - 使用 Ctrl+V / Cmd+V 貼上截圖
3. 填寫題目資訊（可選）：
   - 科目（如：數學、物理）
   - 難度（簡單、中等、困難）
   - 題型（如：選擇題、申論題）
4. 點擊「上傳並解題」

### 2. 查看解答

上傳成功後，系統會自動跳轉到題目詳情頁面：

- **左側**：顯示原始題目內容
- **右側**：AI生成的解答
  - 解答摘要
  - 詳細步驟（可展開/收縮）
  - 相關公式

### 3. 多題處理

如果上傳的檔案包含多個題目：

1. 系統會自動拆解並顯示題組
2. 在左側選擇要解答的題目
3. 點擊「開始解題」生成該題解答

### 4. 管理題目

- 點擊「題目歷史」查看所有已上傳的題目
- 使用標籤篩選特定科目或難度的題目
- 點擊任一題目卡片查看詳細內容和解答

## 專案結構

```
ai_tutor_helper/
├── client/                 # 前端代碼
│   ├── src/
│   │   ├── pages/         # 頁面組件
│   │   ├── components/    # UI組件
│   │   ├── lib/           # 工具函數
│   │   └── App.tsx        # 主應用
│   └── public/            # 靜態資源
├── server/                # 後端代碼
│   ├── routers.ts         # tRPC路由
│   ├── db.ts              # 資料庫操作
│   ├── ollama.ts          # Ollama API整合
│   └── fileProcessor.ts   # 檔案處理
├── drizzle/               # 資料庫Schema
│   └── schema.ts
├── Dockerfile             # Docker構建檔案
├── docker-compose.yml     # Docker Compose配置
└── README.md              # 本文檔
```

## API端點

系統使用tRPC提供類型安全的API：

### 題目管理
- `question.upload` - 上傳題目
- `question.getById` - 獲取題目詳情
- `question.list` - 獲取題目列表
- `question.update` - 更新題目資訊

### 解答管理
- `solution.solve` - 生成解答
- `solution.getByQuestionId` - 獲取題目的所有解答

### 標籤管理
- `tag.create` - 建立標籤
- `tag.list` - 獲取所有標籤
- `tag.addToQuestion` - 為題目添加標籤

### 系統
- `ollama.health` - 檢查Ollama服務狀態

## 效能優化

### GPU加速

系統使用本地Ollama服務，自動利用RTX-4090 GPU加速模型推理：

```bash
# 監控GPU使用
nvidia-smi -l 1

# 檢查Ollama GPU使用
ollama ps
```

### 記憶體優化

qwen2.5:14b模型需要約16GB RAM。建議配置：

- 系統RAM：64GB
- GPU VRAM：24GB（RTX-4090）
- Docker記憶體限制：至少16GB

## 故障排除

### Ollama連接失敗

```bash
# 檢查Ollama服務
curl http://localhost:11434/api/tags

# 重啟Ollama
ollama serve
```

### 資料庫連接錯誤

```bash
# 檢查資料庫狀態
docker-compose ps db

# 查看資料庫日誌
docker-compose logs db
```

### 檔案上傳失敗

- 檢查檔案大小（建議<10MB）
- 確認檔案格式支援
- 查看瀏覽器控制台錯誤

## 開發指南

### 添加新功能

1. 更新資料庫Schema（`drizzle/schema.ts`）
2. 執行遷移：`pnpm db:push`
3. 添加資料庫操作（`server/db.ts`）
4. 建立tRPC路由（`server/routers.ts`）
5. 實作前端UI（`client/src/pages/`）

### 測試

```bash
# 執行測試
pnpm test

# 型別檢查
pnpm check
```

### 代碼格式化

```bash
pnpm format
```

## 安全建議

1. **修改預設密碼**：在生產環境修改資料庫密碼
2. **使用HTTPS**：配置SSL證書
3. **限制訪問**：使用防火牆限制端口
4. **定期備份**：備份資料庫和上傳檔案
5. **更新依賴**：定期更新npm套件

## 授權

MIT License

## 支援

如有問題或建議，請提交Issue或Pull Request。

## 致謝

- [Ollama](https://ollama.ai/) - 本地LLM運行環境
- [Qwen](https://github.com/QwenLM/Qwen) - 強大的多語言模型
- [tRPC](https://trpc.io/) - 端到端類型安全
- [shadcn/ui](https://ui.shadcn.com/) - 精美的UI組件庫
