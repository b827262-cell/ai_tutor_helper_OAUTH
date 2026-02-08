# 向量索引本地儲存功能說明

## 📚 功能概述

在 GUI 的批次處理功能中，新增了「儲存向量索引到本地端」選項，讓您可以在建立向量索引後，將索引資料儲存到本地端進行分析，而不僅僅是上傳到雲端。

---

## ✨ 新增功能

### 1. GUI 新增選項

在「批次處理」分頁的設定區域中，新增了一個複選框：

```
☐ 儲存向量索引到本地端
```

### 2. 儲存位置

向量索引檔案會自動儲存到：

```
output/vector_indexes/{檔名}_vector_index.json
```

例如：
- 原始檔案：`115年公務人員初等考試-國文.pdf`
- 向量索引：`output/vector_indexes/115年公務人員初等考試-國文_vector_index.json`

### 3. 檔案內容

儲存的 JSON 檔案包含完整的向量索引資料：

```json
{
  "success": true,
  "document_id": "uuid-here",
  "source_file": "115年公務人員初等考試-國文.pdf",
  "total_chunks": 15,
  "embedding_model": "paraphrase-multilingual-MiniLM-L12-v2",
  "embedding_dimension": 384,
  "embedding_provider": "local",
  "chunk_size": 1000,
  "chunk_overlap": 200,
  "chunks": [
    {
      "chunk_index": 0,
      "text": "第一段文字內容...",
      "page_number": 1,
      "embedding": [0.123, -0.456, 0.789, ...],  // 384 維向量
      "embedding_dimension": 384
    },
    ...
  ],
  "metadata": {
    "created_at": "2026-02-08T12:00:00",
    "total_pages": 7,
    "source_format": "plain_text"
  }
}
```

---

## 🎯 使用方式

### 步驟 1：啟用功能

1. 開啟 AI 課輔助教系統 GUI
2. 切換到「批次處理」分頁
3. 勾選「建立向量索引」（必須先啟用）
4. 勾選「儲存向量索引到本地端」

### 步驟 2：選擇檔案並開始處理

1. 點擊「選擇檔案」，選擇要處理的 PDF 檔案
2. 設定其他選項（分類、來源等）
3. 點擊「開始處理」

### 步驟 3：查看結果

處理完成後，您可以在以下位置找到向量索引檔案：

```
ai_tutor_gui/output/vector_indexes/
```

---

## 📊 功能組合建議

### 組合 1：只建立本地索引（不上傳雲端）

適用於：測試、分析、本地開發

```
☑ 建立向量索引
☐ 自動上傳到雲端
☑ 儲存向量索引到本地端
```

### 組合 2：同時儲存本地和上傳雲端

適用於：生產環境，需要備份

```
☑ 建立向量索引
☑ 自動上傳到雲端
☑ 儲存向量索引到本地端
```

### 組合 3：只上傳雲端（不儲存本地）

適用於：正常使用，節省本地空間

```
☑ 建立向量索引
☑ 自動上傳到雲端
☐ 儲存向量索引到本地端
```

---

## 🔍 本地分析範例

### 1. 查看向量索引基本資訊

```python
import json

# 讀取向量索引
with open('output/vector_indexes/115年公務人員初等考試-國文_vector_index.json', 'r', encoding='utf-8') as f:
    index = json.load(f)

# 顯示基本資訊
print(f"文件: {index['source_file']}")
print(f"Chunks 數量: {index['total_chunks']}")
print(f"Embedding 模型: {index['embedding_model']}")
print(f"Embedding 維度: {index['embedding_dimension']}")
print(f"Chunk 大小: {index['chunk_size']}")
print(f"Chunk 重疊: {index['chunk_overlap']}")
```

### 2. 查看所有 Chunks 的文字內容

```python
import json

with open('output/vector_indexes/115年公務人員初等考試-國文_vector_index.json', 'r', encoding='utf-8') as f:
    index = json.load(f)

# 顯示所有 chunks
for chunk in index['chunks']:
    print(f"\n{'='*50}")
    print(f"Chunk {chunk['chunk_index']} (Page {chunk['page_number']})")
    print(f"{'='*50}")
    print(chunk['text'])
```

### 3. 計算 Chunks 長度分布

```python
import json
import matplotlib.pyplot as plt

with open('output/vector_indexes/115年公務人員初等考試-國文_vector_index.json', 'r', encoding='utf-8') as f:
    index = json.load(f)

# 計算每個 chunk 的長度
lengths = [len(chunk['text']) for chunk in index['chunks']]

# 繪製分布圖
plt.figure(figsize=(10, 6))
plt.hist(lengths, bins=20, edgecolor='black')
plt.xlabel('Chunk 長度（字元）')
plt.ylabel('數量')
plt.title(f'Chunks 長度分布 - {index["source_file"]}')
plt.axvline(index['chunk_size'], color='r', linestyle='--', label=f'設定大小: {index["chunk_size"]}')
plt.legend()
plt.show()

# 顯示統計
import numpy as np
print(f"平均長度: {np.mean(lengths):.1f}")
print(f"中位數: {np.median(lengths):.1f}")
print(f"最小: {min(lengths)}")
print(f"最大: {max(lengths)}")
```

### 4. 向量相似度分析

```python
import json
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

with open('output/vector_indexes/115年公務人員初等考試-國文_vector_index.json', 'r', encoding='utf-8') as f:
    index = json.load(f)

# 提取所有向量
embeddings = np.array([chunk['embedding'] for chunk in index['chunks']])

# 計算相似度矩陣
similarity_matrix = cosine_similarity(embeddings)

# 找出最相似的 chunk 對（排除自己）
np.fill_diagonal(similarity_matrix, -1)
max_sim_idx = np.unravel_index(np.argmax(similarity_matrix), similarity_matrix.shape)

print(f"最相似的兩個 Chunks:")
print(f"\nChunk {max_sim_idx[0]}:")
print(index['chunks'][max_sim_idx[0]]['text'][:200])
print(f"\nChunk {max_sim_idx[1]}:")
print(index['chunks'][max_sim_idx[1]]['text'][:200])
print(f"\n相似度: {similarity_matrix[max_sim_idx]:.4f}")
```

### 5. 搜尋特定關鍵字

```python
import json

def search_in_index(keyword, index_file):
    """在向量索引中搜尋關鍵字"""
    with open(index_file, 'r', encoding='utf-8') as f:
        index = json.load(f)
    
    results = []
    for chunk in index['chunks']:
        if keyword in chunk['text']:
            results.append({
                'chunk_index': chunk['chunk_index'],
                'page_number': chunk['page_number'],
                'text': chunk['text'],
                'context': chunk['text'][max(0, chunk['text'].find(keyword)-50):
                                        chunk['text'].find(keyword)+len(keyword)+50]
            })
    
    return results

# 使用範例
results = search_in_index("民法", 'output/vector_indexes/115年公務人員初等考試-國文_vector_index.json')

print(f"找到 {len(results)} 個結果:")
for r in results:
    print(f"\nChunk {r['chunk_index']} (Page {r['page_number']}):")
    print(f"  ...{r['context']}...")
```

---

## 💡 使用場景

### 1. 測試和調試

在開發或調整向量索引參數時，可以先儲存到本地端查看效果，避免上傳到雲端造成資料混亂。

### 2. 資料分析

分析不同 chunk_size 和 chunk_overlap 設定對索引品質的影響。

### 3. 本地實驗

使用本地的向量資料進行檢索實驗，測試不同的相似度計算方法。

### 4. 資料備份

作為雲端資料的本地備份，確保資料安全。

### 5. 離線使用

在沒有網路的環境下，也可以使用本地儲存的向量索引進行檢索。

---

## 📝 技術細節

### 儲存時機

向量索引會在以下時機儲存：

1. 向量索引建立成功後
2. 在上傳到雲端之前（如果啟用雲端上傳）
3. 即使上傳失敗，本地檔案也會保留

### 錯誤處理

- 如果儲存失敗，會在日誌中顯示警告，但不會中斷整體處理流程
- 儲存失敗不會影響雲端上傳功能

### 檔案大小

向量索引檔案的大小取決於：
- Chunks 數量
- Embedding 維度
- 文字內容長度

典型大小：
- 10 chunks × 384 維 ≈ 50-100 KB
- 50 chunks × 384 維 ≈ 200-500 KB
- 100 chunks × 384 維 ≈ 500 KB - 1 MB

---

## 🔧 進階設定

### 修改輸出目錄

如果您想修改輸出目錄，可以編輯 `batch_processor.py` 中的 `_save_vector_index_local` 方法：

```python
# 原始設定
output_dir = Path("output") / "vector_indexes"

# 修改為自訂目錄
output_dir = Path("C:/my_vectors")  # Windows
# 或
output_dir = Path("/home/user/vectors")  # Linux/Mac
```

### 自訂檔案命名

預設檔案命名格式：`{檔名}_vector_index.json`

您可以修改為包含時間戳記：

```python
from datetime import datetime

timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
output_file = output_dir / f"{file_stem}_{timestamp}_vector_index.json"
```

---

## ❓ 常見問題

### Q1: 本地儲存會影響處理速度嗎？

**A:** 影響很小。儲存 JSON 檔案通常只需要幾毫秒到幾百毫秒，相比 OCR 處理和向量索引建立的時間可以忽略不計。

### Q2: 可以只儲存本地，不上傳雲端嗎？

**A:** 可以！只要取消勾選「自動上傳到雲端」，勾選「儲存向量索引到本地端」即可。

### Q3: 儲存的向量索引可以重新上傳到雲端嗎？

**A:** 可以！您可以使用雲端上傳 API，將本地的向量索引檔案上傳。

### Q4: 如何批次分析多個向量索引檔案？

**A:** 使用 Python 腳本遍歷 `output/vector_indexes/` 目錄中的所有 JSON 檔案即可。

```python
from pathlib import Path
import json

index_dir = Path("output/vector_indexes")
for index_file in index_dir.glob("*_vector_index.json"):
    with open(index_file, 'r', encoding='utf-8') as f:
        index = json.load(f)
    print(f"{index['source_file']}: {index['total_chunks']} chunks")
```

---

## 🎉 總結

「儲存向量索引到本地端」功能讓您可以：

✅ 在本地端查看和分析向量索引資料  
✅ 測試不同的索引參數設定  
✅ 進行離線檢索實驗  
✅ 備份重要的向量資料  
✅ 靈活選擇是否上傳雲端  

這個功能完全不影響現有的雲端上傳流程，您可以根據需求自由組合使用！

---

**祝您使用愉快！** 📊✨
