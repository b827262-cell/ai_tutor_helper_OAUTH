# 題目解析功能分析

## 資料結構

### ParsedQuestion 介面

```typescript
interface ParsedQuestion {
  questionNumber: number;           // 題號
  questionType: QuestionType;       // 題型
  content: string;                  // 題目內容
  options?: QuestionOption[];       // 選項（選擇題）
  answer?: string;                  // 答案
  hasImage?: boolean;               // 是否含圖片
  imageDescription?: string;        // 圖片描述
  isGroupQuestion?: boolean;        // 是否為題組
  groupStem?: string;               // 題組引言/文章
  subQuestions?: ParsedQuestion[];  // 子題目（題組）
}

interface QuestionOption {
  label: string;    // A, B, C, D
  content: string;  // 選項內容
}

type QuestionType = 
  | "single_choice"     // 單選題
  | "multiple_choice"   // 多選題
  | "essay"             // 問答題
  | "fill_blank";       // 填空題
```

## 核心功能

### 1. parseQuestionsFromText
- 使用 LLM 從文字提取題目
- 輸入：PDF 提取的文字內容
- 輸出：ParsedQuestion[] 陣列

### 2. parseAnswersFromText
- 使用 LLM 從文字提取答案
- 輸入：答案區域的文字內容
- 輸出：Record<number, string> (題號 -> 答案)

### 3. mergeQuestionsWithAnswers
- 合併題目和答案
- 處理題組的子題目答案合併

## 題型判斷邏輯

1. **純單選格式**：所有題目都是 single_choice
2. **混合格式**：包含多種題型
3. **含圖片統計**：hasImage 為 true 的題目數量
4. **題組統計**：isGroupQuestion 為 true 的題目數量

## 特殊結構處理

### 題組結構
- 包含引言（groupStem）
- 包含多個子題目（subQuestions）
- 子題目也是完整的 ParsedQuestion

### 含圖片題目
- hasImage 標記
- imageDescription 描述圖片內容

## LLM Prompt 設計

### 題目解析 Prompt
```
請從以下文字中提取考試題目，返回 JSON 格式：
{
  "questions": [
    {
      "questionNumber": 1,
      "questionType": "single_choice",
      "content": "題目內容",
      "options": [
        { "label": "A", "content": "選項A" },
        { "label": "B", "content": "選項B" }
      ]
    }
  ],
  "totalQuestions": 50
}
```

### 答案解析 Prompt
```
請從以下文字中提取答案，返回 JSON 格式：
{
  "answers": {
    "1": "B",
    "2": "A",
    "3": "C"
  }
}
```
