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
  type?: 'multiple_choice' | 'essay'; // 題目類型
  optionA?: string; // 選項 A
  optionB?: string; // 選項 B
  optionC?: string; // 選項 C
  optionD?: string; // 選項 D
  optionE?: string; // 選項 E
  questionAnalysis?: string;
  keyPoints?: string;
  explanation?: string;
  subject?: string;
  // 題組相關欄位
  isGroupQuestion?: boolean; // 是否為題組題目
  groupStemContent?: string; // 題組共同內容
  subQuestionNumber?: number; // 小題編號（1, 2, 3...）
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

  console.log('[extractQuestions] 開始提取題目');
  console.log('[extractQuestions] 完整文字長度:', fullText.length);
  console.log('[extractQuestions] 科目:', subject);
  console.log('[extractQuestions] 前 500 字元:', fullText.substring(0, 500));

  // 檢測題號格式：阿拉伯數字（1. 2. 3.）或中文數字（一、二、三）
  // 修正：支援無空格的題號格式（例如「1.X」），將 \s+ 改為 \s*
  const hasArabicNumbers = /(?:^|\n)(\d+)\.?\s*[^\n]+/m.test(fullText);
  // 中文數字格式：要求題號後面有 <table> 標籤（高點考古題格式）
  const hasChineseNumbers = /[一二三四五六七八九十百]+、[\s\S]+?<table>/.test(fullText);
  
  console.log('[extractQuestions] 題號格式檢測:');
  console.log('  - 阿拉伯數字:', hasArabicNumbers);
  console.log('  - 中文數字:', hasChineseNumbers);

  if (hasArabicNumbers) {
    // 格式 1：阿拉伯數字題號 + 選擇題格式（初等考試格式）
    return extractArabicNumberQuestions(fullText, subject);
  } else if (hasChineseNumbers) {
    // 格式 2：中文數字題號 + HTML 表格（高點考古題格式）
    return extractChineseNumberQuestions(fullText, subject);
  } else {
    console.warn('[extractQuestions] 無法識別題號格式');
    return [];
  }
}

/**
 * 提取中文數字題號的題目（高點考古題格式）
 */
function extractChineseNumberQuestions(fullText: string, subject: string): ParsedQuestion[] {
  const questions: ParsedQuestion[] = [];
  
  // 使用正則表達式匹配題號（一、二、三、四、等）
  // 修改：只匹配帶有 <table> 標籤的題目（高點考古題格式）
  // 匹配模式：題號 + 題目內容 + <table> + 答案
  const questionPattern = /([一二三四五六七八九十百]+)、([\s\S]+?)<table>([\s\S]+?)<\/table>([\s\S]+?)(?=(?:[一二三四五六七八九十百]+)、[\s\S]+?<table>|$)/g;

  let match;
  let matchCount = 0;
  console.log('[extractChineseNumberQuestions] 開始正則匹配...');
  while ((match = questionPattern.exec(fullText)) !== null) {
    matchCount++;
    console.log(`[extractChineseNumberQuestions] 匹配到第 ${matchCount} 個題號: ${match[1]}`);
    const questionNumber = match[1];
    const questionContent = match[2];  // 題目內容（題號到 <table> 之前）
    const tableContent = match[3];     // <table> 內容
    const answerContent = match[4];    // 答案內容（<table> 之後）

    // 題目內容已經是題號到 <table> 之前的部分
    const content = questionContent.trim();

    // 從 <table> 內容中提取試題評析
    const analysisMatch = tableContent.match(/<td>試題評析<\/td><td>([\s\S]+?)<\/td>/s);
    const questionAnalysis = analysisMatch ? cleanHtmlContent(analysisMatch[1]) : undefined;

    // 從 <table> 內容中提取考點命中
    const keyPointsMatch = tableContent.match(/<td>考點命中<\/td><td>([\s\S]+?)<\/td>/s);
    const keyPoints = keyPointsMatch ? cleanHtmlContent(keyPointsMatch[1]) : undefined;

    // 從答案內容中提取答案（答：後的內容）
    const answerMatch = answerContent.match(/答：\s*([\s\S]+?)(?=【版權所有|$)/s);
    const explanation = answerMatch ? answerMatch[1].trim() : undefined;

    console.log(`[extractChineseNumberQuestions] 題號 ${questionNumber}:`);
    console.log(`  - 內容: ${content.substring(0, 50)}...`);
    console.log(`  - 內容長度: ${content.length}`);
    console.log(`  - 試題評析: ${questionAnalysis ? questionAnalysis.substring(0, 30) + '... (' + questionAnalysis.length + ' 字元)' : '無'}`);
    console.log(`  - 考點命中: ${keyPoints ? keyPoints.substring(0, 30) + '... (' + keyPoints.length + ' 字元)' : '無'}`);
    console.log(`  - 答案解析: ${explanation ? explanation.substring(0, 30) + '... (' + explanation.length + ' 字元)' : '無'}`);

    questions.push({
      questionNumber,
      content,
      questionAnalysis,
      keyPoints,
      explanation,
      subject,
    });
  }

  console.log(`[extractChineseNumberQuestions] 共提取 ${questions.length} 題`);
  return questions;
}

/**
 * 提取阿拉伯數字題號的題目（選擇題格式）
 */
function extractArabicNumberQuestions(fullText: string, subject: string): ParsedQuestion[] {
  const questions: ParsedQuestion[] = [];
  
  // 首先識別題組標記：「請依下文回答第 X 題至第 Y 題：」
  const groupPattern = /請依下文回答第\s*(\d+)\s*題至第\s*(\d+)\s*題：([\s\S]+?)(?=\n+\d+\.?\s+)/g;
  const groupMatches: Array<{
    startNum: number;
    endNum: number;
    stemContent: string;
  }> = [];
  
  let groupMatch;
  while ((groupMatch = groupPattern.exec(fullText)) !== null) {
    const startNum = parseInt(groupMatch[1]);
    const endNum = parseInt(groupMatch[2]);
    const stemContent = groupMatch[3].trim();
    
    console.log(`[題組識別] 找到題組：第 ${startNum} 題至第 ${endNum} 題`);
    console.log(`[題組識別] 共同內容長度: ${stemContent.length}`);
    console.log(`[題組識別] 共同內容前 200 字元: ${stemContent.substring(0, 200)}`);
    
    groupMatches.push({ startNum, endNum, stemContent });
  }
  
  // 使用全局匹配策略：直接從整個文字中提取所有題號
  console.log('[extractArabicNumberQuestions] 使用全局匹配策略提取題目...');
  // 支援多種格式：「1. 」、「1 」、「1.X」（無空格）
  // 匹配題號到下一個題號之前的所有內容（包括選項）
  // 修正：使用 /(\d+)\.([\s\S]+?)(?=\n\d+\.|$)/g 以正確匹配選項
  const questionMatches = Array.from(fullText.matchAll(/(\d+)\.([\s\S]+?)(?=\n\d+\.|$)/g));
  console.log(`[extractArabicNumberQuestions] 匹配到的題目數量: ${questionMatches.length}`);
  
  // 調試：顯示每一個匹配結果
  questionMatches.forEach((match, index) => {
    console.log(`[extractArabicNumberQuestions] 匹配 ${index + 1}:`);
    console.log(`  - 題號: ${match[1]}`);
    console.log(`  - 內容長度: ${match[2].length}`);
    console.log(`  - 內容前 200 字元: ${match[2].substring(0, 200)}`);
  });
  
  // 過濾誤匹配的題號（例如標題中的年份「114」）
  // 只保留 1-200 的題號（大多數考試不會超過 200 題）
  const filteredMatches = questionMatches.filter(match => {
    const num = parseInt(match[1]);
    return num >= 1 && num <= 200;
  });
  console.log(`[extractArabicNumberQuestions] 過濾後的題目數量: ${filteredMatches.length}`);
  
  let matchCount = 0;
  
  for (const match of filteredMatches) {
    processQuestion(match);
  }
  
  // 提取題目處理函數
  function processQuestion(match: RegExpMatchArray) {
    matchCount++;
    const questionNumber = match[1];
    const questionBlock = match[2].trim();
    
    console.log(`[extractArabicNumberQuestions] 匹配到第 ${matchCount} 個題號: ${questionNumber}`);
    console.log(`[extractArabicNumberQuestions] 題目區塊長度: ${questionBlock.length}`);
    console.log(`[extractArabicNumberQuestions] 題目區塊前 200 字元: ${questionBlock.substring(0, 200)}`);

    // 提取題目內容（從開始到第一個選項之前）
    // 支援兩種格式：(A) 或 A.
    // 修改：支援選項前的縮排（\s*）
    const contentMatch = questionBlock.match(/^([\s\S]+?)(?=\n\s*(?:\([A-E]\)|[A-E]\.\s))/s);
    const content = contentMatch ? contentMatch[1].trim() : questionBlock;

    // 提取選項（如果有）
    // 支援兩種格式：(A) 或 A.
    // 修改：支援選項之間有空行的情況
    const optionAMatch = questionBlock.match(/(?:\n\s*)?(?:\(A\)|A\.)\s*([^\n]+)/s);
    const optionBMatch = questionBlock.match(/(?:\n\s*)?(?:\(B\)|B\.)\s*([^\n]+)/s);
    const optionCMatch = questionBlock.match(/(?:\n\s*)?(?:\(C\)|C\.)\s*([^\n]+)/s);
    const optionDMatch = questionBlock.match(/(?:\n\s*)?(?:\(D\)|D\.)\s*([^\n]+)/s);
    const optionEMatch = questionBlock.match(/(?:\n\s*)?(?:\(E\)|E\.)\s*([^\n]+)/s);

    const optionA = optionAMatch ? optionAMatch[1].trim().replace(/^\s*/, '') : undefined;
    const optionB = optionBMatch ? optionBMatch[1].trim().replace(/^\s*/, '') : undefined;
    const optionC = optionCMatch ? optionCMatch[1].trim().replace(/^\s*/, '') : undefined;
    const optionD = optionDMatch ? optionDMatch[1].trim().replace(/^\s*/, '') : undefined;
    const optionE = optionEMatch ? optionEMatch[1].trim().replace(/^\s*/, '') : undefined;

    // 判斷題目類型：如果有選項則為選擇題，否則為申論題
    const type = (optionA || optionB || optionC || optionD || optionE) ? 'multiple_choice' : 'essay';
    
    // 檢查是否屬於題組
    const questionNum = parseInt(questionNumber);
    const belongsToGroup = groupMatches.find(
      group => questionNum >= group.startNum && questionNum <= group.endNum
    );
    
    let isGroupQuestion = false;
    let groupStemContent: string | undefined = undefined;
    let subQuestionNumber: number | undefined = undefined;
    
    if (belongsToGroup) {
      isGroupQuestion = true;
      groupStemContent = belongsToGroup.stemContent;
      subQuestionNumber = questionNum - belongsToGroup.startNum + 1;
      console.log(`[extractArabicNumberQuestions] 題號 ${questionNumber} 屬於題組，小題編號: ${subQuestionNumber}`);
    }

    console.log(`[extractArabicNumberQuestions] 題號 ${questionNumber}:`);
    console.log(`  - 內容: ${content.substring(0, 100)}...`);
    console.log(`  - 內容長度: ${content.length}`);
    console.log(`  - 題目類型: ${type}`);
    console.log(`  - 是否為題組: ${isGroupQuestion}`);
    console.log(`  - 選項 A: ${optionA ? optionA.substring(0, 50) + '...' : '無'}`);
    console.log(`  - 選項 B: ${optionB ? optionB.substring(0, 50) + '...' : '無'}`);
    console.log(`  - 選項 C: ${optionC ? optionC.substring(0, 50) + '...' : '無'}`);
    console.log(`  - 選項 D: ${optionD ? optionD.substring(0, 50) + '...' : '無'}`);
    console.log(`  - 選項 E: ${optionE ? optionE.substring(0, 50) + '...' : '無'}`);

    questions.push({
      questionNumber,
      content,
      type,
      optionA,
      optionB,
      optionC,
      optionD,
      optionE,
      subject,
      isGroupQuestion,
      groupStemContent,
      subQuestionNumber,
    });
  }

  console.log(`[extractArabicNumberQuestions] 共提取 ${questions.length} 題`);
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
 * @param jsonContent JSON 檔案內容（字串或物件）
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

/**
 * 從 JSON 文字內容中提取考卷標題
 * @param jsonContent JSON 檔案內容（字串或物件）
 * @returns 考卷標題，如果找不到則返回空字串
 */
export function extractTitleFromJson(jsonContent: string | JsonDocument): string {
  try {
    const jsonDoc: JsonDocument = typeof jsonContent === 'string' 
      ? JSON.parse(jsonContent) 
      : jsonContent;
    
    // 合併前兩頁的文字（標題通常在前兩頁）
    const firstTwoPages = jsonDoc.pages
      .filter(page => page.success && page.text)
      .slice(0, 2)
      .map(page => page.text)
      .join('\n');
    
    if (!firstTwoPages.trim()) {
      return '';
    }
    
    // 嘗試匹配常見的標題格式（優先順序從高到低）：
    // 1. # 《地方政府與政治》 → 「地方政府與政治」（最優先）
    // 2. 「114高點・高上公職 高普考國分詳解 - 國文(作文與測驗)」
    // 3. 「115年公務人員初等考試 - 統計學大意」
    // 4. 從考點命中表格中提取：《地方政府與政治(...)解題完全制霸》，高點文化出版
    // 5. 檔案名稱（最後備選）
    
    // 優先匹配 # 《...》 格式（科目名稱）
    const subjectMatch = firstTwoPages.match(/[#\s]*《([^》]+)》/);
    if (subjectMatch && subjectMatch[1].trim()) {
      let title = subjectMatch[1].trim();
      // 移除括號內容（例如：「地方政府與政治(含地方自治概要)」 → 「地方政府與政治」）
      title = title.replace(/\([^)]*\)/g, '').trim();
      // 移除「解題完全制霸」等後綴
      title = title.replace(/解題完全制霸$/g, '').trim();
      return title;
    }
    
    // 匹配「【標題】」格式
    const titleMatch1 = firstTwoPages.match(/【([^】]+)】/);
    if (titleMatch1 && titleMatch1[1].trim()) {
      return titleMatch1[1].trim();
    }
    
    // 匹配「114高點・高上公職...」格式（在 <table> 之前）
    const titleMatch2 = firstTwoPages.match(/「([0-9]{3,4}[^」]+)」(?=[\s\S]*?<table>)/);
    if (titleMatch2 && titleMatch2[1].trim()) {
      return titleMatch2[1].trim();
    }
    
    // 匹配「115年...」格式
    const titleMatch3 = firstTwoPages.match(/「([0-9]{3,4}年[^」]+)」/);
    if (titleMatch3 && titleMatch3[1].trim()) {
      return titleMatch3[1].trim();
    }
    
    // 從考點命中表格中提取：《...》，高點文化出版 或 《...》解題完全制霸
    const tableMatch = firstTwoPages.match(/《([^》]+)》[^，。]*(?:，高點|解題完全制霸)/);
    if (tableMatch && tableMatch[1].trim()) {
      let title = tableMatch[1].trim();
      // 移除括號內容
      title = title.replace(/\([^)]*\)/g, '').trim();
      // 移除「解題完全制霸」等後綴
      title = title.replace(/解題完全制霸$/g, '').trim();
      return title;
    }
    
    // 最後備選：使用檔案名稱（移除副檔名）
    if (jsonDoc.file_name) {
      return jsonDoc.file_name.replace(/\.json$/i, '');
    }
    
    // 如果都找不到，返回空字串
    return '';
  } catch {
    return '';
  }
}
