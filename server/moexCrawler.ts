import puppeteer from 'puppeteer';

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
 * 使用 Puppeteer 進行瀏覽器自動化
 */
export async function fetchMoexExamData(year: number): Promise<MoexExamData> {
  // 將西元年轉換為民國年
  const rocYear = year - 1911;
  
  console.log(`[moexCrawler] 開始抓取 ${year} 年（民國 ${rocYear} 年）的考試資料`);
  
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
    ],
  });

  try {
    const page = await browser.newPage();
    
    // 設置 User-Agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // 訪問考選部網站
    console.log('[moexCrawler] 正在訪問考選部網站...');
    await page.goto('https://wwwq.moex.gov.tw/exam/wFrmExamQandASearch.aspx', {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });

    // 選擇年度
    console.log(`[moexCrawler] 正在選擇年度: ${rocYear}...`);
    const yearSelectId = 'ctl00_holderContent_ddlExamYearEnd_ddlExamYearEnd';
    await page.waitForSelector(`#${yearSelectId}`);
    await page.select(`#${yearSelectId}`, rocYear.toString());
    
    // 等待一下讓頁面更新
    await new Promise(resolve => setTimeout(resolve, 1000));

    // 點擊查詢按鈕
    console.log('[moexCrawler] 正在點擊查詢按鈕...');
    const queryButtonId = 'ctl00_holderContent_btnQuery';
    await page.waitForSelector(`#${queryButtonId}`);
    await page.click(`#${queryButtonId}`);
    
    // 等待結果載入
    await new Promise(resolve => setTimeout(resolve, 5000));

    // 解析考試列表
    console.log('[moexCrawler] 正在解析考試列表...');
    const exams = await page.evaluate(() => {
      const examMap = new Map<string, any>();
      
      // 查找所有 PDF 連結
      const links = document.querySelectorAll('a[href*="wHandExamQandA_File.ashx"]');
      
      links.forEach((link) => {
        const href = link.getAttribute('href');
        if (!href) return;
        
        // 從連結中提取考試代碼、類科代碼、科目代碼
        // 範例: wHandExamQandA_File.ashx?t=Q&code=112220&c=101&s=0101&q=1
        const codeMatch = href.match(/code=(\d+)/);
        const categoryMatch = href.match(/c=(\d+)/);
        const subjectMatch = href.match(/s=(\d+)/);
        
        if (!codeMatch) return;
        
        const examCode = codeMatch[1];
        const categoryCode = categoryMatch ? categoryMatch[1] : '';
        const subjectCode = subjectMatch ? subjectMatch[1] : '';
        
        // 獲取考試名稱（通常在表格的第一列）
        const row = link.closest('tr');
        if (!row) return;
        
        const cells = row.querySelectorAll('td');
        if (cells.length === 0) return;
        
        // 第一個 cell 通常包含考試名稱
        const examNameText = cells[0]?.textContent?.trim() || '';
        const categoryNameText = cells.length > 1 ? cells[1]?.textContent?.trim() || '' : '';
        const subjectNameText = link.textContent?.trim() || '';
        
        // 如果沒有考試資料，創建新的
        if (!examMap.has(examCode)) {
          examMap.set(examCode, {
            exam_code: examCode,
            exam_name: examNameText || `考試 ${examCode}`,
            categories: [],
          });
        }
        
        const exam = examMap.get(examCode);
        
        // 查找或創建類科
        let category = exam.categories.find((c: any) => c.category_code === categoryCode);
        if (!category) {
          category = {
            category_code: categoryCode,
            category_name: categoryNameText || `類科 ${categoryCode}`,
            subjects: [],
          };
          exam.categories.push(category);
        }
        
        // 添加科目
        if (subjectCode && !category.subjects.find((s: any) => s.subject_code === subjectCode)) {
          category.subjects.push({
            subject_code: subjectCode,
            subject_name: subjectNameText || `科目 ${subjectCode}`,
          });
        }
      });
      
      return Array.from(examMap.values());
    });

    console.log(`[moexCrawler] 成功爬取 ${exams.length} 個考試`);

    return {
      year,
      exams,
    };

  } catch (error) {
    console.error('[moexCrawler] 爬取考試資料失敗:', error);
    throw new Error(`無法抓取 ${year} 年的考試資料: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await browser.close();
  }
}
