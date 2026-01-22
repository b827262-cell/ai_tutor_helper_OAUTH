# PDF 拆題系統架構設計文檔

**專案名稱**：iBrain 智能助教 - PDF 拆題系統  
**版本**：v1.0  
**撰寫日期**：2026-01-22  
**作者**：Manus AI

---

## 一、系統概述

PDF 拆題系統是 iBrain 智能助教的核心功能模組，旨在自動化處理考試題目的匯入流程。系統支援 **PDF、Word、Excel** 三種格式的檔案上傳，透過 **OCR 文字識別**、**題型自動分類**、**圖片擷取與裁切** 等技術，將考題自動拆解並儲存至題庫，大幅減少管理員手動輸入題目的工作量。

### 核心功能

本系統提供以下核心功能：

1. **多格式檔案上傳**：支援 PDF、Word (.docx)、Excel (.xlsx) 三種格式，自動識別檔案類型並進行相應處理。
2. **智能題型分類**：自動識別題目類型，包含單選題、複選題、申論題和題組型題目，並根據題型結構進行拆解。
3. **OCR 文字識別**：針對圖片型 PDF 或掃描文件，使用 OCR 技術提取文字內容，確保題目內容完整識別。
4. **圖片自動擷取與裁切**：自動從 PDF 中擷取題目相關圖片，支援手動裁切和調整，確保圖片與題目正確對應。
5. **題組型題目支援**：支援一個題幹包含多個小題的題組結構，自動拆解並建立關聯關係。

---

## 二、技術架構

### 2.1 系統架構圖

```
┌─────────────────────────────────────────────────────────────┐
│                      前端 (React + TypeScript)                │
├─────────────────────────────────────────────────────────────┤
│  檔案上傳介面  │  題目預覽與編輯  │  圖片裁切工具  │  批量匯入  │
└─────────────────────────────────────────────────────────────┘
                              ↓ tRPC API
┌─────────────────────────────────────────────────────────────┐
│                    後端 (Node.js + tRPC)                      │
├─────────────────────────────────────────────────────────────┤
│  檔案處理模組  │  OCR 識別模組  │  題型分類模組  │  圖片處理  │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                    資料庫 (SQLite/MySQL)                      │
├─────────────────────────────────────────────────────────────┤
│  exam_questions  │  question_groups  │  question_images      │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                    儲存服務 (S3 / Local)                      │
├─────────────────────────────────────────────────────────────┤
│              圖片檔案儲存 (PNG, JPEG, WebP)                   │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 技術選型

本系統採用以下技術方案：

| 技術層級 | 技術選型 | 說明 |
|---------|---------|------|
| **前端框架** | React 19 + TypeScript | 提供類型安全和現代化的 UI 開發體驗 |
| **UI 組件庫** | Radix UI + Tailwind CSS | 無障礙設計和高度可定制的 UI 組件 |
| **圖片裁切** | react-image-crop | 輕量級的圖片裁切工具，支援拖拽和縮放 |
| **後端框架** | Node.js + tRPC 11 | 類型安全的 API 開發，前後端類型共享 |
| **PDF 處理** | pdfjs-dist (legacy build) | Mozilla 開發的 PDF 解析庫，支援文字和圖片提取 |
| **Word 處理** | mammoth.js | 提取 .docx 文件的文字和圖片內容 |
| **Excel 處理** | xlsx (SheetJS) | 解析 Excel 表格，支援多工作表和格式化內容 |
| **OCR 識別** | Gemini 2.5 Flash Vision API | 使用 Google 的多模態 LLM 進行圖片文字識別 |
| **題型分類** | Gemini 2.5 Flash | 使用 LLM 進行智能題型分類和結構化提取 |
| **圖片處理** | Sharp | 高效能的圖片處理庫，支援裁切、縮放、格式轉換 |
| **檔案儲存** | S3 (Manus Storage API) | 雲端儲存服務，支援大量圖片檔案的儲存和存取 |

---

## 三、資料庫設計

### 3.1 題組資料表 (question_groups)

題組資料表用於儲存題組型題目的題幹資訊，一個題組可以包含多個小題。

```sql
CREATE TABLE question_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL,           -- 考試類型 ID
  subject_id INTEGER NOT NULL,            -- 科目 ID
  year INTEGER,                           -- 考試年度
  stem_content TEXT NOT NULL,             -- 題幹內容 (富文本 HTML)
  stem_images TEXT,                       -- 題幹圖片 URL (JSON 陣列)
  created_at INTEGER NOT NULL,            -- 創建時間 (Unix timestamp)
  updated_at INTEGER NOT NULL,            -- 更新時間 (Unix timestamp)
  FOREIGN KEY (category_id) REFERENCES exam_categories(id),
  FOREIGN KEY (subject_id) REFERENCES exam_subjects(id)
);
```

### 3.2 題目資料表 (exam_questions) 擴充

在現有的 `exam_questions` 資料表中添加 `group_id` 欄位，用於關聯題組。

```sql
ALTER TABLE exam_questions ADD COLUMN group_id INTEGER;
ALTER TABLE exam_questions ADD COLUMN sub_question_number INTEGER; -- 小題編號 (1, 2, 3...)

-- 添加外鍵約束
ALTER TABLE exam_questions ADD CONSTRAINT fk_group_id 
  FOREIGN KEY (group_id) REFERENCES question_groups(id) ON DELETE CASCADE;
```

### 3.3 圖片資料表 (question_images)

用於儲存題目和題組的圖片資訊，支援多張圖片和裁切資訊。

```sql
CREATE TABLE question_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id INTEGER,                    -- 題目 ID (可為 NULL，表示屬於題組)
  group_id INTEGER,                       -- 題組 ID (可為 NULL，表示屬於題目)
  image_url TEXT NOT NULL,                -- 圖片 URL (S3 路徑)
  image_key TEXT NOT NULL,                -- S3 儲存 key
  crop_info TEXT,                         -- 裁切資訊 (JSON: {x, y, width, height})
  display_order INTEGER DEFAULT 0,        -- 顯示順序
  created_at INTEGER NOT NULL,
  FOREIGN KEY (question_id) REFERENCES exam_questions(id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES question_groups(id) ON DELETE CASCADE
);
```

### 3.4 資料關聯示意

```
question_groups (題組)
    ├── stem_content: "根據以下資料，回答問題 1-3："
    ├── stem_images: ["https://s3.../chart.png"]
    └── exam_questions (小題)
          ├── sub_question_number: 1
          ├── content: "該資料顯示的趨勢為何？"
          ├── sub_question_number: 2
          ├── content: "根據圖表，2023 年的數值為何？"
          └── sub_question_number: 3
              └── content: "請分析該趨勢的可能原因。"
```

---

## 四、檔案處理流程

### 4.1 PDF 處理流程

PDF 檔案的處理流程分為以下步驟：

**步驟 1：檔案上傳與驗證**

前端使用者上傳 PDF 檔案後，系統首先進行檔案驗證，包含檔案大小（限制 16MB）、檔案類型（MIME type 檢查）和頁數限制（建議 10 頁以內）。驗證通過後，檔案透過 tRPC API 上傳至後端。

**步驟 2：PDF 解析與文字提取**

後端使用 `pdfjs-dist` 解析 PDF 檔案，提取每一頁的文字內容。如果 PDF 是掃描文件（無法提取文字），則進入 OCR 識別流程。

```typescript
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

async function extractTextFromPDF(pdfBuffer: Buffer): Promise<string[]> {
  const pdf = await pdfjsLib.getDocument({ data: pdfBuffer }).promise;
  const pages: string[] = [];
  
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((item: any) => item.str).join(' ');
    pages.push(pageText);
  }
  
  return pages;
}
```

**步驟 3：圖片擷取**

使用 `pdfjs-dist` 的 `getOperatorList` 方法擷取 PDF 中的圖片物件，並轉換為 PNG 格式儲存至 S3。

```typescript
async function extractImagesFromPDF(pdfBuffer: Buffer): Promise<string[]> {
  const pdf = await pdfjsLib.getDocument({ data: pdfBuffer }).promise;
  const imageUrls: string[] = [];
  
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const operatorList = await page.getOperatorList();
    
    // 提取圖片物件並上傳至 S3
    // (詳細實作省略)
  }
  
  return imageUrls;
}
```

**步驟 4：OCR 文字識別（如需要）**

如果 PDF 無法提取文字，則將每一頁轉換為圖片，並使用 Gemini Vision API 進行 OCR 識別。

```typescript
import { invokeLLM } from './server/_core/llm';

async function ocrPDFPage(imageUrl: string): Promise<string> {
  const response = await invokeLLM({
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: '請辨識這張圖片中的所有文字，保持原有格式和排版。' },
          { type: 'image_url', image_url: { url: imageUrl } }
        ]
      }
    ]
  });
  
  return response.choices[0].message.content;
}
```

**步驟 5：題型分類與拆解**

將提取的文字內容傳送給 Gemini 2.5 Flash，使用結構化輸出 (JSON Schema) 進行題型分類和題目拆解。

```typescript
const response = await invokeLLM({
  messages: [
    {
      role: 'system',
      content: '你是一個專業的考題分析助手，負責將考題文字拆解為結構化的題目資料。'
    },
    {
      role: 'user',
      content: `請分析以下考題內容，並拆解為結構化的題目資料：\n\n${extractedText}`
    }
  ],
  response_format: {
    type: 'json_schema',
    json_schema: {
      name: 'question_extraction',
      strict: true,
      schema: {
        type: 'object',
        properties: {
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: { type: 'string', enum: ['single', 'multiple', 'essay', 'group'] },
                content: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                answer: { type: 'string' },
                explanation: { type: 'string' },
                group_stem: { type: 'string' },
                sub_questions: { type: 'array' }
              },
              required: ['type', 'content']
            }
          }
        },
        required: ['questions']
      }
    }
  }
});
```

**步驟 6：圖片與題目關聯**

根據題目內容中的圖片標記（如「如圖所示」、「見下圖」），自動將擷取的圖片與題目進行關聯。如果無法自動關聯，則提供前端介面讓管理員手動選擇。

### 4.2 Word 處理流程

Word 檔案的處理流程與 PDF 類似，但使用 `mammoth.js` 進行文字和圖片提取。

```typescript
import mammoth from 'mammoth';

async function extractTextFromWord(wordBuffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer: wordBuffer });
  return result.value;
}

async function extractImagesFromWord(wordBuffer: Buffer): Promise<string[]> {
  const result = await mammoth.convertToHtml({
    buffer: wordBuffer,
    convertImage: mammoth.images.imgElement(async (image) => {
      const imageBuffer = await image.read();
      // 上傳至 S3 並返回 URL
      const { url } = await storagePut(`word-images/${Date.now()}.png`, imageBuffer, 'image/png');
      return { src: url };
    })
  });
  
  // 從 HTML 中提取圖片 URL
  const imageUrls = result.value.match(/src="([^"]+)"/g)?.map(m => m.slice(5, -1)) || [];
  return imageUrls;
}
```

### 4.3 Excel 處理流程

Excel 檔案通常用於批量匯入題目，每一列代表一個題目，欄位包含題型、題目內容、選項、答案、解析等。

```typescript
import * as XLSX from 'xlsx';

async function parseExcelQuestions(excelBuffer: Buffer): Promise<Question[]> {
  const workbook = XLSX.read(excelBuffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json(worksheet);
  
  return data.map((row: any) => ({
    type: row['題型'],
    content: row['題目內容'],
    optionA: row['選項A'],
    optionB: row['選項B'],
    optionC: row['選項C'],
    optionD: row['選項D'],
    answer: row['答案'],
    explanation: row['解析']
  }));
}
```

---

## 五、題型分類邏輯

### 5.1 題型識別規則

系統使用 LLM 進行智能題型分類，並結合以下規則進行輔助判斷：

| 題型 | 識別規則 | 範例 |
|------|---------|------|
| **單選題** | 包含「下列何者」、「以下何者」、「選出正確答案」等關鍵字，且選項為 A/B/C/D | 下列何者為民法中的物權？(A) 所有權 (B) 債權 (C) 繼承權 (D) 親權 |
| **複選題** | 包含「下列何者為是」、「選出所有正確答案」、「可能包含多個答案」等關鍵字 | 下列何者為憲法保障的基本權利？(複選) (A) 言論自由 (B) 居住自由 (C) 財產權 (D) 工作權 |
| **申論題** | 包含「請說明」、「試論述」、「請分析」、「請比較」等關鍵字，且無選項 | 請說明民法中「善意取得」的構成要件及其法律效果。 |
| **題組型** | 包含題幹（共同資訊）和多個小題，通常有「根據以下資料」、「閱讀下文」等引導語 | 根據以下統計圖表，回答問題 1-3：(圖表) 1. 該圖表顯示的趨勢為何？ 2. 2023 年的數值為何？ 3. 請分析該趨勢的可能原因。 |

### 5.2 LLM 題型分類 Prompt

系統使用以下 System Prompt 指導 LLM 進行題型分類：

```
你是一個專業的考題分析助手，負責將考題文字拆解為結構化的題目資料。

請根據以下規則進行題型分類：

1. **單選題**：題目包含明確的選項（A/B/C/D），且只有一個正確答案。
2. **複選題**：題目包含選項，但可能有多個正確答案，通常會標註「複選」或「選出所有正確答案」。
3. **申論題**：題目無選項，要求考生進行文字論述、分析或說明。
4. **題組型**：包含一個題幹（共同資訊，如圖表、文章、資料）和多個小題，每個小題可以是單選、複選或申論。

請將題目拆解為以下 JSON 格式：

{
  "questions": [
    {
      "type": "single" | "multiple" | "essay" | "group",
      "content": "題目內容",
      "options": ["選項A", "選項B", "選項C", "選項D"],  // 僅單選和複選題需要
      "answer": "正確答案",                              // 僅單選和複選題需要
      "explanation": "解析",
      "group_stem": "題幹內容",                          // 僅題組型需要
      "sub_questions": [...]                            // 僅題組型需要，包含多個小題
    }
  ]
}

注意事項：
- 保持題目內容的原始格式和排版。
- 如果題目包含圖片，請在內容中標註「[圖片]」。
- 如果無法確定題型，請標註為「unknown」並提供原始內容。
```

---

## 六、圖片處理與裁切

### 6.1 圖片擷取流程

從 PDF 或 Word 中擷取的圖片可能包含多個題目或不相關的內容，因此需要提供圖片裁切功能。

**前端圖片裁切工具**

使用 `react-image-crop` 提供視覺化的圖片裁切介面，讓管理員可以手動選擇題目相關的圖片區域。

```tsx
import ReactCrop, { Crop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';

function ImageCropTool({ imageUrl, onCropComplete }: Props) {
  const [crop, setCrop] = useState<Crop>({
    unit: '%',
    x: 0,
    y: 0,
    width: 100,
    height: 100
  });

  const handleCropComplete = async (crop: Crop) => {
    // 將裁切資訊傳送給後端
    await onCropComplete({
      x: crop.x,
      y: crop.y,
      width: crop.width,
      height: crop.height
    });
  };

  return (
    <ReactCrop
      crop={crop}
      onChange={setCrop}
      onComplete={handleCropComplete}
    >
      <img src={imageUrl} alt="待裁切圖片" />
    </ReactCrop>
  );
}
```

**後端圖片裁切處理**

使用 `Sharp` 庫根據前端傳送的裁切資訊進行圖片處理。

```typescript
import sharp from 'sharp';

async function cropImage(
  imageUrl: string,
  cropInfo: { x: number; y: number; width: number; height: number }
): Promise<string> {
  // 下載原始圖片
  const response = await fetch(imageUrl);
  const imageBuffer = Buffer.from(await response.arrayBuffer());
  
  // 裁切圖片
  const croppedBuffer = await sharp(imageBuffer)
    .extract({
      left: Math.round(cropInfo.x),
      top: Math.round(cropInfo.y),
      width: Math.round(cropInfo.width),
      height: Math.round(cropInfo.height)
    })
    .toBuffer();
  
  // 上傳至 S3
  const { url } = await storagePut(
    `cropped-images/${Date.now()}.png`,
    croppedBuffer,
    'image/png'
  );
  
  return url;
}
```

### 6.2 圖片與題目自動關聯

系統使用 LLM 分析題目內容和圖片，自動判斷圖片與題目的關聯性。

```typescript
async function associateImageWithQuestion(
  questionContent: string,
  imageUrls: string[]
): Promise<string[]> {
  const response = await invokeLLM({
    messages: [
      {
        role: 'system',
        content: '你是一個專業的考題分析助手，負責判斷圖片與題目的關聯性。'
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: `題目內容：${questionContent}\n\n請從以下圖片中選出與題目相關的圖片編號（從 0 開始）：` },
          ...imageUrls.map((url, index) => ({
            type: 'image_url' as const,
            image_url: { url }
          }))
        ]
      }
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'image_association',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            related_images: { type: 'array', items: { type: 'integer' } }
          },
          required: ['related_images']
        }
      }
    }
  });
  
  const result = JSON.parse(response.choices[0].message.content);
  return result.related_images.map((index: number) => imageUrls[index]);
}
```

---

## 七、前端介面設計

### 7.1 檔案上傳介面

前端提供直覺的檔案上傳介面，支援拖放上傳和檔案選擇器。

**功能需求**

- 支援拖放上傳 PDF、Word、Excel 檔案
- 顯示檔案上傳進度條
- 顯示檔案驗證結果（檔案大小、頁數、格式）
- 提供「取消上傳」按鈕

**UI 設計**

```tsx
function FileUploadInterface() {
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  
  return (
    <div
      className={`border-2 border-dashed rounded-lg p-8 text-center ${
        isDragging ? 'border-primary bg-primary/5' : 'border-border'
      }`}
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleFileDrop}
    >
      <Upload className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
      <h3 className="text-lg font-semibold mb-2">上傳考題檔案</h3>
      <p className="text-sm text-muted-foreground mb-4">
        支援 PDF、Word、Excel 格式，最大 16MB
      </p>
      <Button onClick={() => fileInputRef.current?.click()}>
        選擇檔案
      </Button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.xlsx"
        className="hidden"
        onChange={handleFileSelect}
      />
      {uploadProgress > 0 && (
        <div className="mt-4">
          <Progress value={uploadProgress} />
          <p className="text-sm text-muted-foreground mt-2">
            上傳中... {uploadProgress}%
          </p>
        </div>
      )}
    </div>
  );
}
```

### 7.2 題目預覽與編輯介面

檔案上傳後，系統自動拆解題目並顯示預覽介面，讓管理員可以檢查和修改題目內容。

**功能需求**

- 顯示拆解後的題目列表
- 支援編輯題目內容、選項、答案、解析
- 支援刪除或合併題目
- 支援調整圖片與題目的關聯
- 支援批量匯入題庫

**UI 設計**

```tsx
function QuestionPreviewInterface({ questions }: Props) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">
          已識別 {questions.length} 個題目
        </h3>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleReject}>
            取消匯入
          </Button>
          <Button onClick={handleImport}>
            確認匯入題庫
          </Button>
        </div>
      </div>
      
      {questions.map((question, index) => (
        <Card key={index}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <Badge>{getQuestionTypeLabel(question.type)}</Badge>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => handleEdit(index)}>
                  <Edit className="w-4 h-4" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => handleDelete(index)}>
                  <Trash className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div>
                <strong>題目：</strong>
                <div dangerouslySetInnerHTML={{ __html: question.content }} />
              </div>
              {question.options && (
                <div>
                  <strong>選項：</strong>
                  <ul className="list-disc list-inside">
                    {question.options.map((option, i) => (
                      <li key={i}>{option}</li>
                    ))}
                  </ul>
                </div>
              )}
              {question.answer && (
                <div>
                  <strong>答案：</strong> {question.answer}
                </div>
              )}
              {question.images && question.images.length > 0 && (
                <div>
                  <strong>相關圖片：</strong>
                  <div className="flex gap-2 mt-2">
                    {question.images.map((img, i) => (
                      <img
                        key={i}
                        src={img}
                        alt={`圖片 ${i + 1}`}
                        className="w-32 h-32 object-cover rounded border"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
```

### 7.3 圖片裁切介面

提供視覺化的圖片裁切工具，讓管理員可以精確選擇題目相關的圖片區域。

**功能需求**

- 支援拖拽選擇裁切區域
- 支援縮放和旋轉圖片
- 顯示裁切預覽
- 支援儲存裁切結果

---

## 八、API 設計

### 8.1 檔案上傳 API

```typescript
// server/routers.ts

export const questionExtractionRouter = {
  // 上傳檔案並拆解題目
  uploadAndExtract: protectedProcedure
    .input(z.object({
      file: z.instanceof(Buffer),
      fileName: z.string(),
      mimeType: z.string(),
      categoryId: z.number(),
      subjectId: z.number(),
      year: z.number().optional()
    }))
    .mutation(async ({ input, ctx }) => {
      // 1. 驗證檔案
      if (input.file.length > 16 * 1024 * 1024) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '檔案大小超過 16MB' });
      }
      
      // 2. 根據檔案類型進行處理
      let extractedData;
      if (input.mimeType === 'application/pdf') {
        extractedData = await extractQuestionsFromPDF(input.file);
      } else if (input.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        extractedData = await extractQuestionsFromWord(input.file);
      } else if (input.mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
        extractedData = await extractQuestionsFromExcel(input.file);
      } else {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '不支援的檔案格式' });
      }
      
      // 3. 返回拆解結果
      return {
        questions: extractedData.questions,
        images: extractedData.images
      };
    }),
  
  // 批量匯入題目
  batchImport: adminProcedure
    .input(z.object({
      questions: z.array(z.object({
        type: z.enum(['single', 'multiple', 'essay', 'group']),
        content: z.string(),
        options: z.array(z.string()).optional(),
        answer: z.string().optional(),
        explanation: z.string().optional(),
        images: z.array(z.string()).optional(),
        groupStem: z.string().optional(),
        subQuestions: z.array(z.any()).optional()
      })),
      categoryId: z.number(),
      subjectId: z.number(),
      year: z.number().optional()
    }))
    .mutation(async ({ input, ctx }) => {
      // 批量插入題目至資料庫
      const insertedQuestions = [];
      
      for (const question of input.questions) {
        if (question.type === 'group') {
          // 處理題組型題目
          const groupId = await db.insertQuestionGroup({
            categoryId: input.categoryId,
            subjectId: input.subjectId,
            year: input.year,
            stemContent: question.groupStem!,
            stemImages: JSON.stringify(question.images || [])
          });
          
          for (const subQuestion of question.subQuestions!) {
            await db.insertQuestion({
              ...subQuestion,
              groupId,
              categoryId: input.categoryId,
              subjectId: input.subjectId,
              year: input.year
            });
          }
        } else {
          // 處理一般題目
          await db.insertQuestion({
            ...question,
            categoryId: input.categoryId,
            subjectId: input.subjectId,
            year: input.year
          });
        }
      }
      
      return { success: true, count: input.questions.length };
    }),
  
  // 裁切圖片
  cropImage: protectedProcedure
    .input(z.object({
      imageUrl: z.string(),
      cropInfo: z.object({
        x: z.number(),
        y: z.number(),
        width: z.number(),
        height: z.number()
      })
    }))
    .mutation(async ({ input }) => {
      const croppedUrl = await cropImage(input.imageUrl, input.cropInfo);
      return { url: croppedUrl };
    })
};
```

---

## 九、實作步驟與時程規劃

### 9.1 開發階段劃分

本系統的開發分為以下四個階段：

| 階段 | 任務 | 預估時間 |
|------|------|---------|
| **階段一：資料庫設計** | 創建 question_groups、question_images 資料表，修改 exam_questions 資料表 | 1 天 |
| **階段二：後端 API 開發** | 實作檔案上傳、PDF/Word/Excel 解析、OCR 識別、題型分類、圖片處理 API | 3-5 天 |
| **階段三：前端介面開發** | 實作檔案上傳介面、題目預覽與編輯介面、圖片裁切工具 | 3-5 天 |
| **階段四：測試與優化** | 單元測試、整合測試、效能優化、錯誤處理 | 2-3 天 |

**總預估時間**：9-14 天

### 9.2 詳細實作步驟

**階段一：資料庫設計（1 天）**

1. 創建 `question_groups` 資料表
2. 創建 `question_images` 資料表
3. 修改 `exam_questions` 資料表，添加 `group_id` 和 `sub_question_number` 欄位
4. 執行資料庫遷移並測試

**階段二：後端 API 開發（3-5 天）**

1. 實作 PDF 文字提取功能（使用 pdfjs-dist）
2. 實作 PDF 圖片擷取功能
3. 實作 Word 文字和圖片提取功能（使用 mammoth）
4. 實作 Excel 解析功能（使用 xlsx）
5. 實作 OCR 識別功能（使用 Gemini Vision API）
6. 實作題型分類功能（使用 Gemini 2.5 Flash + JSON Schema）
7. 實作圖片裁切功能（使用 Sharp）
8. 實作圖片與題目自動關聯功能
9. 實作批量匯入 API
10. 創建單元測試

**階段三：前端介面開發（3-5 天）**

1. 創建檔案上傳介面（支援拖放和進度條）
2. 創建題目預覽與編輯介面
3. 整合富文本編輯器（已完成，可直接使用）
4. 創建圖片裁切工具（使用 react-image-crop）
5. 實作批量匯入確認流程
6. 添加錯誤處理和友善提示

**階段四：測試與優化（2-3 天）**

1. 測試 PDF 拆題功能（單選、複選、申論、題組）
2. 測試 Word 拆題功能
3. 測試 Excel 批量匯入功能
4. 測試 OCR 識別準確度
5. 測試圖片裁切和關聯功能
6. 效能優化（大檔案處理、並發上傳）
7. 錯誤處理和邊界情況測試

---

## 十、風險與挑戰

### 10.1 技術風險

本系統在實作過程中可能面臨以下技術風險：

**OCR 識別準確度**

掃描品質差或排版複雜的 PDF 可能導致 OCR 識別錯誤。**緩解措施**：提供人工校對介面，讓管理員可以手動修正識別錯誤的內容。

**題型分類準確度**

LLM 可能無法正確識別複雜的題型結構，特別是題組型題目。**緩解措施**：提供題型手動調整功能，並持續優化 System Prompt 和範例。

**大檔案處理效能**

處理超過 10 頁的 PDF 或大量圖片可能導致伺服器負載過高。**緩解措施**：實作分頁處理和非同步任務佇列，避免阻塞主執行緒。

**圖片與題目關聯錯誤**

自動關聯可能將圖片分配給錯誤的題目。**緩解措施**：提供視覺化的圖片關聯介面，讓管理員可以手動調整。

### 10.2 使用者體驗挑戰

**上傳等待時間**

大檔案的處理可能需要較長時間，影響使用者體驗。**解決方案**：顯示詳細的處理進度（如「正在提取文字... 50%」），並提供取消功能。

**題目校對工作量**

自動拆解的題目可能需要大量人工校對。**解決方案**：提供批量編輯功能，並持續優化 LLM 的識別準確度。

---

## 十一、未來擴展方向

### 11.1 AI 自動生成題目

基於現有題庫，使用 LLM 自動生成相似題目，擴充題庫規模。

### 11.2 題目難度自動評估

使用 LLM 分析題目內容，自動評估題目難度（簡單、中等、困難）。

### 11.3 題目標籤系統

自動為題目添加標籤（如「民法-物權」、「會計-財務報表」），方便分類和搜尋。

### 11.4 多語言支援

支援英文、日文等其他語言的考題拆解和識別。

---

## 十二、總結

PDF 拆題系統是 iBrain 智能助教的核心功能，透過 **OCR 文字識別**、**LLM 題型分類**、**圖片自動擷取與裁切** 等技術，大幅簡化了題庫管理的工作流程。本文檔詳細規劃了系統的技術架構、資料庫設計、API 設計和前端介面，並提供了完整的實作步驟和時程規劃。

在實作過程中，需要特別注意 **OCR 識別準確度**、**題型分類準確度** 和 **大檔案處理效能** 等技術風險，並提供友善的人工校對介面，確保題目品質。未來可以進一步擴展 **AI 自動生成題目**、**題目難度自動評估** 等功能，持續提升系統的智能化程度。

---

**文檔版本**：v1.0  
**最後更新**：2026-01-22  
**作者**：Manus AI
