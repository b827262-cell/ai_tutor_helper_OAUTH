/**
 * 高點考古題 HTML 解析器
 * 用於解析用戶貼上的網頁原始碼，提取 PDF 連結
 */

export interface ParsedExam {
  title: string;
  pdfUrl: string;
  examCategory?: string;
  subjectName?: string;
  year?: number;
  schoolName?: string;
  departmentName?: string;
}

/**
 * 解析高點公職考古題 HTML
 */
export function parseGaodianPublicHtml(html: string): ParsedExam[] {
  const exams: ParsedExam[] = [];
  
  try {
    // 提取所有 PDF 連結
    // 匹配 href="...pdf" 或 href='...pdf'
    const pdfLinkRegex = /href=["']([^"']*\.pdf[^"']*)["']/gi;
    const pdfLinks: string[] = [];
    let match;
    
    while ((match = pdfLinkRegex.exec(html)) !== null) {
      let url = match[1];
      
      // 處理相對路徑
      if (!url.startsWith('http')) {
        if (url.startsWith('//')) {
          url = 'https:' + url;
        } else if (url.startsWith('/')) {
          url = 'https://goldensun.get.com.tw' + url;
        } else {
          url = 'https://goldensun.get.com.tw/exam/' + url;
        }
      }
      
      // 解碼 URL（處理 %20 等編碼）
      try {
        url = decodeURIComponent(url);
      } catch (e) {
        // 如果解碼失敗，保持原樣
      }
      
      pdfLinks.push(url);
    }
    
    // 去重
    const uniqueLinks = Array.from(new Set(pdfLinks));
    
    // 嘗試從 HTML 中提取更多資訊（表格結構）
    // 匹配表格行：<tr>...</tr>
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    const rows: string[] = [];
    
    while ((match = rowRegex.exec(html)) !== null) {
      rows.push(match[1]);
    }
    
    // 為每個 PDF 連結創建考題記錄
    for (const url of uniqueLinks) {
      // 嘗試從 URL 中提取資訊
      // 例如：https://dklf1axgzp6at.cloudfront.net/Paper/KP/114/128595.pdf
      const urlParts = url.split('/');
      const filename = urlParts[urlParts.length - 1];
      
      // 嘗試從檔名中提取年度
      const yearMatch = filename.match(/(\d{3})/); // 民國年（3位數）
      const year = yearMatch ? parseInt(yearMatch[1]) : undefined;
      
      // 嘗試從對應的表格行中提取資訊
      let examCategory = '';
      let subjectName = '';
      
      for (const row of rows) {
        if (row.includes(url) || row.includes(filename)) {
          // 提取表格單元格
          const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
          const cells: string[] = [];
          let cellMatch;
          
          while ((cellMatch = cellRegex.exec(row)) !== null) {
            // 移除 HTML 標籤
            const cellText = cellMatch[1].replace(/<[^>]*>/g, '').trim();
            if (cellText) {
              cells.push(cellText);
            }
          }
          
          // 表格結構：編號 | 考試類組 | 考試科目 | 年度 | 下載
          if (cells.length >= 4) {
            examCategory = cells[1] || '';
            subjectName = cells[2] || '';
            if (!year && cells[3]) {
              const yearFromTable = parseInt(cells[3]);
              if (!isNaN(yearFromTable)) {
                exams.push({
                  title: `${examCategory} - ${subjectName} (${yearFromTable}年)`,
                  pdfUrl: url,
                  examCategory,
                  subjectName,
                  year: yearFromTable,
                });
                break;
              }
            }
          }
        }
      }
      
      // 如果沒有從表格中提取到資訊，使用預設值
      if (!exams.find(e => e.pdfUrl === url)) {
        exams.push({
          title: filename.replace('.pdf', ''),
          pdfUrl: url,
          examCategory,
          subjectName,
          year,
        });
      }
    }
    
    return exams;
  } catch (error) {
    console.error('解析高點公職考古題 HTML 失敗:', error);
    return [];
  }
}

/**
 * 解析高點研究所考古題 HTML
 */
export function parseGaodianGraduateHtml(html: string): ParsedExam[] {
  const exams: ParsedExam[] = [];
  
  try {
    // 提取所有 PDF 連結
    const pdfLinkRegex = /href=["']([^"']*\.pdf[^"']*)["']/gi;
    const pdfLinks: string[] = [];
    let match;
    
    while ((match = pdfLinkRegex.exec(html)) !== null) {
      let url = match[1];
      
      // 處理相對路徑
      if (!url.startsWith('http')) {
        if (url.startsWith('//')) {
          url = 'https:' + url;
        } else if (url.startsWith('/')) {
          url = 'https://master.get.com.tw' + url;
        } else {
          url = 'https://master.get.com.tw/exam/' + url;
        }
      }
      
      // 解碼 URL
      try {
        url = decodeURIComponent(url);
      } catch (e) {
        // 如果解碼失敗，保持原樣
      }
      
      pdfLinks.push(url);
    }
    
    // 去重
    const uniqueLinks = Array.from(new Set(pdfLinks));
    
    // 嘗試從 HTML 中提取更多資訊
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    const rows: string[] = [];
    
    while ((match = rowRegex.exec(html)) !== null) {
      rows.push(match[1]);
    }
    
    // 為每個 PDF 連結創建考題記錄
    for (const url of uniqueLinks) {
      const urlParts = url.split('/');
      const filename = urlParts[urlParts.length - 1];
      
      // 嘗試從檔名中提取年度
      const yearMatch = filename.match(/(\d{3})/);
      const year = yearMatch ? parseInt(yearMatch[1]) : undefined;
      
      // 嘗試從對應的表格行中提取資訊
      let schoolName = '';
      let departmentName = '';
      let subjectName = '';
      
      for (const row of rows) {
        if (row.includes(url) || row.includes(filename)) {
          // 提取表格單元格
          const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
          const cells: string[] = [];
          let cellMatch;
          
          while ((cellMatch = cellRegex.exec(row)) !== null) {
            const cellText = cellMatch[1].replace(/<[^>]*>/g, '').trim();
            if (cellText) {
              cells.push(cellText);
            }
          }
          
          // 表格結構：編號 | 學校系所 | 考試科目 | 年度 | 下載
          if (cells.length >= 4) {
            const schoolDept = cells[1] || '';
            subjectName = cells[2] || '';
            
            // 分離學校名稱和系所名稱（格式：「學校名稱-系所名稱」）
            const parts = schoolDept.split('-');
            schoolName = parts[0] || schoolDept;
            departmentName = parts[1] || '';
            
            if (!year && cells[3]) {
              const yearFromTable = parseInt(cells[3]);
              if (!isNaN(yearFromTable)) {
                exams.push({
                  title: `${schoolName} ${departmentName} - ${subjectName} (${yearFromTable}年)`,
                  pdfUrl: url,
                  schoolName,
                  departmentName,
                  subjectName,
                  year: yearFromTable,
                });
                break;
              }
            }
          }
        }
      }
      
      // 如果沒有從表格中提取到資訊，使用預設值
      if (!exams.find(e => e.pdfUrl === url)) {
        exams.push({
          title: filename.replace('.pdf', ''),
          pdfUrl: url,
          schoolName,
          departmentName,
          subjectName,
          year,
        });
      }
    }
    
    return exams;
  } catch (error) {
    console.error('解析高點研究所考古題 HTML 失敗:', error);
    return [];
  }
}

/**
 * 生成 IDM 下載用的 TXT 檔案內容
 */
export function generateIdmTxt(exams: ParsedExam[]): string {
  // IDM 格式：每行一個 URL
  return exams.map(exam => exam.pdfUrl).join('\n');
}

/**
 * 生成帶有檔名的 TXT 檔案內容（可選）
 */
export function generateIdmTxtWithFilenames(exams: ParsedExam[]): string {
  // 格式：URL<TAB>檔名
  return exams.map(exam => {
    const filename = `${exam.title}.pdf`.replace(/[/\\?%*:|"<>]/g, '-');
    return `${exam.pdfUrl}\t${filename}`;
  }).join('\n');
}
