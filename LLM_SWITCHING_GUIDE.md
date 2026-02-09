# LLM 切換使用指南

## 概述

iBrain 智匯系統現在支援在多個 LLM API 之間靈活切換，讓您可以根據成本、效能和需求選擇最適合的 AI 服務。

## 支援的 LLM 提供商

### 1. Manus API（預設）
- **說明**：Manus 平台內建的 LLM API
- **優點**：零配置，開箱即用，統一計費
- **缺點**：受限於 Manus 平台定價
- **適用場景**：快速開發，不想管理多個 API

### 2. Google Gemini（推薦）
- **說明**：Google AI Studio 提供的 Gemini API
- **優點**：
  - ✅ **免費額度**：每日 1,500 次請求（您的系統每日約 500 次，完全足夠）
  - ✅ **不需要信用卡**
  - ✅ **效能優秀**：Gemini 2.0 Flash 速度快、準確度高
  - ✅ **支援多模態**：文字 + 圖片理解
- **成本**：$0（免費額度內）
- **適用場景**：想降低成本，但仍需要高品質 AI 回答

### 3. 本地 Ollama
- **說明**：在本地伺服器運行的開源 LLM
- **優點**：
  - ✅ **完全免費**（僅電費約 $10/月）
  - ✅ **無限制調用**
  - ✅ **數據完全私密**，不外傳
  - ✅ **不受網路限制**
- **缺點**：需要自己安裝和維護
- **硬體需求**：RTX-4090 24GB + 64GB RAM（您已具備）
- **適用場景**：追求完全免費和數據隱私

### 4. 混合模式（智能路由）
- **說明**：根據問題複雜度自動選擇最佳 API
- **策略**：
  - 簡單問答 → Ollama（免費）
  - 中等複雜度 → Gemini（便宜）
  - 高複雜度 → Manus API（效能保證）
- **成本**：約 $2-5/月
- **適用場景**：追求最佳性價比

---

## 如何切換 LLM

### 方法 1：透過管理介面（推薦）

1. 登入管理後台
2. 進入「系統設定」→「環境變數」
3. 找到 `LLM_PROVIDER` 設定
4. 選擇您想要的提供商：
   - `manus`：Manus API
   - `gemini`：Google Gemini
   - `ollama`：本地 Ollama
   - `hybrid`：混合模式
5. 點擊「儲存」

### 方法 2：直接修改環境變數

在專案的環境變數設定中，修改 `LLM_PROVIDER` 的值：

```bash
LLM_PROVIDER=gemini  # 切換到 Google Gemini
```

---

## 設定指南

### 使用 Google Gemini

**步驟 1：取得 API Key**

1. 前往 [Google AI Studio](https://aistudio.google.com/)
2. 使用 Google 帳號登入
3. 點擊「Get API Key」
4. 複製 API Key

**步驟 2：設定環境變數**

在管理後台的「環境變數」中設定：

```
LLM_PROVIDER=gemini
GOOGLE_AI_API_KEY=你的_API_Key
```

**步驟 3：測試**

在系統中提問，觀察 AI 回答是否正常。

---

### 使用本地 Ollama

**步驟 1：安裝 Ollama**

在您的伺服器上執行：

```bash
# 安裝 Ollama
curl -fsSL https://ollama.com/install.sh | sh

# 下載 Llama 3.2 Vision 模型（支援圖片理解）
ollama pull llama3.2-vision

# 啟動 Ollama 服務
ollama serve
```

**步驟 2：設定環境變數**

```
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2-vision
```

**步驟 3：測試**

在系統中提問，觀察 AI 回答是否正常。

---

### 使用混合模式

**步驟 1：設定所有 API**

確保您已設定：
- Ollama（用於簡單問答）
- Google Gemini（用於中等複雜度）
- Manus API（用於高複雜度，已預設配置）

**步驟 2：啟用混合模式**

```
LLM_PROVIDER=hybrid
GOOGLE_AI_API_KEY=你的_API_Key
OLLAMA_BASE_URL=http://localhost:11434
```

**步驟 3：觀察日誌**

系統會在日誌中顯示每次調用使用的 API：

```
[Hybrid Mode] Complexity: simple → Using Ollama
[Hybrid Mode] Complexity: medium → Using Gemini
[Hybrid Mode] Complexity: complex → Using Manus
```

---

## 成本估算

### 假設條件
- 學生人數：50 人
- 每人每日互動：10 次
- 每日總調用：500 次
- 每月總調用：15,000 次

### 各方案成本

| 方案 | 每月成本 | 說明 |
|------|---------|------|
| **Manus API** | 依 Manus 定價 | 統一計費，方便管理 |
| **Google Gemini 免費版** | **$0** | 每日 1,500 次請求，完全足夠 |
| **本地 Ollama** | **約 $10**（僅電費） | 無限制調用，完全免費 |
| **混合模式** | **約 $2-5** | 70% Ollama + 30% Gemini |

---

## 常見問題

### Q1：切換 API 會影響現有功能嗎？

**不會**。所有 API 都使用統一的介面，切換不會影響功能。

### Q2：如何知道目前使用哪個 API？

查看伺服器日誌，會顯示：

```
[LLM Provider] Using: gemini
```

### Q3：如果 API 調用失敗怎麼辦？

混合模式會自動 fallback 到其他 API。如果單一 API 失敗，請檢查：
- API Key 是否正確
- 網路連線是否正常
- Ollama 服務是否啟動

### Q4：可以隨時切換回 Manus API 嗎？

**可以**。只需將 `LLM_PROVIDER` 改回 `manus` 即可。

### Q5：Google Gemini 免費額度用完怎麼辦？

免費額度：每日 1,500 次請求。如果用完：
1. 等待隔天重置
2. 切換到 Ollama（完全免費）
3. 升級到 Gemini 付費版（$0.075/1M tokens）

### Q6：Ollama 效能如何？

Llama 3.2 Vision 的效能：
- ✅ 對學生問答完全足夠
- ✅ 支援圖片理解
- ⚠️ 複雜推理略低於 GPT-4
- ✅ 回應速度快（本地運行）

---

## 建議方案

### 方案 A：最低成本（推薦）

```
LLM_PROVIDER=gemini
GOOGLE_AI_API_KEY=你的_API_Key
```

**成本**：$0/月（免費額度內）
**適合**：想降低成本，但仍需要高品質 AI

---

### 方案 B：完全免費

```
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
```

**成本**：約 $10/月（僅電費）
**適合**：追求完全免費和數據隱私

---

### 方案 C：最佳性價比

```
LLM_PROVIDER=hybrid
GOOGLE_AI_API_KEY=你的_API_Key
OLLAMA_BASE_URL=http://localhost:11434
```

**成本**：約 $2-5/月
**適合**：追求最佳性價比和效能

---

## 技術支援

如有問題，請查看：
- 伺服器日誌：`/var/log/ai_tutor_helper.log`
- 測試檔案：`server/_core/llm-providers.test.ts`
- 原始碼：`server/_core/llm-providers.ts`

或聯繫技術支援團隊。
