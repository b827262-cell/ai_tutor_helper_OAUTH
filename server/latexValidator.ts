/**
 * LaTeX 語法檢測工具
 * 檢測題目中可能的 LaTeX 語法錯誤
 */

export interface LatexValidationIssue {
  type: 'unclosed_bracket' | 'unclosed_dollar' | 'unsupported_command' | 'malformed_environment' | 'warning';
  message: string;
  position?: number;
  suggestion?: string;
}

export interface LatexValidationResult {
  isValid: boolean;
  issues: LatexValidationIssue[];
  warnings: LatexValidationIssue[];
}

/**
 * 檢測未閉合的括號
 */
function checkUnclosedBrackets(content: string): LatexValidationIssue[] {
  const issues: LatexValidationIssue[] = [];
  const stack: Array<{ char: string; pos: number }> = [];
  
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    
    if (char === '{') {
      stack.push({ char: '{', pos: i });
    } else if (char === '}') {
      if (stack.length === 0 || stack[stack.length - 1].char !== '{') {
        issues.push({
          type: 'unclosed_bracket',
          message: `未匹配的右花括號 '}' 在位置 ${i}`,
          position: i,
          suggestion: '檢查是否缺少左花括號 {',
        });
      } else {
        stack.pop();
      }
    }
  }
  
  // 檢查未閉合的左括號
  for (const item of stack) {
    issues.push({
      type: 'unclosed_bracket',
      message: `未閉合的左花括號 '{' 在位置 ${item.pos}`,
      position: item.pos,
      suggestion: '添加對應的右花括號 }',
    });
  }
  
  return issues;
}

/**
 * 檢測未閉合的 $ 符號
 */
function checkUnclosedDollars(content: string): LatexValidationIssue[] {
  const issues: LatexValidationIssue[] = [];
  
  // 檢測 $$ ... $$ (塊級公式)
  const blockMatches = content.match(/\$\$/g);
  if (blockMatches && blockMatches.length % 2 !== 0) {
    issues.push({
      type: 'unclosed_dollar',
      message: '未閉合的塊級公式標記 $$',
      suggestion: '確保每個 $$ 都有對應的閉合 $$',
    });
  }
  
  // 檢測 $ ... $ (行內公式)
  // 移除 $$ 後再檢測 $
  const contentWithoutBlock = content.replace(/\$\$[\s\S]*?\$\$/g, '');
  const inlineMatches = contentWithoutBlock.match(/\$/g);
  if (inlineMatches && inlineMatches.length % 2 !== 0) {
    issues.push({
      type: 'unclosed_dollar',
      message: '未閉合的行內公式標記 $',
      suggestion: '確保每個 $ 都有對應的閉合 $',
    });
  }
  
  return issues;
}

/**
 * 檢測不支援的 LaTeX 命令
 */
function checkUnsupportedCommands(content: string): LatexValidationIssue[] {
  const issues: LatexValidationIssue[] = [];
  
  // 常見的不支援命令（KaTeX 不支援的）
  const unsupportedCommands = [
    'includegraphics',
    'usepackage',
    'documentclass',
    'newcommand',
    'renewcommand',
    'def',
    'eqref',
    'cite',
    'ref',
    'label',
  ];
  
  for (const cmd of unsupportedCommands) {
    const regex = new RegExp(`\\\\${cmd}`, 'g');
    const matches = content.match(regex);
    if (matches) {
      issues.push({
        type: 'unsupported_command',
        message: `使用了不支援的命令 \\${cmd}`,
        suggestion: `移除或替換為支援的 LaTeX 命令`,
      });
    }
  }
  
  return issues;
}

/**
 * 檢測格式錯誤的 LaTeX 環境
 */
function checkMalformedEnvironments(content: string): LatexValidationIssue[] {
  const issues: LatexValidationIssue[] = [];
  
  // 匹配 \begin{...} 和 \end{...}
  const beginRegex = /\\begin\{([^}]+)\}/g;
  const endRegex = /\\end\{([^}]+)\}/g;
  
  const begins: Array<{ name: string; pos: number }> = [];
  const ends: Array<{ name: string; pos: number }> = [];
  
  let match;
  while ((match = beginRegex.exec(content)) !== null) {
    begins.push({ name: match[1], pos: match.index });
  }
  
  while ((match = endRegex.exec(content)) !== null) {
    ends.push({ name: match[1], pos: match.index });
  }
  
  // 檢查每個 \begin 是否有對應的 \end
  for (const begin of begins) {
    const matchingEnd = ends.find(end => end.name === begin.name && end.pos > begin.pos);
    if (!matchingEnd) {
      issues.push({
        type: 'malformed_environment',
        message: `未閉合的環境 \\begin{${begin.name}} 在位置 ${begin.pos}`,
        position: begin.pos,
        suggestion: `添加對應的 \\end{${begin.name}}`,
      });
    }
  }
  
  return issues;
}

/**
 * 檢測警告（不影響渲染但可能需要注意的問題）
 */
function checkWarnings(content: string): LatexValidationIssue[] {
  const warnings: LatexValidationIssue[] = [];
  
  // 檢測圓括號 LaTeX 語法（應該使用花括號）
  const parenRegex = /\\(hat|bar|tilde|vec|dot|ddot|frac|sqrt)\([^)]+\)/g;
  const matches = content.match(parenRegex);
  if (matches) {
    warnings.push({
      type: 'warning',
      message: `檢測到使用圓括號的 LaTeX 語法（如 \\hat(Y)），建議使用花括號（如 \\hat{Y}）`,
      suggestion: '將圓括號 () 改為花括號 {}',
    });
  }
  
  // 檢測未被 $ 包裹的 LaTeX 命令
  const unWrappedRegex = /(?<!\$)\\(alpha|beta|gamma|delta|epsilon|theta|lambda|mu|sigma|omega|pi|tau|phi|psi|chi|rho|nu|xi|zeta|eta|kappa)(?!\$)/g;
  const unWrappedMatches = content.match(unWrappedRegex);
  if (unWrappedMatches) {
    warnings.push({
      type: 'warning',
      message: `檢測到未被 $ 包裹的 LaTeX 命令（如 \\alpha），系統會自動包裹但建議手動添加`,
      suggestion: '將 LaTeX 命令包裹在 $ ... $ 或 $$ ... $$ 中',
    });
  }
  
  return warnings;
}

/**
 * 驗證 LaTeX 語法
 */
export function validateLatex(content: string): LatexValidationResult {
  if (!content || !content.includes('\\')) {
    return {
      isValid: true,
      issues: [],
      warnings: [],
    };
  }
  
  const issues: LatexValidationIssue[] = [];
  const warnings: LatexValidationIssue[] = [];
  
  // 執行各項檢測
  issues.push(...checkUnclosedBrackets(content));
  issues.push(...checkUnclosedDollars(content));
  issues.push(...checkUnsupportedCommands(content));
  issues.push(...checkMalformedEnvironments(content));
  warnings.push(...checkWarnings(content));
  
  return {
    isValid: issues.length === 0,
    issues,
    warnings,
  };
}

/**
 * 批量驗證題目的 LaTeX 語法
 */
export interface QuestionLatexValidation {
  questionId: number;
  questionNumber: string;
  fieldIssues: {
    question?: LatexValidationResult;
    explanation?: LatexValidationResult;
    options?: Record<string, LatexValidationResult>;
  };
  hasErrors: boolean;
  hasWarnings: boolean;
}

export function validateQuestionLatex(question: {
  id: number;
  questionNumberInPdf: string | null;
  question: string;
  explanation: string | null;
  options: any;
}): QuestionLatexValidation {
  const fieldIssues: QuestionLatexValidation['fieldIssues'] = {};
  let hasErrors = false;
  let hasWarnings = false;
  
  // 檢測題目
  const questionResult = validateLatex(question.question);
  if (questionResult.issues.length > 0 || questionResult.warnings.length > 0) {
    fieldIssues.question = questionResult;
    if (questionResult.issues.length > 0) hasErrors = true;
    if (questionResult.warnings.length > 0) hasWarnings = true;
  }
  
  // 檢測解析
  if (question.explanation) {
    const explanationResult = validateLatex(question.explanation);
    if (explanationResult.issues.length > 0 || explanationResult.warnings.length > 0) {
      fieldIssues.explanation = explanationResult;
      if (explanationResult.issues.length > 0) hasErrors = true;
      if (explanationResult.warnings.length > 0) hasWarnings = true;
    }
  }
  
  // 檢測選項
  if (question.options && typeof question.options === 'object') {
    const optionIssues: Record<string, LatexValidationResult> = {};
    for (const [key, value] of Object.entries(question.options)) {
      if (typeof value === 'string') {
        const optionResult = validateLatex(value);
        if (optionResult.issues.length > 0 || optionResult.warnings.length > 0) {
          optionIssues[key] = optionResult;
          if (optionResult.issues.length > 0) hasErrors = true;
          if (optionResult.warnings.length > 0) hasWarnings = true;
        }
      }
    }
    if (Object.keys(optionIssues).length > 0) {
      fieldIssues.options = optionIssues;
    }
  }
  
  return {
    questionId: question.id,
    questionNumber: question.questionNumberInPdf || `題目 ${question.id}`,
    fieldIssues,
    hasErrors,
    hasWarnings,
  };
}
