/**
 * 純文字提取工具
 * 用於從高點考古題 PDF 的 extractedContent 中提取「試題評析」、「考點命中」和「參考答案」
 */

interface ExtractedFields {
  questionAnalysis: string;
  keyPoints: string; // 考點命中（questionBank 表的欄位名稱）
  explanation: string; // 答案解析（questionBank 表的欄位名稱）
}

/**
 * 從題目文字中提取「試題評析」、「考點命中」和「參考答案」
 * 
 * 高點考古題的典型格式：
 * 
 * 一、題目內容...
 * 
 * 試題評析 這是試題評析的內容...
 * 1.《書名》頁碼...
 * 考點命中 2.《書名》頁碼...
 * 3.《書名》頁碼...
 * 答：
 * 這是答案解析的內容...
 */
export function extractHighPointFields(text: string, questionNumber: string): ExtractedFields {
  console.log(`[extractHighPointFields] 處理題號: "${questionNumber}"`);
  
  const result: ExtractedFields = {
    questionAnalysis: "",
    keyPoints: "",
    explanation: "",
  };

  // 找到當前題目的起始位置
  const questionPattern = new RegExp(`[${questionNumber}]、|^${questionNumber}\\.|^${questionNumber}、`, 'm');
  console.log(`[extractHighPointFields] 正則表達式: ${questionPattern}`);
  
  const questionMatch = text.match(questionPattern);
  
  if (!questionMatch || questionMatch.index === undefined) {
    console.log(`[extractHighPointFields] 未找到題號 "${questionNumber}" 的匹配`);
    return result;
  }
  
  console.log(`[extractHighPointFields] 找到題號匹配: "${questionMatch[0]}" at index ${questionMatch.index}`);

  // 從題目位置開始提取
  const startIndex = questionMatch.index;
  
  // 找到下一題的位置（作為結束邊界）
  // 只匹配行首的中文數字+頓號，避免誤匹配列表項目（如：1.、2.）
  const nextQuestionPattern = /\n[一二三四五六七八九十]、/g;
  nextQuestionPattern.lastIndex = startIndex + 10; // 跳過當前題號
  const nextQuestionMatch = nextQuestionPattern.exec(text);
  const endIndex = nextQuestionMatch ? nextQuestionMatch.index : text.length;
  
  // 提取當前題目的完整文字
  const questionText = text.substring(startIndex, endIndex);
  console.log(`[extractHighPointFields] 題目文字長度: ${questionText.length} 字元`);
  console.log(`[extractHighPointFields] 題目文字前 200 字元: ${questionText.substring(0, 200)}`);

  // 1. 提取「試題評析」
  // 格式：「**試題評析**」開頭，到「**考點命中**」或「**答：**」之前
  const analysisMatch = questionText.match(/\*\*試題評析\*\*\s*([\s\S]*?)(?=\*\*考點命中\*\*|\d+\.|\*\*答：?\*\*|$)/);
  if (analysisMatch && analysisMatch[1]) {
    result.questionAnalysis = analysisMatch[1].trim();
    console.log(`[extractHighPointFields] 提取到試題評析: ${result.questionAnalysis.substring(0, 100)}...`);
  } else {
    console.log(`[extractHighPointFields] 未找到試題評析`);
  }

  // 2. 提取「考點命中」
  // 格式：「**考點命中**」開頭，到「**答：**」之前的所有數字編號項目
  const keyPointsMatch = questionText.match(/\*\*考點命中\*\*\s*([\s\S]*?)(?=\*\*答：?\*\*|$)/);
  if (keyPointsMatch && keyPointsMatch[1]) {
    result.keyPoints = keyPointsMatch[1].trim();
    console.log(`[extractHighPointFields] 提取到考點命中: ${result.keyPoints.substring(0, 100)}...`);
  } else {
    console.log(`[extractHighPointFields] 未找到考點命中`);
  }

  // 3. 提取「答案解析」
  // 格式：「**答：**」或「**答**」開頭，到下一題或文末
  const explanationMatch = questionText.match(/\*\*答：?\*\*\s*([\s\S]*?)$/);
  if (explanationMatch && explanationMatch[1]) {
    result.explanation = explanationMatch[1].trim();
    console.log(`[extractHighPointFields] 提取到答案解析: ${result.explanation.substring(0, 100)}...`);
  } else {
    console.log(`[extractHighPointFields] 未找到答案解析`);
  }

  return result;
}

/**
 * 批次提取多個題目的欄位
 */
export function batchExtractHighPointFields(
  text: string,
  questions: Array<{ number: string }>
): Array<ExtractedFields> {
  return questions.map(q => extractHighPointFields(text, q.number));
}
