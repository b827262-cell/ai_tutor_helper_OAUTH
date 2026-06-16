// 共用 types，供 TutorChat.tsx 和 ChaptersTab.tsx 使用
export interface Source {
  bookId: number;
  bookTitle: string;
  page: number;
  snippet: string;
  type: "book" | "exam" | "chapter" | "unitqa" | "chapterqa";
  // 精選考題完整資料
  questionText?: string;
  options?: Array<{ label: string; text: string; isCorrect?: boolean }>;
  correctAnswer?: string;
  explanation?: string;
  // 精選簡答完整資料
  answer?: string;
}

export interface Message {
  role: "user" | "assistant";
  content: string;
  imageUrls?: string[];
  sources?: Source[];
  createdAt?: number;
  followUpQuestions?: string[]; // AI 回答後的進一步思考問題
  isStreaming?: boolean; // 是否正在流式輸出中
  isDetailDone?: boolean; // 是否已點擊詳細解析（點後隱藏按鈕）
  quizData?: {
    questions: Array<{
      id: number;
      sessionId: number | null;
      questionText: string;
      optionA: string | null;
      optionB: string | null;
      optionC: string | null;
      optionD: string | null;
      correctAnswer: string | null;
      explanation: string | null;
      pdfPage: number | null;
      sourceTag: string | null;
      sourceYear: number | null;
      sourceSchool: string | null;
      questionType: string | null;
      sortOrder: number | null;
    }>;
    totalCount: number;         // 符合條件的總題數
    pendingLimit?: boolean;       // true = 等待使用者選擇出題數量
    pendingSolveBookSelection?: boolean;  // true = 等待使用者選擇解題書
    solveBooks?: Array<{ solveBookId: number; title: string; year: number | null }>;  // 可選解題書清單
    sessionTitle: string | null;
    solveBookId: number | null;
    sessionId: number | null;
    matchMethod: string | null;
    solveBookTitle: string | null;
    keywordSearch?: boolean;  // true = 由關鍵字搜尋觸發
    searchKeywords?: string[];  // 搜尋用的關鍵字
    examPoints?: Array<{ title: string; description: string }>;  // 找不到考題時 AI 生成的可能考點
    searchMode?: 'page' | 'chapter';  // 搜尋模式
  }; // 「這頁有考題嗎？」的考題資料
}

