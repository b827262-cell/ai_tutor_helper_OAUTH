/**
 * PDF 轉圖片模組
 * 將 PDF 每一頁轉換成圖片，用於 LLM Vision API 識別
 */

import { PDFDocument } from "pdf-lib";
import { createCanvas } from "canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { storagePut } from "./storage";

// 設定 pdfjs worker
const pdfjsLib = pdfjs as any;

/**
 * 將 PDF 轉換成圖片
 * @param pdfBuffer PDF 檔案的 Buffer
 * @param pdfId PDF ID（用於生成儲存路徑）
 * @param pageRange 頁面範圍（可選），例如：{ start: 1, end: 5 }
 * @returns 圖片 URL 陣列
 */
export async function convertPdfToImages(
  pdfBuffer: Buffer,
  pdfId: number,
  pageRange?: { start?: number; end?: number }
): Promise<string[]> {
  const imageUrls: string[] = [];

  try {
    // 使用 pdfjs-dist 載入 PDF
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
    });
    const pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages;

    // 決定轉換的頁面範圍
    const startPage = pageRange?.start && pageRange.start >= 1 ? pageRange.start : 1;
    const endPage = pageRange?.end && pageRange.end <= numPages ? pageRange.end : numPages;

    if (startPage > endPage) {
      throw new Error(`起始頁 (${startPage}) 不能大於結束頁 (${endPage})`);
    }

    console.log(`[PDF to Image] Converting pages ${startPage}-${endPage} (total ${numPages} pages)...`);

    // 逐頁轉換
    for (let pageNum = startPage; pageNum <= endPage; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      
      // 設定縮放比例（2.0 = 高解析度）
      const scale = 2.0;
      const viewport = page.getViewport({ scale });

      // 創建 canvas
      const canvas = createCanvas(viewport.width, viewport.height);
      const context = canvas.getContext("2d");

      // 渲染 PDF 頁面到 canvas
      const renderContext = {
        canvasContext: context,
        viewport: viewport,
      };

      await page.render(renderContext).promise;

      // 將 canvas 轉換成 PNG Buffer
      const imageBuffer = canvas.toBuffer("image/png");

      // 上傳到 S3
      const fileKey = `knowledge-base/pdf-images/${pdfId}/page-${pageNum}.png`;
      const { url } = await storagePut(fileKey, imageBuffer, "image/png");

      imageUrls.push(url);
      console.log(`[PDF to Image] Page ${pageNum}/${numPages} converted: ${url}`);
    }

    console.log(`[PDF to Image] Successfully converted ${numPages} pages`);
    return imageUrls;
  } catch (error) {
    console.error("[PDF to Image] Error:", error);
    throw new Error(`PDF 轉圖片失敗：${error instanceof Error ? error.message : "未知錯誤"}`);
  }
}

/**
 * 將單頁 PDF 轉換成圖片
 * @param pdfBuffer PDF 檔案的 Buffer
 * @param pageNumber 頁碼（從 1 開始）
 * @param pdfId PDF ID（用於生成儲存路徑）
 * @returns 圖片 URL
 */
export async function convertPdfPageToImage(
  pdfBuffer: Buffer,
  pageNumber: number,
  pdfId: number
): Promise<string> {
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
    });
    const pdfDoc = await loadingTask.promise;

    if (pageNumber < 1 || pageNumber > pdfDoc.numPages) {
      throw new Error(`頁碼超出範圍：${pageNumber}（總頁數：${pdfDoc.numPages}）`);
    }

    const page = await pdfDoc.getPage(pageNumber);
    const scale = 2.0;
    const viewport = page.getViewport({ scale });

    const canvas = createCanvas(viewport.width, viewport.height);
    const context = canvas.getContext("2d");

    const renderContext = {
      canvasContext: context,
      viewport: viewport,
    };

    await page.render(renderContext).promise;

    const imageBuffer = canvas.toBuffer("image/png");
    const fileKey = `knowledge-base/pdf-images/${pdfId}/page-${pageNumber}.png`;
    const { url } = await storagePut(fileKey, imageBuffer, "image/png");

    console.log(`[PDF to Image] Page ${pageNumber} converted: ${url}`);
    return url;
  } catch (error) {
    console.error("[PDF to Image] Error:", error);
    throw new Error(`PDF 頁面轉圖片失敗：${error instanceof Error ? error.message : "未知錯誤"}`);
  }
}
