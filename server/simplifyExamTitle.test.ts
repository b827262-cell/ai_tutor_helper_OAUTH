import { describe, it, expect } from "vitest";

// 從 routers.ts 複製 simplifyExamTitle 函數用於測試
function simplifyExamTitle(fullTitle: string): string {
  // 提取年度（例如：114、113）
  const yearMatch = fullTitle.match(/(\d{3})\s*學年度/);
  const year = yearMatch ? yearMatch[1] : "";
  
  // 提取學校名稱（去掉「大學」、「學院」等後綴）
  let school = "";
  const schoolPatterns = [
    /(中國醫藥大學)/,
    /(台灣大學)/,
    /(清華大學)/,
    /(交通大學)/,
    /(成功大學)/,
    /([\u4e00-\u9fa5]+)大學/,
    /([\u4e00-\u9fa5]+)學院/,
  ];
  
  for (const pattern of schoolPatterns) {
    const match = fullTitle.match(pattern);
    if (match) {
      school = match[1].replace(/大學|學院/, "");
      break;
    }
  }
  
  // 提取系所或考試類型（例如：後中醫、轉學考、研究所）
  let examType = "";
  const examTypePatterns = [
    /(後中醫)/,
    /(學士後中醫)/,
    /(轉學考)/,
    /(研究所)/,
    /(碩士班)/,
    /([\u4e00-\u9fa5]+系)/,
    /([\u4e00-\u9fa5]+所)/,
  ];
  
  for (const pattern of examTypePatterns) {
    const match = fullTitle.match(pattern);
    if (match) {
      examType = match[1];
      break;
    }
  }
  
  // 提取科目（例如：國文、英文、數學）
  let subject = "";
  const subjectPatterns = [
    /[–-]\s*([\u4e00-\u9fa5]+)試題/,
    /[–-]\s*([\u4e00-\u9fa5]+)$/,
    /科目[:：]\s*([\u4e00-\u9fa5]+)/,
  ];
  
  for (const pattern of subjectPatterns) {
    const match = fullTitle.match(pattern);
    if (match) {
      subject = match[1];
      break;
    }
  }
  
  // 組合簡化標題
  const parts = [];
  if (year) parts.push(`${year} 年`);
  if (school) parts.push(school);
  if (examType) parts.push(examType);
  if (subject) parts.push(`- ${subject}`);
  
  // 如果無法提取資訊，返回原標題
  if (parts.length === 0) {
    return fullTitle;
  }
  
  return parts.join(" ");
}

describe("simplifyExamTitle", () => {
  it("應該正確簡化中國醫藥大學後中醫考試標題", () => {
    const fullTitle = "中國醫藥大學114學年度學士後中醫學系入學招生考試 - 國文試題";
    const simplified = simplifyExamTitle(fullTitle);
    expect(simplified).toBe("114 年 中國醫藥 後中醫 - 國文");
  });

  it("應該正確簡化台灣大學研究所考試標題", () => {
    const fullTitle = "台灣大學113學年度研究所入學考試 - 英文試題";
    const simplified = simplifyExamTitle(fullTitle);
    expect(simplified).toBe("113 年 台灣 研究所 - 英文");
  });

  it("應該正確簡化轉學考試標題", () => {
    const fullTitle = "清華大學112學年度轉學考 - 數學試題";
    const simplified = simplifyExamTitle(fullTitle);
    expect(simplified).toBe("112 年 清華 轉學考 - 數學");
  });

  it("應該正確簡化系所考試標題", () => {
    const fullTitle = "成功大學111學年度資訊工程系碩士班入學考試 - 計算機概論";
    const simplified = simplifyExamTitle(fullTitle);
    // 注意：當同時匹配到「資訊工程系」和「碩士班」時，優先使用先匹配到的「碩士班」
    expect(simplified).toBe("111 年 成功 碩士班 - 計算機概論");
  });

  it("應該處理沒有年度的標題", () => {
    const fullTitle = "中國醫藥大學學士後中醫學系入學招生考試 - 國文試題";
    const simplified = simplifyExamTitle(fullTitle);
    expect(simplified).toBe("中國醫藥 後中醫 - 國文");
  });

  it("應該處理沒有科目的標題", () => {
    const fullTitle = "台灣大學113學年度研究所入學考試";
    const simplified = simplifyExamTitle(fullTitle);
    expect(simplified).toBe("113 年 台灣 研究所");
  });

  it("應該返回原標題如果無法提取任何資訊", () => {
    const fullTitle = "未知考試";
    const simplified = simplifyExamTitle(fullTitle);
    expect(simplified).toBe("未知考試");
  });

  it("應該正確處理不同的破折號格式", () => {
    const fullTitle = "中國醫藥大學114學年度學士後中醫學系入學招生考試–國文試題";
    const simplified = simplifyExamTitle(fullTitle);
    expect(simplified).toBe("114 年 中國醫藥 後中醫 - 國文");
  });
});
