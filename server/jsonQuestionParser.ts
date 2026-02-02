/**
 * JSON 考題解析模組
 * 
 * 從 OCR 輸出的 JSON 檔案中提取考題資訊
 * 支援高點考古題格式（試題評析、考點命中、答案）
 */

interface JsonPage {
  page_number: number;
  text: string;
  success: boolean;
}

interface JsonDocument {
  file_name: string;
  total_pages: number;
  pages: JsonPage[];
}

interface ParsedQuestion {
  questionNumber: string;
  content: string;
  questionAnalysis?: string;
  keyPoints?: string;
  explanation?: string;
  subject?: string;
}

/**
 * 從 JSON 解析考題
 * @param jsonContent JSON 檔案內容（字串或物件）
 * @returns 解析後的考題陣列
 */
export function parseQuestionsFromJson(jsonContent: string | JsonDocument): ParsedQuestion[] {
  try {
    // 如果是字串，先解析成物件
    const jsonDoc: JsonDocument = typeof jsonContent === 'string' 
      ? JSON.parse(jsonContent) 
      : jsonContent;

    // 合併所有頁面的文字
    const fullText = jsonDoc.pages
      .filter(page => page.success && page.text)
      .map(page => page.text)
      .join('\n\n');

    if (!fullText.trim()) {
      throw new Error('JSON 中沒有有效的文字內容');
    }

    // 提取科目名稱
    const subjectMatch = fullText.match(/# 《(.+?)》/);
    const subject = subjectMatch ? subjectMatch[1] : '';

    // 拆解題目
    const questions = extractQuestions(fullText, subject);

    return questions;
  } catch (error: any) {
    throw new Error(`JSON 解析失敗：${error.message}`);
  }
}

/**
 * 從完整文字中提取題目
 * @param fullText 完整文字內容
 * @param subject 科目名稱
 * @returns 解析後的考題陣列
 */
function extractQuestions(fullText: string, subject: string): ParsedQuestion[] {
  const questions: ParsedQuestion[] = [];

  // 使用正則表達式匹配題號（一、二、三、四、等）
  // 匹配模式：題號 + 題目內容 + 表格（試題評析、考點命中）+ 答案
  const questionPattern = /([一二三四五六七八九十百]+)、(.+?)(?=(?:[一二三四五六七八九十百]+)、|$)/gs;

  let match;
  while ((match = questionPattern.exec(fullText)) !== null) {
    const questionNumber = match[1];
    const questionBlock = match[2];

    // 提取題目內容（從題號到表格之前）
    const contentMatch = questionBlock.match(/^(.+?)(?=<table>|$)/s);
    const content = contentMatch ? contentMatch[1].trim() : questionBlock.trim();

    // 提取試題評析
    const analysisMatch = questionBlock.match(/<td>試題評析<\/td><td>(.+?)<\/td>/s);
    const questionAnalysis = analysisMatch ? cleanHtmlContent(analysisMatch[1]) : undefined;

    // 提取考點命中
    const keyPointsMatch = questionBlock.match(/<td>考點命中<\/td><td>(.+?)<\/td>/s);
    const keyPoints = keyPointsMatch ? cleanHtmlContent(keyPointsMatch[1]) : undefined;

    // 提取答案（答：後的內容）
    const answerMatch = questionBlock.match(/答：\s*\n\n(.+?)(?=\n\n[一二三四五六七八九十百]+、|$)/s);
    const explanation = answerMatch ? answerMatch[1].trim() : undefined;

    questions.push({
      questionNumber,
      content,
      questionAnalysis,
      keyPoints,
      explanation,
      subject,
    });
  }

  return questions;
}

/**
 * 清理 HTML 內容
 * @param html HTML 字串
 * @returns 清理後的純文字
 */
function cleanHtmlContent(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n') // 將 <br> 轉換成換行
    .replace(/<\/?[^>]+(>|$)/g, '') // 移除其他 HTML 標籤
    .trim();
}

/**
 * 驗證 JSON 格式是否正確
 * @param jsonContent JSON 內容
 * @returns 是否為有效的 JSON 格式
 */
export function isValidQuestionJson(jsonContent: string | object): boolean {
  try {
    const jsonDoc = typeof jsonContent === 'string' ? JSON.parse(jsonContent) : jsonContent;
    
    // 檢查必要欄位
    if (!jsonDoc.file_name || !jsonDoc.total_pages || !Array.isArray(jsonDoc.pages)) {
      return false;
    }

    // 檢查至少有一頁有內容
    const hasValidPage = jsonDoc.pages.some((page: JsonPage) => 
      page.success && page.text && page.text.trim().length > 0
    );

    return hasValidPage;
  } catch {
    return false;
  }
}

/**
 * 從 JSON 中提取 PDF 檔名
 * @param jsonContent JSON 內容
 * @returns PDF 檔名
 */
export function extractPdfFileName(jsonContent: string | JsonDocument): string {
  try {
    const jsonDoc: JsonDocument = typeof jsonContent === 'string' 
      ? JSON.parse(jsonContent) 
      : jsonContent;
    
    return jsonDoc.file_name || '';
  } catch {
    return '';
  }
}
