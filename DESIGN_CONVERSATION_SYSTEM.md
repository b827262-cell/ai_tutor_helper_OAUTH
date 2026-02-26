# 完整對話記錄還原系統設計文件

## 一、需求分析

### 1.1 核心需求
1. **完整對話記錄還原**：不只是單一問答，而是完整的對話串（包含上下文）
2. **以學員ID查詢**：管理者可以查看某個學員的所有學習記錄
3. **學習行為分析**：判斷學員是否認真學習，或是亂問問題
4. **異常警告**：對於可疑的學習行為提出警告

### 1.2 現有資料庫結構分析

#### qa_cache 表（快取系統）
- **已有欄位**：
  * `id`: 快取ID
  * `question`: 問題文字
  * `answer`: 答案文字
  * `image`: 截圖（Base64格式）✅ 已存在
  * `category`: 類別（exam, knowledge, learning_material, chapter, general）
  * `contextType`, `contextId`: 上下文類型和ID
  * `hitCount`: 快取命中次數
  * `createdBy`: 創建者ID
  * `createdAt`, `updatedAt`, `lastHitAt`: 時間戳
- **缺少欄位**：
  * `conversationId`: 對話串ID（用於關聯同一次對話的所有問答）
  * `sessionId`: 會話ID（用於關聯同一個學習會話）

#### conversations 表（對話記錄）
- **用途**：儲存對話的基本資訊
- **欄位**：userId, title, subject, summary, messageCount, studyMinutes, lastMessageAt

#### learningConversations 表（學習資料對話）
- **用途**：儲存學習資料專區的對話記錄
- **欄位**：materialId, userId, conversationData (JSON), pageNumber, screenshotUrl

#### questionLearningConversations 表（考題學習對話）
- **用途**：儲存考題練習的對話記錄
- **欄位**：userId, questionId, messages (JSON), notes, label

## 二、系統設計

### 2.1 資料庫結構修改

#### 2.1.1 qa_cache 表添加欄位
```sql
ALTER TABLE qa_cache ADD COLUMN conversation_id INT NULL;
ALTER TABLE qa_cache ADD COLUMN session_id VARCHAR(255) NULL;
ALTER TABLE qa_cache ADD COLUMN message_index INT DEFAULT 0;
ALTER TABLE qa_cache ADD INDEX conversation_id_idx (conversation_id);
ALTER TABLE qa_cache ADD INDEX session_id_idx (session_id);
```

**欄位說明**：
- `conversation_id`: 關聯到 conversations 表的 ID，表示這個問答屬於哪個對話
- `session_id`: 會話ID（UUID），用於關聯同一個學習會話的所有問答（即使跨越多個對話）
- `message_index`: 在對話中的順序（0, 1, 2, ...）

#### 2.1.2 創建 student_learning_sessions 表（學習會話）
```sql
CREATE TABLE student_learning_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  session_id VARCHAR(255) NOT NULL UNIQUE,
  session_type ENUM('chat', 'learning_material', 'exam_practice', 'essay_practice') NOT NULL,
  start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  end_time TIMESTAMP NULL,
  total_questions INT DEFAULT 0,
  total_cache_hits INT DEFAULT 0,
  quality_score INT DEFAULT 0, -- 學習質量評分（0-100）
  behavior_flags JSON, -- 行為標記（例如：重複問題、問題質量低等）
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX user_id_idx (user_id),
  INDEX session_id_idx (session_id),
  INDEX session_type_idx (session_type),
  INDEX start_time_idx (start_time)
);
```

#### 2.1.3 創建 student_behavior_alerts 表（異常警告）
```sql
CREATE TABLE student_behavior_alerts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  session_id VARCHAR(255) NULL,
  alert_type ENUM('low_quality_questions', 'repeated_questions', 'unrelated_questions', 'abnormal_frequency', 'suspicious_behavior') NOT NULL,
  severity ENUM('low', 'medium', 'high', 'critical') DEFAULT 'medium',
  description TEXT NOT NULL,
  evidence JSON, -- 證據（例如：問題列表、相似度分數等）
  is_resolved TINYINT DEFAULT 0,
  resolved_by INT NULL,
  resolved_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX user_id_idx (user_id),
  INDEX session_id_idx (session_id),
  INDEX alert_type_idx (alert_type),
  INDEX severity_idx (severity),
  INDEX is_resolved_idx (is_resolved)
);
```

### 2.2 對話串關聯機制

#### 2.2.1 對話串ID生成規則
1. **對話區（智能對話）**：使用 conversations 表的 ID
2. **學習資料區**：使用 learningConversations 表的 ID
3. **考題練習**：使用 questionLearningConversations 表的 ID
4. **申論題練習**：創建新的對話記錄（使用 conversations 表）

#### 2.2.2 會話ID生成規則
- 使用 UUID v4 生成唯一的會話ID
- 前端在用戶開始學習時生成會話ID，並在整個學習過程中保持不變
- 會話ID存儲在前端的 sessionStorage 中，關閉瀏覽器後清除

### 2.3 學習行為分析指標

#### 2.3.1 問題質量評分（0-100）
- **問題長度**（20分）：
  * < 5字：0分
  * 5-10字：10分
  * 10-20字：15分
  * > 20字：20分
- **問題完整性**（30分）：
  * 包含主語、謂語、賓語：30分
  * 包含疑問詞（什麼、為什麼、如何等）：+10分
  * 只有關鍵詞：10分
- **問題相關性**（30分）：
  * 與上一個問題相關：30分
  * 與學習資料相關：20分
  * 完全不相關：0分
- **問題有意義**（20分）：
  * 有明確的學習目的：20分
  * 模糊不清：10分
  * 無意義：0分

#### 2.3.2 學習頻率分析
- **正常頻率**：每天 1-10 個問題
- **異常頻率**：
  * 短時間內大量提問（1小時內 > 20個問題）
  * 長時間沒有學習（> 7天）

#### 2.3.3 重複問題檢測
- 使用文字相似度匹配（與快取搜尋相同的算法）
- 相似度 >= 0.9：視為重複問題
- 短時間內（1小時內）重複問題 >= 3次：觸發警告

#### 2.3.4 問題相關性分析
- 計算連續問題之間的相關性（使用關鍵詞匹配）
- 連續 5 個問題完全不相關：觸發警告

### 2.4 異常警告類型

#### 2.4.1 問題質量低（low_quality_questions）
- **觸發條件**：連續 5 個問題的平均質量評分 < 40
- **嚴重程度**：medium
- **建議**：提醒學員提出更具體的問題

#### 2.4.2 重複問題（repeated_questions）
- **觸發條件**：1小時內重複問題 >= 3次
- **嚴重程度**：low
- **建議**：提醒學員查看之前的回答

#### 2.4.3 問題不相關（unrelated_questions）
- **觸發條件**：連續 5 個問題完全不相關
- **嚴重程度**：medium
- **建議**：提醒學員專注於一個主題

#### 2.4.4 學習頻率異常（abnormal_frequency）
- **觸發條件**：
  * 1小時內 > 20個問題（短時間大量提問）
  * > 7天沒有學習（長時間沒有學習）
- **嚴重程度**：low
- **建議**：提醒學員合理安排學習時間

#### 2.4.5 可疑行為（suspicious_behavior）
- **觸發條件**：
  * 所有問題都是單字或短語（< 5字）
  * 所有問題都完全不相關
  * 大量重複問題
- **嚴重程度**：high
- **建議**：管理員人工審核

## 三、API設計

### 3.1 快取保存API（修改）
```typescript
// POST /api/qa-cache/save
interface SaveCacheRequest {
  question: string;
  answer: string;
  image?: string; // Base64 格式
  category: 'exam' | 'knowledge' | 'learning_material' | 'chapter' | 'general';
  contextType?: string;
  contextId?: string;
  conversationId?: number; // 新增
  sessionId?: string; // 新增
  messageIndex?: number; // 新增
}
```

### 3.2 完整對話記錄查詢API
```typescript
// GET /api/qa-cache/conversation/:conversationId
interface GetConversationResponse {
  conversationId: number;
  userId: number;
  messages: Array<{
    id: number;
    question: string;
    answer: string;
    image?: string;
    messageIndex: number;
    createdAt: string;
  }>;
}
```

### 3.3 學員學習記錄查詢API
```typescript
// GET /api/student/learning-records/:userId
interface GetLearningRecordsRequest {
  userId: number;
  startDate?: string;
  endDate?: string;
  sessionType?: 'chat' | 'learning_material' | 'exam_practice' | 'essay_practice';
  page?: number;
  pageSize?: number;
}

interface GetLearningRecordsResponse {
  total: number;
  sessions: Array<{
    sessionId: string;
    sessionType: string;
    startTime: string;
    endTime?: string;
    totalQuestions: number;
    totalCacheHits: number;
    qualityScore: number;
    messages: Array<{
      question: string;
      answer: string;
      image?: string;
      createdAt: string;
    }>;
  }>;
}
```

### 3.4 學習行為分析API
```typescript
// GET /api/student/behavior-analysis/:userId
interface GetBehaviorAnalysisResponse {
  userId: number;
  overallQualityScore: number; // 總體質量評分（0-100）
  totalQuestions: number;
  totalCacheHits: number;
  cacheHitRate: number; // 快取命中率（%）
  averageQuestionQuality: number; // 平均問題質量（0-100）
  learningFrequency: {
    daily: number; // 每天平均問題數
    weekly: number; // 每週平均問題數
  };
  alerts: Array<{
    alertType: string;
    severity: string;
    description: string;
    createdAt: string;
  }>;
}
```

### 3.5 異常警告列表API
```typescript
// GET /api/admin/behavior-alerts
interface GetBehaviorAlertsRequest {
  severity?: 'low' | 'medium' | 'high' | 'critical';
  alertType?: string;
  isResolved?: boolean;
  page?: number;
  pageSize?: number;
}

interface GetBehaviorAlertsResponse {
  total: number;
  alerts: Array<{
    id: number;
    userId: number;
    userName: string;
    alertType: string;
    severity: string;
    description: string;
    evidence: any;
    isResolved: boolean;
    createdAt: string;
  }>;
}
```

## 四、前端頁面設計

### 4.1 快取管理頁面（修改）
- 添加「查看完整對話」按鈕
- 點擊後顯示對話串的所有問答記錄
- 顯示截圖縮圖，點擊可查看完整圖片

### 4.2 學員學習記錄管理頁面（新增）
- 路徑：`/admin/student-records`
- 功能：
  * 學員列表（顯示學員姓名、總問題數、質量評分、警告數）
  * 點擊學員進入詳情頁面
  * 詳情頁面顯示：
    - 學員基本資訊
    - 學習統計（總問題數、快取命中率、平均質量評分）
    - 學習會話列表（按時間倒序）
    - 每個會話顯示：會話類型、時間、問題數、質量評分、完整對話記錄
    - 異常警告列表

### 4.3 異常警告管理頁面（新增）
- 路徑：`/admin/behavior-alerts`
- 功能：
  * 警告列表（按嚴重程度和時間排序）
  * 篩選功能（嚴重程度、警告類型、是否已處理）
  * 點擊警告查看詳情（學員資訊、證據、完整對話記錄）
  * 標記為已處理

## 五、實作步驟

### 5.1 資料庫修改
1. 修改 `drizzle/schema.ts`，添加新欄位和新表
2. 執行資料庫遷移：`pnpm db:push`

### 5.2 後端API實作
1. 修改快取保存邏輯（添加 conversationId、sessionId、messageIndex）
2. 實作完整對話記錄查詢API
3. 實作學員學習記錄查詢API
4. 實作學習行為分析API
5. 實作異常警告列表API

### 5.3 前端頁面實作
1. 修改快取管理頁面（添加查看完整對話功能、顯示截圖）
2. 創建學員學習記錄管理頁面
3. 創建異常警告管理頁面

### 5.4 測試
1. 測試快取保存功能（包含截圖）
2. 測試完整對話記錄查詢
3. 測試學員學習記錄查詢
4. 測試學習行為分析
5. 測試異常警告功能

## 六、技術亮點

1. **對話串關聯**：使用 conversationId 和 sessionId 雙重關聯，確保對話記錄的完整性
2. **學習行為分析**：多維度評估學員的學習質量（問題質量、學習頻率、問題相關性等）
3. **異常警告系統**：自動檢測可疑的學習行為，提醒管理員人工審核
4. **截圖保存**：將截圖保存到快取系統，方便管理員查看學員提問的內容
5. **完整對話記錄**：不只是單一問答，而是完整的對話串，讓管理員了解學員的學習脈絡
