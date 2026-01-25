/**
 * PDF 轉圖片模組
 * 
 * 使用 pdfjs-dist 和 canvas 將 PDF 轉換成圖片
 * 然後上傳到 S3 獲取公開 URL，供 Vision API 使用
 */

import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { createCanvas } from "canvas";
import { writeFile, unlink, mkdtemp } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { storagePut } from "./storage";

// 設置 pdfjs worker（使用 legacy 版本避免 ESM 問題）
pdfjsLib.GlobalWorkerOptions.workerSrc = "pdfjs-dist/legacy/build/pdf.worker.mjs";

/**
 * 將 PDF 轉換成圖片並上傳到 S3
 * 
 * @param pdfUrl - PDF 檔案的 URL
 * @param pdfId - PDF 的 ID（用於生成檔案名稱）
 * @returns 圖片 URL 陣列
 */
export async function convertPdfToImages(pdfUrl: string, pdfId: number): Promise<string[]> {
  let tempDir: string | null = null;
  
  try {
    // 創建臨時目錄
    tempDir = await mkdtemp(join(tmpdir(), `pdf-${pdfId}-`));
    console.log(`[pdfToImage] 創建臨時目錄: ${tempDir}`);
    
    // 下載 PDF
    console.log(`[pdfToImage] 下載 PDF: ${pdfUrl}`);
    const response = await fetch(pdfUrl);
    if (!response.ok) {
      throw new Error(`下載 PDF 失敗: ${response.statusText}`);
    }
    const pdfBuffer = await response.arrayBuffer();
    console.log(`[pdfToImage] PDF 下載完成，大小: ${pdfBuffer.byteLength} bytes`);
    
    // 載入 PDF 文檔
    console.log(`[pdfToImage] 開始解析 PDF...`);
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
    });
    const pdfDocument = await loadingTask.promise;
    const pageCount = pdfDocument.numPages;
    console.log(`[pdfToImage] PDF 共 ${pageCount} 頁`);
    
    // 轉換每一頁為圖片
    const imageUrls: string[] = [];
    
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      console.log(`[pdfToImage] 處理第 ${pageNum}/${pageCount} 頁...`);
      
      // 獲取頁面
      const page = await pdfDocument.getPage(pageNum);
      
      // 設置縮放比例（DPI 200）
      const scale = 200 / 72; // 72 DPI 是 PDF 的默認 DPI
      const viewport = page.getViewport({ scale });
      
      // 創建 canvas
      const canvas = createCanvas(viewport.width, viewport.height);
      const context = canvas.getContext("2d");
      
      // 渲染 PDF 頁面到 canvas
      await page.render({
        canvasContext: context as any,
        viewport: viewport,
        canvas: canvas as any,
      }).promise;
      
      // 將 canvas 轉換為 PNG buffer
      const imageBuffer = canvas.toBuffer("image/png");
      
      // 保存到臨時文件
      const tempImagePath = join(tempDir, `page_${pageNum}.png`);
      await writeFile(tempImagePath, imageBuffer);
      console.log(`[pdfToImage] 第 ${pageNum} 頁已保存到: ${tempImagePath}`);
      
      // 上傳到 S3
      const s3Key = `pdf-images/${pdfId}/page_${pageNum}.png`;
      const { url } = await storagePut(s3Key, imageBuffer, "image/png");
      imageUrls.push(url);
      console.log(`[pdfToImage] 第 ${pageNum} 頁已上傳到 S3: ${url}`);
      
      // 刪除臨時文件
      await unlink(tempImagePath);
    }
    
    console.log(`[pdfToImage] 所有頁面處理完成，共 ${imageUrls.length} 張圖片`);
    return imageUrls;
    
  } catch (error) {
    console.error(`[pdfToImage] PDF 轉圖片失敗:`, error);
    throw error;
  } finally {
    // 清理臨時目錄（如果存在）
    if (tempDir) {
      try {
        const { rmdir } = await import("fs/promises");
        await rmdir(tempDir, { recursive: true });
        console.log(`[pdfToImage] 臨時目錄已清理: ${tempDir}`);
      } catch (cleanupError) {
        console.warn(`[pdfToImage] 清理臨時目錄失敗:`, cleanupError);
      }
    }
  }
}
