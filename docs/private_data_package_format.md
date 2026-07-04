# 私有資料包格式規範

## 概述

本文件定義了「私有資料管理」功能使用的 JSON 資料包格式。此格式用於本地端 PDF 拆解工具和雲端上傳系統之間的資料交換。

## 設計原則

1. **最小化原則**：僅包含必要的結構化資料，不包含原始 PDF
2. **隱私保護**：自動移除敏感資訊（出題者、內部編號等）
3. **可擴展性**：支援未來添加新欄位
4. **標準化**：使用統一的資料格式，便於處理和驗證

## JSON Schema

### 完整範例

```json
{
  "metadata": {
    "version": "1.0",
    "source": "private",
    "uploadedBy": "admin@example.com",
    "uploadedAt": "2026-01-28T10:00:00Z",
    "category": "民法",
    "subject": "物權法",
    "description": "補習班內部教材 - 2024年版",
    "tags": ["物權", "善意取得", "動產"],
    "accessControl": {
      "type": "restricted",
      "allowedUsers": ["student1@example.com", "student2@example.com"],
      "allowedGroups": ["premium_members"],
      "expiresAt": "2027-01-28T00:00:00Z"
    },
    "statistics": {
      "totalQuestions": 50,
      "multipleChoice": 30,
      "shortAnswer": 15,
      "essay": 5
    }
  },
  "questions": [
    {
      "id": "private_001",
      "question": "下列何者為物權？",
      "type": "multiple_choice",
      "options": [
        "所有權",
        "債權",
        "繼承權",
        "著作權"
      ],
      "answer": "A",
      "explanation": "物權是直接支配特定物的權利，所有權是最完整的物權。",
      "category": "民法",
      "subject": "物權法",
      "difficulty": "medium",
      "tags": ["物權", "所有權"],
      "sourceHash": "abc123def456...",
      "imageUrls": []
    }
  ]
}
```

### metadata（元數據）

| 欄位 | 類型 | 必填 | 說明 |
|------|------|------|------|
| `version` | string | ✅ | 資料包格式版本（目前為 "1.0"） |
| `source` | string | ✅ | 固定為 "private" |
| `uploadedBy` | string | ✅ | 上傳者 Email |
| `uploadedAt` | string | ✅ | 上傳時間（ISO 8601 格式） |
| `category` | string | ✅ | 分類（例如：民法、刑法、行政法） |
| `subject` | string | ❌ | 科目（例如：物權法、債權法） |
| `description` | string | ❌ | 資料包描述 |
| `tags` | string[] | ❌ | 標籤列表 |
| `accessControl` | object | ✅ | 存取權限設定 |
| `statistics` | object | ❌ | 統計資訊 |

### accessControl（存取權限）

| 欄位 | 類型 | 必填 | 說明 |
|------|------|------|------|
| `type` | string | ✅ | 權限類型：`public`（公開）、`restricted`（限制存取）、`private`（私有） |
| `allowedUsers` | string[] | ❌ | 允許存取的用戶 Email 列表（type 為 restricted 時必填） |
| `allowedGroups` | string[] | ❌ | 允許存取的群組列表 |
| `expiresAt` | string | ❌ | 權限過期時間（ISO 8601 格式） |

### questions（題目列表）

| 欄位 | 類型 | 必填 | 說明 |
|------|------|------|------|
| `id` | string | ✅ | 題目 ID（格式：`private_` + 序號） |
| `question` | string | ✅ | 題目內容（支援 HTML 和 LaTeX） |
| `type` | string | ✅ | 題目類型：`multiple_choice`（選擇題）、`short_answer`（簡答題）、`essay`（申論題） |
| `options` | string[] | ❌ | 選項列表（選擇題必填） |
| `answer` | string | ❌ | 答案 |
| `explanation` | string | ❌ | 解析 |
| `category` | string | ✅ | 分類 |
| `subject` | string | ❌ | 科目 |
| `difficulty` | string | ❌ | 難度：`easy`（簡單）、`medium`（中等）、`hard`（困難） |
| `tags` | string[] | ❌ | 標籤列表 |
| `sourceHash` | string | ✅ | 來源 hash（用於去重，SHA-256） |
| `imageUrls` | string[] | ❌ | 圖片 URL 列表（已脫敏） |

## 資料清洗規則

### 自動移除的敏感資訊

1. **個人資訊**
   - 出題者姓名
   - 審題者姓名
   - 電話號碼
   - Email 地址

2. **內部資訊**
   - 內部編號
   - 機密標記
   - 學校內部資訊

3. **元數據**
   - PDF 檔案路徑
   - PDF 作者
   - PDF 創建時間

### 清洗範例

**原始文字**：
```
出題者：張三
審題者：李四
內部編號：2024-001
機密

題目：下列何者為物權？
```

**清洗後**：
```
題目：下列何者為物權？
```

## 檔案命名規範

### 資料包檔名格式

```
{category}_{subject}_{timestamp}.json
```

**範例**：
```
民法_物權法_20260128100000.json
刑法_總則_20260128110000.json
```

## 驗證規則

### 必填欄位檢查

- `metadata.version` 必須為 "1.0"
- `metadata.source` 必須為 "private"
- `metadata.uploadedBy` 必須為有效的 Email
- `metadata.accessControl.type` 必須為 `public`、`restricted` 或 `private`
- 每個題目的 `id` 必須唯一
- 每個題目的 `sourceHash` 必須為 64 字元的 SHA-256 hash

### 資料完整性檢查

- 選擇題必須有 `options` 欄位
- `options` 長度必須 >= 2
- `difficulty` 只能是 `easy`、`medium` 或 `hard`
- `imageUrls` 必須是有效的 URL

## 使用範例

### Python 生成資料包

```python
import json
import hashlib
from datetime import datetime

def generate_data_package(questions, metadata):
    """生成資料包"""
    
    # 生成 sourceHash
    for q in questions:
        content = f"{q['question']}{q.get('answer', '')}"
        q['sourceHash'] = hashlib.sha256(content.encode()).hexdigest()
    
    # 組裝資料包
    package = {
        'metadata': {
            **metadata,
            'version': '1.0',
            'source': 'private',
            'uploadedAt': datetime.utcnow().isoformat() + 'Z',
            'statistics': {
                'totalQuestions': len(questions),
                'multipleChoice': sum(1 for q in questions if q['type'] == 'multiple_choice'),
                'shortAnswer': sum(1 for q in questions if q['type'] == 'short_answer'),
                'essay': sum(1 for q in questions if q['type'] == 'essay'),
            }
        },
        'questions': questions
    }
    
    return package

# 使用範例
questions = [
    {
        'id': 'private_001',
        'question': '下列何者為物權？',
        'type': 'multiple_choice',
        'options': ['所有權', '債權', '繼承權', '著作權'],
        'answer': 'A',
        'explanation': '物權是直接支配特定物的權利。',
        'category': '民法',
        'subject': '物權法',
        'difficulty': 'medium',
        'tags': ['物權', '所有權'],
    }
]

metadata = {
    'uploadedBy': 'admin@example.com',
    'category': '民法',
    'subject': '物權法',
    'description': '補習班內部教材',
    'accessControl': {
        'type': 'restricted',
        'allowedUsers': ['student1@example.com'],
    }
}

package = generate_data_package(questions, metadata)

# 儲存為 JSON
with open('民法_物權法_20260128100000.json', 'w', encoding='utf-8') as f:
    json.dump(package, f, ensure_ascii=False, indent=2)
```

## 版本歷史

- **v1.0** (2026-01-28): 初始版本
