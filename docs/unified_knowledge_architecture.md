# 單一全功能助教系統：知識庫整合架構設計

> 本文件說明如何將教材 QA、練題系統考題、PDF 文件、向量索引整合為一個統一的 AI 助教知識庫，讓對話式 AI 能夠跨資料來源回答問題。

---

## 一、您的核心問題解答

### Q1：對話式 AI 有辦法抓教材 QA 內容或練題系統的考題嗎？

**可以，而且您的系統已具備基礎架構。** 目前系統已有：

- `exam_questions` 表：存放歷年考題（題目、選項、解析、詳解）
- `practice_exam_questions` 表：練習考卷與題目的關聯
- `knowledge_base_pdfs` 表：教材 PDF 與向量索引狀態
- `knowledge_chunks` 表：PDF 切分後的文字片段 + Embedding 向量
- `qa_cache` 表：問答快取（含向量相似度搜尋）

對話式 AI 在回答問題時，可以同時查詢這三個來源，再由 LLM 整合成自然語言回答。

---

### Q2：把所有 PDF 拆成純文字上傳，是否能變成龐大資料庫？

**是的，這就是 RAG（Retrieval-Augmented Generation）的核心做法。** 流程如下：

```
PDF 原始檔
    ↓ 文字萃取（pdfjs / pypdf / OCR）
純文字內容
    ↓ 切分成 Chunk（每段 300~500 字，重疊 50 字）
文字片段（Chunks）
    ↓ Embedding 模型（nomic-embed-text / text-embedding-3-small）
向量（float32 陣列）
    ↓ 存入資料庫（knowledge_chunks 表）
可搜尋的知識庫
    ↓ 使用者提問 → 問題向量化 → 餘弦相似度搜尋
Top-K 相關片段
    ↓ 拼接成 Context 送給 LLM
自然語言回答
```

您的系統已有 `knowledge_chunks` 表（含 `embedding` 欄位），架構已就位，只需要完善資料匯入流程。

---

### Q3：抓取知識庫的向量索引資料來回答，可行嗎？

**完全可行，而且是最推薦的方式。** 向量搜尋相比純關鍵字搜尋的優勢：

| 比較項目 | 關鍵字搜尋 | 向量語義搜尋 |
|---------|-----------|-------------|
| 同義詞處理 | ❌ 找不到 | ✅ 自動匹配 |
| 跨語言查詢 | ❌ 不支援 | ✅ 支援 |
| 概念理解 | ❌ 字面匹配 | ✅ 語義理解 |
| 計算成本 | 低 | 中（需 GPU 或 API） |
| 實作複雜度 | 低 | 中 |

---

## 二、現有系統架構分析

您的系統目前已有三層知識資料：

```
┌─────────────────────────────────────────────┐
│              對話式 AI 助教                   │
│         （Chat.tsx + routers.ts）            │
└──────────────┬──────────────────────────────┘
               │ 查詢
    ┌──────────┼──────────┐
    ▼          ▼          ▼
┌────────┐ ┌────────┐ ┌────────────┐
│QA快取  │ │考題庫  │ │知識庫向量  │
│qa_cache│ │exam_   │ │knowledge_  │
│（已有）│ │questions│ │chunks（已有）│
└────────┘ └────────┘ └────────────┘
```

**目前缺少的是：** 對話時同時查詢這三個來源，並將結果整合給 LLM 的「統一 RAG 路由器」。

---

## 三、整合方案：三層知識融合架構

### 架構圖

```
使用者提問
    │
    ▼
┌─────────────────────────────────────┐
│         問題意圖分析                  │
│  - 是考題？是教材概念？是解題求助？    │
└──────────────┬──────────────────────┘
               │
    ┌──────────┼──────────┐
    ▼          ▼          ▼
[Layer 1]  [Layer 2]  [Layer 3]
 QA快取     考題庫      知識庫
 精確命中   題目搜尋    語義搜尋
    │          │          │
    └──────────┴──────────┘
               │
               ▼
    ┌──────────────────────┐
    │   Context 組裝器      │
    │ 將相關資料拼成 Prompt │
    └──────────┬───────────┘
               │
               ▼
    ┌──────────────────────┐
    │   Ollama LLM         │
    │  （以助教角色回答）   │
    └──────────────────────┘
```

### 各層說明

**Layer 1：QA 快取（已實作）**
當使用者提問與歷史問答相似度 ≥ 閾值時，直接回傳摘要，節省 LLM 算力。目前已採用關鍵字加權相似度演算法。

**Layer 2：考題庫搜尋（需整合）**
當使用者問「有沒有關於民法第 184 條的考題」或「幫我出幾題行政法的練習題」時，從 `exam_questions` 表撈取相關題目，讓 LLM 以助教角色解說。

**Layer 3：知識庫向量搜尋（需完善）**
當使用者問概念性問題（「什麼是要約引誘？」「解釋善意取得的要件」），從 `knowledge_chunks` 表做向量相似度搜尋，找出最相關的教材段落，再由 LLM 整合回答。

---

## 四、PDF 轉純文字的最佳實踐

### 建議的 Chunk 策略

| 文件類型 | 建議 Chunk 大小 | 重疊字數 | 切分依據 |
|---------|---------------|---------|---------|
| 教科書章節 | 400~600 字 | 80 字 | 段落邊界 |
| 法條條文 | 每條一個 Chunk | 0 | 條號邊界 |
| 考題解析 | 每題一個 Chunk | 0 | 題號邊界 |
| 講義筆記 | 200~300 字 | 50 字 | 標題邊界 |

### 匯入流程（建議實作）

```typescript
// 1. PDF 文字萃取（已有 knowledgeBasePdfs + knowledgeBasePages）
const pages = await extractPdfPages(pdfFile);

// 2. 智慧切分（按段落/標題邊界）
const chunks = splitIntoChunks(pages, {
  maxChunkSize: 500,
  overlap: 80,
  splitOn: ['paragraph', 'heading', 'article_number']
});

// 3. 批次向量化（呼叫 Ollama nomic-embed-text 或 Manus 內建 LLM）
const embeddings = await batchEmbed(chunks.map(c => c.text));

// 4. 存入 knowledge_chunks 表
await db.insert(knowledgeChunks).values(
  chunks.map((chunk, i) => ({
    userId: uploaderId,
    documentId: pdfId,
    documentTitle: pdfTitle,
    chunkText: chunk.text,
    chunkIndex: i,
    embedding: JSON.stringify(embeddings[i]),
    category: pdfCategory,
  }))
);
```

---

## 五、統一 RAG 查詢函數設計

以下是建議在 `server/lib/unifiedRAG.ts` 中實作的核心函數：

```typescript
export async function queryUnifiedKnowledge(
  question: string,
  options: {
    userId: number;
    category?: string;
    includeExamQuestions?: boolean;  // 是否搜尋考題庫
    includeKnowledgeBase?: boolean;  // 是否搜尋知識庫
    topK?: number;                   // 最多取幾個片段
  }
): Promise<{
  context: string;       // 組裝好的 Context 字串
  sources: Source[];     // 來源列表（供前端顯示）
  usedCache: boolean;
}> {
  const results: RetrievedChunk[] = [];

  // Layer 1：QA 快取
  const cacheHit = await searchSimilarQuestion(question, options.category);
  if (cacheHit && cacheHit.similarity > 0.85) {
    return { context: cacheHit.answer, sources: [], usedCache: true };
  }

  // Layer 2：考題庫全文搜尋
  if (options.includeExamQuestions) {
    const examResults = await searchExamQuestions(question, options.category);
    results.push(...examResults.map(q => ({
      text: formatExamQuestion(q),
      source: 'exam_question',
      score: q.relevanceScore,
    })));
  }

  // Layer 3：知識庫向量搜尋
  if (options.includeKnowledgeBase) {
    const questionEmbedding = await embedText(question);
    const chunks = await vectorSearch(questionEmbedding, {
      category: options.category,
      topK: options.topK ?? 5,
    });
    results.push(...chunks);
  }

  // 按相關度排序，取 Top-K
  results.sort((a, b) => b.score - a.score);
  const topResults = results.slice(0, options.topK ?? 5);

  // 組裝 Context
  const context = topResults.map(r => r.text).join('\n\n---\n\n');
  const sources = topResults.map(r => ({ type: r.source, title: r.title }));

  return { context, sources, usedCache: false };
}
```

---

## 六、對話頁整合方式

在 `Chat.tsx` 的發送訊息流程中，加入知識庫查詢：

```
使用者發送問題
    ↓
前端：trpc.chat.sendMessage.mutate({ message, sessionId, assistantStyle })
    ↓
後端 routers.ts：
    1. 呼叫 queryUnifiedKnowledge(message, { ... })
    2. 將 context 注入 System Prompt：
       「以下是相關教材內容，請根據這些資料以[助教風格]回答：\n\n{context}」
    3. 呼叫 Ollama LLM 生成回答
    4. 將問答存入 qa_cache（供下次快取）
    ↓
前端：顯示回答 + 來源標籤（「參考：民法概論第3章」）
```

---

## 七、資料規模估算

假設您有以下資料量：

| 資料來源 | 數量 | Chunk 數 | 向量儲存空間 |
|---------|------|---------|------------|
| 教科書 PDF（每本 300 頁） | 20 本 | ~12,000 | ~48 MB |
| 歷年考題（每科 500 題） | 10 科 | ~5,000 | ~20 MB |
| 講義筆記（每份 50 頁） | 50 份 | ~5,000 | ~20 MB |
| **合計** | | **~22,000** | **~88 MB** |

> 向量維度以 768 維（nomic-embed-text）計算，每個向量約 3KB。22,000 個 Chunk 的向量總量約 66MB，在 MySQL JSON 欄位中完全可行。若資料量超過 10 萬筆，建議改用 pgvector（PostgreSQL 擴充）或 Milvus 向量資料庫以提升搜尋效能。

---

## 八、建議實作優先順序

| 優先級 | 功能 | 預估工時 | 效益 |
|-------|------|---------|------|
| P0 | 考題庫整合到對話（Layer 2） | 1 天 | 立即可用現有考題資料 |
| P1 | PDF 批次匯入 + Chunk 切分 | 2 天 | 建立知識庫基礎 |
| P2 | 向量搜尋整合到對話（Layer 3） | 1 天 | 語義搜尋能力 |
| P3 | 來源標籤顯示（前端） | 0.5 天 | 提升可信度 |
| P4 | 知識庫管理後台（上傳/刪除/重建索引） | 2 天 | 長期維護 |

---

## 九、結論

您的問題答案是：**完全可行，而且您的系統已有 70% 的基礎架構**。

關鍵步驟只有三個：
1. **建立統一 RAG 查詢函數**，同時查詢 QA 快取、考題庫、知識庫向量
2. **完善 PDF 匯入流程**，確保所有教材都被切分並向量化存入 `knowledge_chunks`
3. **在對話 API 中注入 Context**，讓 LLM 以教材內容為依據回答

這樣就能實現「一個助教，知道所有教材」的目標。

---

*文件版本：v1.0 | 2026-03-03 | AI 課輔助教系統架構設計*
