# AI-SmartBook-R1#4 Agent Workflow Runbook

建立日期：2026-07-04  
適用專案：AI-SmartBook-R1#4 / AI-SmartBook-R1-PR4  
來源專案：`/home/b822726/project/ai_tutor_helper_20260704_TUFA16`  
目標專案：`/home/b822726/project/AI-SmartBook-R1-PR4`

---

## 1. 目的

本文件作為 AI-SmartBook-R1#4 後續工程執行依據，目標是將來源專案 `ai_tutor_helper_20260704_TUFA16` 中已完成或可參考的功能，依模組化方式逐步整合到 `AI-SmartBook-R1-PR4`。

本工程不採用一次性大搬移，而採用以下原則：

1. 先理解來源專案功能。
2. 再建立功能地圖。
3. 再比對目標專案現況。
4. 再依功能逐步搬移。
5. 每一階段完成後都必須測試。
6. 每一階段完成後都必須回報修改檔案、測試結果與風險。

---

## 2. 五工具角色分工

| 工具 | 角色 | 主要任務 | 不建議做 |
|---|---|---|---|
| Hermes | 專案 PM / 功能地圖 / 知識庫 | 功能清單、搬移順序、測試 checklist、進度紀錄 | 直接大量修改程式 |
| OpenClaw | 工程施工 / GitHub 安裝 / 大範圍搬移 | clone、掃 repo、比對檔案、搬移模組、產生 patch | 一次全搬、同時改太多 |
| AGY | 架構顧問 / 跨專案推演 | 比對來源與目標架構、模組化建議、風險判斷 | 直接在主分支大改 |
| Claude Code | 前端重構 / UI 修正 | React、Tailwind、Reader layout、panel 狀態、手機版 | 大量 DB migration 或後端架構改動 |
| Codex CLI | 精準 patch / 測試驗證 | 小範圍修補、跑測試、git diff、commit 前檢查 | 沒有規格時自行發散 |

簡化角色：

```text
Hermes      = 專案 PM / 功能地圖 / 知識庫
OpenClaw    = GitHub 專案安裝 / 大範圍工程搬移
AGY         = 跨專案架構推演 / 多步驟自主分析
Claude Code = UI / 前端重構 / React 邏輯修正 / 可讀性整理
Codex CLI   = 精準 patch / 測試 / Git diff / 小步提交
```

---

## 3. 整體流程圖

```mermaid
flowchart TD
    SRC["來源專案<br>/home/b822726/project/ai_tutor_helper_20260704_TUFA16"]
    DST["目標專案<br>/home/b822726/project/AI-SmartBook-R1-PR4<br>AI-SmartBook-R1#4"]

    SRC --> H["Hermes<br>功能盤點 / PM / 文件"]
    SRC --> AGY["AGY<br>跨專案架構理解 / 大方向推演"]
    SRC --> OC["OpenClaw<br>掃 repo / 搬移功能 / GitHub 整合"]

    H --> PLAN["功能地圖<br>搬移順序<br>測試清單"]
    AGY --> ARCH["架構差異分析<br>模組化建議<br>風險判斷"]
    OC --> PATCH1["第一批工程 patch"]

    PLAN --> CC["Claude Code<br>前端 UI / React / Reader 修正"]
    ARCH --> CC
    PATCH1 --> CC

    CC --> CODEX["Codex CLI<br>小步 patch / 測試 / git diff"]
    CODEX --> DST

    DST --> TEST["測試<br>Books / Reader / PDF / Mobile / Panel"]
    TEST --> H
```

---

## 4. 建議執行順序

### 第 0 階段：只讀分析

主要工具：Hermes、AGY  
目的：先建立功能地圖與架構差異分析，不修改檔案。

輸出：

1. 來源專案功能地圖。
2. 目標專案現有功能地圖。
3. 缺少功能清單。
4. 功能搬移優先順序。
5. 每個功能的測試方式。
6. 第一個 OpenClaw 施工任務。
7. 第一個 Claude Code UI 修正任務。
8. 第一個 Codex CLI 驗證任務。

### 第 1 階段：基礎頁面搬移

主要工具：OpenClaw  
輔助工具：Codex CLI

處理範圍：

1. 書籍列表能否開啟。
2. 單書頁能否開啟。
3. PDF 是否正常載入。
4. 手機 PDF 是否正常。

不處理：

1. AI 問答。
2. RAG。
3. 後台管理。
4. DB migration。
5. 知識點完成狀態。

### 第 2 階段：Reader 與 Panel 修正

主要工具：Claude Code  
輔助工具：Codex CLI

處理範圍：

1. PDF Reader layout。
2. 手機 RWD。
3. 進度 panel。
4. 知識點 panel。
5. 知識點 panel 反白不可點問題。

### 第 3 階段：狀態與 API 整合

主要工具：OpenClaw  
輔助工具：Codex CLI

處理範圍：

1. 知識點完成狀態。
2. Reader progress API。
3. student API。
4. admin API。
5. 必要 DB schema 對應。

### 第 4 階段：後台與上傳功能

主要工具：OpenClaw  
輔助工具：AGY、Codex CLI

處理範圍：

1. 後台管理。
2. 書籍上傳。
3. PDF 檔案管理。
4. reader_toc。
5. files tab。
6. Q&A 管理。

### 第 5 階段：AI / RAG / Embedding

主要工具：AGY、OpenClaw  
輔助工具：Codex CLI

處理範圍：

1. Ask AI。
2. Gemini。
3. RAG。
4. Embedding。
5. 環境變數。
6. 成本與 fallback 策略。

### 第 6 階段：全站測試與提交前檢查

主要工具：Codex CLI  
輔助工具：Hermes

處理範圍：

1. `pnpm install`。
2. `pnpm test`。
3. `pnpm build`。
4. `git diff`。
5. 測試紀錄。
6. commit message 建議。

---

## 5. 功能搬移優先順序

| 順序 | 功能 | 優先原因 | 主要工具 |
|---|---|---|---|
| 1 | 書籍列表 | 最容易驗證，入口功能 | OpenClaw |
| 2 | 單書頁 | Reader 前置頁 | OpenClaw |
| 3 | PDF Reader | 核心閱讀功能 | OpenClaw / Claude Code |
| 4 | 手機 PDF | 目前已知問題風險高 | Claude Code |
| 5 | 進度 panel | 可獨立測試 | Claude Code |
| 6 | 知識點 panel | 目前有反白不可點問題 | Claude Code |
| 7 | 知識點完成狀態 | 涉及 API / DB 狀態 | OpenClaw / Codex CLI |
| 8 | 筆記功能 | 涉及 Reader interaction | Claude Code |
| 9 | Ask AI | 涉及 AI provider 與成本 | AGY / OpenClaw |
| 10 | 後台 / 上傳 / reader_toc | 管理端整合複雜 | OpenClaw |
| 11 | RAG / Embedding | 成本與環境變數最多 | AGY / OpenClaw |

---

## 6. 工程安全規則

所有工具都必須遵守：

1. 不要一次搬全部功能。
2. 不要同時讓多個工具修改同一批檔案。
3. 不修改 Nginx，除非使用者明確要求。
4. 不覆蓋 `.env`。
5. 不提交 secrets、token、API key。
6. 不修改 production 資料庫。
7. 不刪除既有 repo。
8. 不自動 push GitHub。
9. 每次施工前必須確認 `git status --short`。
10. 每次施工後必須回報 `git diff --stat`。
11. 每個階段只處理明確範圍。
12. 失敗時停止並回報錯誤，不自行重構大範圍程式。

---

## 7. 開工前檢查指令

```bash
hostname
whoami
pwd

cd /home/b822726/project/AI-SmartBook-R1-PR4

git remote -v
git branch --show-current
git status --short
git log --oneline -5

node -v
pnpm -v || true
corepack --version || true
```

若 `git status --short` 有輸出，必須先回報，不可直接施工。

---

## 8. Hermes 指令模板

```text
你是 AI-SmartBook-R1#4 的專案 PM。

請分析來源專案：

/home/b822726/project/ai_tutor_helper_20260704_TUFA16

與目標專案：

/home/b822726/project/AI-SmartBook-R1-PR4

目前只做分析，不修改任何檔案。

請產出：

1. 來源專案功能地圖。
2. 目標專案現有功能地圖。
3. 缺少功能清單。
4. 功能搬移優先順序。
5. 每個功能的測試方式。
6. 建議交給 OpenClaw 的第一個施工任務。
7. 建議交給 Claude Code 的第一個 UI 修正任務。
8. 建議交給 Codex CLI 的第一個驗證任務。

請特別標出以下功能：

- 書籍列表
- 單書頁
- PDF Reader
- 手機 PDF
- 進度 panel
- 知識點 panel
- 知識點完成狀態
- 筆記功能
- Ask AI
- 後台管理
- 上傳功能
- reader_toc
- API routes
- DB schema
- AI / Gemini / RAG / embedding
```

---

## 9. AGY 指令模板

```text
你是 AI-SmartBook-R1#4 的架構分析 Agent。

請只讀分析，不修改檔案。

來源專案：

/home/b822726/project/ai_tutor_helper_20260704_TUFA16

目標專案：

/home/b822726/project/AI-SmartBook-R1-PR4

請完成：

1. 比對兩個專案的目錄架構。
2. 判斷來源專案功能如何模組化搬入目標專案。
3. 找出前端、後端、API、DB、AI 模組的邊界。
4. 判斷哪些功能可以獨立搬移。
5. 判斷哪些功能不可獨立搬移，因為牽涉 API / DB / state。
6. 特別分析：
   - PDF Reader
   - 手機 PDF
   - 進度 panel
   - 知識點 panel 反白不可點
   - 知識點完成狀態
7. 產出建議工程順序。
8. 產出風險清單。
9. 不要修改檔案、不要安裝套件、不要啟動服務、不要 commit、不要 push。
```

---

## 10. OpenClaw 指令模板

```text
你現在是 AI-SmartBook-R1#4 的工程施工 Agent。

來源專案：

/home/b822726/project/ai_tutor_helper_20260704_TUFA16

目標專案：

/home/b822726/project/AI-SmartBook-R1-PR4

請先不要修改程式碼，先做工程比對。

請完成以下任務：

1. 掃描來源專案與目標專案的目錄結構。
2. 比對兩邊 package.json、workspace、前端 app、後端 API、DB schema。
3. 找出來源專案中「書籍列表 / 單書頁 / PDF Reader / 進度 panel / 知識點 panel」相關檔案。
4. 找出目標專案中最適合整合的位置。
5. 請產生第一階段施工計畫，只處理：
   - 書籍列表能否開啟
   - 單書頁能否開啟
   - PDF 是否正常載入
   - 手機 PDF 是否正常
6. 請不要一次搬 AI、後台、DB migration、知識點完成狀態。
7. 請不要修改 Nginx。
8. 請不要覆蓋 `.env`。
9. 請不要刪除任何既有檔案。
10. 請不要自動 commit 或 push。
11. 完成分析後請回報：
    - 來源檔案清單
    - 目標檔案清單
    - 需要新增的檔案
    - 需要修改的檔案
    - 風險點
    - 第一個最小可施工 patch 建議
```

---

## 11. Claude Code 指令模板

```text
你是 AI-SmartBook-R1#4 的前端修正 Agent。

目標專案：

/home/b822726/project/AI-SmartBook-R1-PR4

請只處理前端 UI / React / Reader / Mobile / Panel 狀態問題。

本階段重點：

1. PDF Reader 是否正常載入。
2. 手機 PDF 是否正常顯示。
3. 進度 panel 是否正常。
4. 知識點 panel 是否反白不可點。
5. 知識點 panel 的 disabled state、click handler、API loading state 是否正確。

限制：

1. 不要修改 DB schema。
2. 不要修改 Nginx。
3. 不要覆蓋 `.env`。
4. 不要大範圍重構。
5. 不要同時修改無關頁面。
6. 每次修正後請回報：
   - 修改檔案
   - 修正原因
   - 測試方式
   - git diff 摘要
```

---

## 12. Codex CLI 指令模板

```text
你是 AI-SmartBook-R1#4 的精準 patch 與測試 Agent。

目標專案：

/home/b822726/project/AI-SmartBook-R1-PR4

請先檢查：

cd /home/b822726/project/AI-SmartBook-R1-PR4

git status --short
git diff --stat
node -v
pnpm -v

本階段任務：

1. 只針對指定問題做小範圍 patch。
2. 修完後執行可用測試，例如：
   - pnpm install
   - pnpm test
   - pnpm build
   - pnpm --filter AI-Stu-R1 dev -- --host 0.0.0.0
3. 回報：
   - 修改檔案
   - 測試結果
   - git diff --stat
   - 是否建議 commit
   - commit message 建議

限制：

1. 不要自行擴大任務。
2. 不要修改 secrets。
3. 不要自動 push。
4. 如果 build/test 失敗，請回報錯誤並提出最小修正建議。
```

---

## 13. 測試清單

### 13.1 基礎頁面

| 項目 | 測試方式 | 預期結果 |
|---|---|---|
| 書籍列表 | 開啟 `/books` | 可看到書籍列表 |
| 單書頁 | 點擊任一書籍 | 可進入單書頁 |
| PDF Reader | 開啟 reader 頁 | PDF 可載入 |
| 手機 PDF | 手機寬度測試 | PDF 不白畫面、不溢出 |

### 13.2 Panel

| 項目 | 測試方式 | 預期結果 |
|---|---|---|
| 進度 panel | 開啟 reader | 進度可顯示 |
| 知識點 panel | 開啟 reader | 可點擊、非反白不可用 |
| 知識點完成 | 點擊完成 | 狀態可更新 |

### 13.3 API

```bash
curl -I http://127.0.0.1:5173/books
curl -s http://34.81.110.125/api/student/books | head -c 1000
```

若 Vite port 不是 5173，請改成實際 port。

---

## 14. 每階段回報格式

每次任務完成後，必須回報：

```text
## 執行回報

- 主機：
- 使用者：
- 專案路徑：
- 目前分支：
- 最近 5 筆 commit：
- git status --short：
- 修改檔案：
- 新增檔案：
- 測試指令：
- 測試結果：
- git diff --stat：
- 風險：
- 下一步建議：
```

---

## 15. 第一輪建議任務

### 15.1 Hermes

先建立來源與目標功能地圖。

### 15.2 AGY

比對來源與目標架構差異，特別標出 Reader / Panel / API / DB 邊界。

### 15.3 OpenClaw

等 Hermes 與 AGY 回報後，才開始第一階段工程搬移。

第一階段只處理：

1. 書籍列表。
2. 單書頁。
3. PDF Reader。
4. 手機 PDF。

### 15.4 Claude Code

接手處理：

1. Reader layout。
2. 手機 PDF RWD。
3. 知識點 panel 反白不可點。

### 15.5 Codex CLI

負責：

1. 小範圍 patch。
2. 測試驗證。
3. git diff 檢查。
4. commit 前整理。

---

## 16. 目前結論

本工程最佳策略：

```text
Hermes：記錄與控管
AGY：看架構
OpenClaw：搬功能
Claude Code：修前端
Codex CLI：測試與小修
```

第一個實作目標：

```text
書籍列表 + 單書頁 + PDF Reader + 手機 PDF
```

第二個實作目標：

```text
進度 panel + 知識點 panel + 知識點反白不可點修正
```

第三個實作目標：

```text
知識點完成狀態 + API + DB 狀態整合
```

請依本文件作為後續 AI-SmartBook-R1#4 工程執行基準。
