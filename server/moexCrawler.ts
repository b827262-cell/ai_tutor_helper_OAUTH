import https from 'https';
import { parse } from 'node-html-parser';

/**
 * 考選部考試資料結構
 */
export interface MoexExamData {
  year: number;
  exams: Array<{
    exam_code: string;
    exam_name: string;
    categories: Array<{
      category_code: string;
      category_name: string;
      subjects: Array<{
        subject_code: string;
        subject_name: string;
      }>;
    }>;
  }>;
}

/**
 * 從考選部網站抓取指定年度的考試資料
 * @param year 西元年（例如：2025）
 * @returns 考試資料結構
 */
export async function fetchMoexExamData(year: number): Promise<MoexExamData> {
  // 將西元年轉換為民國年
  const rocYear = year - 1911;
  
  console.log(`[moexCrawler] 開始抓取 ${year} 年（民國 ${rocYear} 年）的考試資料`);
  
  try {
    // 第一步：獲取該年度的考試列表
    const examsHtml = await fetchMoexPage(rocYear);
    const exams = parseExamList(examsHtml, year);
    
    console.log(`[moexCrawler] 成功解析 ${exams.length} 個考試`);
    
    // 第二步：為每個考試獲取類科和科目資料
    for (const exam of exams) {
      const categoriesHtml = await fetchMoexCategories(rocYear, exam.exam_code);
      exam.categories = parseCategories(categoriesHtml);
      console.log(`[moexCrawler] 考試 ${exam.exam_name} 有 ${exam.categories.length} 個類科`);
    }
    
    return {
      year,
      exams,
    };
  } catch (error) {
    console.error(`[moexCrawler] 抓取失敗:`, error);
    throw new Error(`無法抓取 ${year} 年的考試資料: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * 抓取考選部頁面（繞過 SSL 憑證驗證）
 */
function fetchMoexPage(rocYear: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'www.moex.gov.tw',
      path: `/exam/wFrmExamQandASearch.aspx`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      rejectUnauthorized: false, // 繞過 SSL 憑證驗證
    };
    
    const postData = `__EVENTTARGET=&__EVENTARGUMENT=&ddlYear=${rocYear}&btnQuery=%E6%9F%A5%E8%A9%A2`;
    
    const req = https.request(options, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        resolve(data);
      });
    });
    
    req.on('error', (error) => {
      reject(error);
    });
    
    req.write(postData);
    req.end();
  });
}

/**
 * 抓取指定考試的類科資料
 */
function fetchMoexCategories(rocYear: number, examCode: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'www.moex.gov.tw',
      path: `/exam/wFrmExamQandASearch.aspx?examCode=${examCode}&year=${rocYear}`,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      rejectUnauthorized: false,
    };
    
    const req = https.request(options, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        resolve(data);
      });
    });
    
    req.on('error', (error) => {
      reject(error);
    });
    
    req.end();
  });
}

/**
 * 解析考試列表 HTML
 */
function parseExamList(html: string, year: number): Array<{ exam_code: string; exam_name: string; categories: any[] }> {
  const root = parse(html);
  const exams: Array<{ exam_code: string; exam_name: string; categories: any[] }> = [];
  
  // 查找考試列表的表格
  const rows = root.querySelectorAll('table tr');
  
  for (const row of rows) {
    const cells = row.querySelectorAll('td');
    if (cells.length >= 2) {
      const examNameCell = cells[0];
      const examName = examNameCell.text.trim();
      
      // 提取考試代碼（從連結中）
      const link = examNameCell.querySelector('a');
      if (link) {
        const href = link.getAttribute('href');
        const examCodeMatch = href?.match(/examCode=([^&]+)/);
        if (examCodeMatch) {
          const examCode = examCodeMatch[1];
          exams.push({
            exam_code: examCode,
            exam_name: examName,
            categories: [],
          });
        }
      }
    }
  }
  
  return exams;
}

/**
 * 解析類科和科目 HTML
 */
function parseCategories(html: string): Array<{ category_code: string; category_name: string; subjects: Array<{ subject_code: string; subject_name: string }> }> {
  const root = parse(html);
  const categories: Array<{ category_code: string; category_name: string; subjects: Array<{ subject_code: string; subject_name: string }> }> = [];
  
  // 查找類科列表
  const categoryRows = root.querySelectorAll('.category-row');
  
  for (const row of categoryRows) {
    const categoryName = row.querySelector('.category-name')?.text.trim() || '';
    const categoryCode = row.getAttribute('data-category-code') || '';
    
    const subjects: Array<{ subject_code: string; subject_name: string }> = [];
    const subjectRows = row.querySelectorAll('.subject-row');
    
    for (const subjectRow of subjectRows) {
      const subjectName = subjectRow.querySelector('.subject-name')?.text.trim() || '';
      const subjectCode = subjectRow.getAttribute('data-subject-code') || '';
      
      subjects.push({
        subject_code: subjectCode,
        subject_name: subjectName,
      });
    }
    
    categories.push({
      category_code: categoryCode,
      category_name: categoryName,
      subjects,
    });
  }
  
  return categories;
}
