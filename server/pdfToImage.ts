/**
 * PDF 轉圖片模組
 * 
 * 智能降級方案：
 * 1. 優先使用 poppler-utils 的 pdftoppm 命令（如果可用）
 * 2. 降級使用 Puppeteer 渲染 PDF 為圖片（純 JavaScript，無需系統依賴）
 * 
 * 這樣可以確保：
 * - 當前環境（沒有 poppler-utils）：使用 Puppeteer
 * - 重新發布後（有 poppler-utils）：自動切換到 pdftoppm（更快、更穩定）
 */

import { exec } from "child_process";
import { promisify } from "util";
import { writeFile, unlink, mkdtemp, readdir, readFile } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { storagePut } from "./storage";

const execAsync = promisify(exec);

/**
 * 檢查 pdftoppm 是否可用
 */
async function isPdftoppmAvailable(): Promise<boolean> {
  try {
    await execAsync("which pdftoppm");
    console.log("[pdfToImage] pdftoppm is available");
    return true;
  } catch (error) {
    console.log("[pdfToImage] pdftoppm is not available, will use Puppeteer fallback");
    return false;
  }
}

/**
 * 使用 pdftoppm 將 PDF 轉換成圖片
 */
async function convertWithPdftoppm(pdfPath: string, pdfId: number, tempDir: string): Promise<string[]> {
  console.log("[pdfToImage] Using pdftoppm method");
  
  // 使用 pdftoppm 將 PDF 轉換為 PNG 圖片
  const outputPrefix = join(tempDir, "page");
  const command = `pdftoppm -png -r 200 "${pdfPath}" "${outputPrefix}"`;
  console.log(`[pdfToImage] Executing command: ${command}`);
  
  const { stdout, stderr } = await execAsync(command);
  if (stdout) console.log(`[pdfToImage] stdout: ${stdout}`);
  if (stderr) console.log(`[pdfToImage] stderr: ${stderr}`);
  
  // 讀取生成的圖片文件
  const files = await readdir(tempDir);
  const imageFiles = files
    .filter(file => file.startsWith("page-") && file.endsWith(".png"))
    .sort();
  
  console.log(`[pdfToImage] Generated ${imageFiles.length} images: ${imageFiles.join(", ")}`);
  
  if (imageFiles.length === 0) {
    throw new Error("PDF conversion failed, no images generated");
  }
  
  // 上傳圖片到 S3
  const imageUrls: string[] = [];
  for (let i = 0; i < imageFiles.length; i++) {
    const imageFile = imageFiles[i];
    const imagePath = join(tempDir, imageFile);
    const imageBuffer = await readFile(imagePath);
    
    const pageNum = i + 1;
    const s3Key = `pdf-images/${pdfId}/page_${pageNum}.png`;
    const { url } = await storagePut(s3Key, imageBuffer, "image/png");
    imageUrls.push(url);
    console.log(`[pdfToImage] Page ${pageNum} uploaded to S3: ${url}`);
    
    await unlink(imagePath);
  }
  
  return imageUrls;
}

/**
 * 使用 Puppeteer 將 PDF 渲染成圖片（降級方案）
 * 
 * 使用 Puppeteer 打開 PDF 文件，然後對每一頁進行截圖
 */
async function convertWithPuppeteer(pdfPath: string, pdfId: number): Promise<string[]> {
  console.log("[pdfToImage] Using Puppeteer fallback method");
  
  const puppeteer = await import("puppeteer");
  const pdfLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  
  // 讀取 PDF 文件獲取頁數
  const pdfBuffer = await readFile(pdfPath);
  const loadingTask = pdfLib.getDocument({ data: new Uint8Array(pdfBuffer) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  console.log(`[pdfToImage] PDF has ${pageCount} pages`);
  
  // 啟動瀏覽器
  const browser = await puppeteer.default.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--disable-gpu'
    ]
  });
  
  try {
    const imageUrls: string[] = [];
    
    // 為每一頁創建截圖
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      console.log(`[pdfToImage] Processing page ${pageNum}/${pageCount}`);
      
      const page = await browser.newPage();
      
      // 設置視口大小（A4 at 200 DPI）
      await page.setViewport({
        width: 1654,
        height: 2339,
        deviceScaleFactor: 1
      });
      
      // 創建 HTML 頁面來渲染 PDF
      const pdfBase64 = pdfBuffer.toString('base64');
      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body { margin: 0; padding: 0; overflow: hidden; }
            canvas { display: block; width: 100%; height: 100%; }
          </style>
          <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
        </head>
        <body>
          <canvas id="pdf-canvas"></canvas>
          <script>
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            
            const pdfData = atob('${pdfBase64}');
            const loadingTask = pdfjsLib.getDocument({ data: pdfData });
            
            loadingTask.promise.then(pdf => {
              pdf.getPage(${pageNum}).then(page => {
                const canvas = document.getElementById('pdf-canvas');
                const context = canvas.getContext('2d');
                const viewport = page.getViewport({ scale: 2.0 });
                
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                
                page.render({ canvasContext: context, viewport: viewport });
              });
            });
          </script>
        </body>
        </html>
      `;
      
      await page.setContent(html, { waitUntil: 'networkidle0' });
      
      // 等待渲染完成
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // 截圖
      const screenshot = await page.screenshot({
        type: 'png',
        fullPage: false
      });
      
      await page.close();
      
      // 上傳到 S3
      const s3Key = `pdf-images/${pdfId}/page_${pageNum}.png`;
      const { url } = await storagePut(s3Key, screenshot, "image/png");
      imageUrls.push(url);
      console.log(`[pdfToImage] Page ${pageNum} uploaded to S3: ${url}`);
    }
    
    return imageUrls;
    
  } finally {
    await browser.close();
  }
}

/**
 * 將 PDF 轉換成圖片並上傳到 S3
 * 
 * @param pdfUrl - PDF 檔案的 URL
 * @param pdfId - PDF 的 ID（用於生成檔案名稱）
 * @returns 圖片 URL 陣列
 */
export async function convertPdfToImages(pdfUrl: string, pdfId: number): Promise<string[]> {
  let tempDir: string | null = null;
  let pdfPath: string | null = null;
  
  try {
    // 創建臨時目錄
    tempDir = await mkdtemp(join(tmpdir(), `pdf-${pdfId}-`));
    console.log(`[pdfToImage] Created temp directory: ${tempDir}`);
    
    // 下載 PDF
    console.log(`[pdfToImage] Downloading PDF: ${pdfUrl}`);
    const response = await fetch(pdfUrl);
    if (!response.ok) {
      throw new Error(`Failed to download PDF: ${response.statusText}`);
    }
    const pdfBuffer = Buffer.from(await response.arrayBuffer());
    console.log(`[pdfToImage] PDF downloaded, size: ${pdfBuffer.byteLength} bytes`);
    
    // 保存 PDF 到臨時文件
    pdfPath = join(tempDir, "input.pdf");
    await writeFile(pdfPath, pdfBuffer);
    console.log(`[pdfToImage] PDF saved to: ${pdfPath}`);
    
    // 檢查 pdftoppm 是否可用
    const usePdftoppm = await isPdftoppmAvailable();
    
    // 根據可用性選擇轉換方法
    let imageUrls: string[];
    if (usePdftoppm) {
      imageUrls = await convertWithPdftoppm(pdfPath, pdfId, tempDir);
    } else {
      imageUrls = await convertWithPuppeteer(pdfPath, pdfId);
    }
    
    console.log(`[pdfToImage] All pages processed, total ${imageUrls.length} images`);
    return imageUrls;
    
  } catch (error) {
    console.error(`[pdfToImage] PDF to image conversion failed:`, error);
    throw error;
  } finally {
    // 清理臨時文件
    if (pdfPath) {
      try {
        await unlink(pdfPath);
        console.log(`[pdfToImage] Temp PDF file deleted: ${pdfPath}`);
      } catch (cleanupError) {
        console.warn(`[pdfToImage] Failed to delete temp PDF file:`, cleanupError);
      }
    }
    
    // 清理臨時目錄
    if (tempDir) {
      try {
        const { rmdir } = await import("fs/promises");
        await rmdir(tempDir, { recursive: true });
        console.log(`[pdfToImage] Temp directory cleaned: ${tempDir}`);
      } catch (cleanupError) {
        console.warn(`[pdfToImage] Failed to clean temp directory:`, cleanupError);
      }
    }
  }
}

/**
 * 渲染 PDF 特定頁面範圍為圖片，上傳到 S3 並回傳 URL 陣列
 * 用於 AI Vision：讓 AI 能「看到」PDF 頁面上的圖表
 * 
 * @param pdfUrl PDF 的 CloudFront URL
 * @param bookId 書本 ID（用於 S3 快取 key）
 * @param startPage 起始頁（1-based）
 * @param endPage 結束頁（1-based，最多渲染 3 頁）
 * @returns 圖片 URL 陣列（已上傳到 S3）
 */
export async function renderPdfPageRange(
  pdfUrl: string,
  bookId: number,
  startPage: number,
  endPage: number
): Promise<string[]> {
  // 最多渲染 3 頁，避免太慢
  const maxPages = 3;
  const actualEndPage = Math.min(endPage, startPage + maxPages - 1);

  // 先檢查 S3 快取：若全部頁面已渲染，直接回傳快取 URL
  const { storageGet } = await import("./storage");
  const cachedUrls: string[] = [];
  let allCached = true;
  for (let p = startPage; p <= actualEndPage; p++) {
    const s3Key = `smart-book-pages/${bookId}/page_${p}.png`;
    try {
      const { url } = await storageGet(s3Key);
      // 用 HEAD 請求檢查是否已存在
      const headResp = await fetch(url, { method: 'HEAD' });
      if (headResp.ok) {
        cachedUrls.push(url);
        console.log(`[renderPdfPageRange] Cache hit: page ${p}`);
      } else {
        allCached = false;
        break;
      }
    } catch {
      allCached = false;
      break;
    }
  }
  if (allCached && cachedUrls.length > 0) {
    console.log(`[renderPdfPageRange] All pages cached, skipping render`);
    return cachedUrls;
  }
  
  let tempDir: string | null = null;
  let pdfPath: string | null = null;
  
  try {
    tempDir = await mkdtemp(join(tmpdir(), `pdf-range-${bookId}-`));
    
    // 下載 PDF
    const encodedUrl = pdfUrl.replace(/#/g, '%23');
    const response = await fetch(encodedUrl);
    if (!response.ok) {
      throw new Error(`Failed to download PDF: ${response.statusText}`);
    }
    const pdfBuffer = Buffer.from(await response.arrayBuffer());
    pdfPath = join(tempDir, "input.pdf");
    await writeFile(pdfPath, pdfBuffer);
    
    // 使用 pdftoppm 渲染特定頁面範圍
    const outputPrefix = join(tempDir, "page");
    const command = `pdftoppm -png -r 150 -f ${startPage} -l ${actualEndPage} "${pdfPath}" "${outputPrefix}"`;
    console.log(`[renderPdfPageRange] Command: ${command}`);
    
    const { stderr } = await execAsync(command, { timeout: 30000 });
    if (stderr) console.log(`[renderPdfPageRange] stderr: ${stderr}`);
    
    // 讀取生成的圖片
    const files = await readdir(tempDir);
    const imageFiles = files
      .filter(file => file.startsWith("page-") && file.endsWith(".png"))
      .sort();
    
    console.log(`[renderPdfPageRange] Generated ${imageFiles.length} images`);
    
    if (imageFiles.length === 0) {
      throw new Error("No images generated");
    }
    
    // 上傳到 S3（使用快取 key，避免重複渲染）
    const imageUrls: string[] = [];
    for (let i = 0; i < imageFiles.length; i++) {
      const imageFile = imageFiles[i];
      const pageNum = startPage + i;
      const s3Key = `smart-book-pages/${bookId}/page_${pageNum}.png`;
      
      const imagePath = join(tempDir, imageFile);
      const imageBuffer = await readFile(imagePath);
      const { url } = await storagePut(s3Key, imageBuffer, "image/png");
      imageUrls.push(url);
      console.log(`[renderPdfPageRange] Page ${pageNum} → ${url}`);
      
      await unlink(imagePath);
    }
    
    return imageUrls;
    
  } catch (error) {
    console.error(`[renderPdfPageRange] Failed:`, error);
    return []; // 失敗時回傳空陣列，不影響 AI 對話
  } finally {
    if (pdfPath) {
      try { await unlink(pdfPath); } catch {}
    }
    if (tempDir) {
      try {
        const { rmdir } = await import("fs/promises");
        await rmdir(tempDir, { recursive: true } as any);
      } catch {}
    }
  }
}
