/**
 * PDF 轉圖片模組
 * 
 * 使用 poppler-utils 的 pdftoppm 命令將 PDF 轉換成圖片
 * 然後上傳到 S3 獲取公開 URL，供 Vision API 使用
 */

import { exec } from "child_process";
import { promisify } from "util";
import { writeFile, unlink, mkdtemp, readdir, readFile } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { storagePut } from "./storage";

const execAsync = promisify(exec);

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
    console.log(`[pdfToImage] 創建臨時目錄: ${tempDir}`);
    
    // 下載 PDF
    console.log(`[pdfToImage] 下載 PDF: ${pdfUrl}`);
    const response = await fetch(pdfUrl);
    if (!response.ok) {
      throw new Error(`下載 PDF 失敗: ${response.statusText}`);
    }
    const pdfBuffer = Buffer.from(await response.arrayBuffer());
    console.log(`[pdfToImage] PDF 下載完成，大小: ${pdfBuffer.byteLength} bytes`);
    
    // 保存 PDF 到臨時文件
    pdfPath = join(tempDir, "input.pdf");
    await writeFile(pdfPath, pdfBuffer);
    console.log(`[pdfToImage] PDF 已保存到: ${pdfPath}`);
    
    // 使用 pdftoppm 將 PDF 轉換為 PNG 圖片
    // -png: 輸出 PNG 格式
    // -r 200: 設置 DPI 為 200
    // -progress: 顯示進度（可選）
    const outputPrefix = join(tempDir, "page");
    const command = `pdftoppm -png -r 200 "${pdfPath}" "${outputPrefix}"`;
    console.log(`[pdfToImage] 執行命令: ${command}`);
    
    const { stdout, stderr } = await execAsync(command);
    if (stdout) console.log(`[pdfToImage] stdout: ${stdout}`);
    if (stderr) console.log(`[pdfToImage] stderr: ${stderr}`);
    
    // 讀取生成的圖片文件
    const files = await readdir(tempDir);
    const imageFiles = files
      .filter(file => file.startsWith("page-") && file.endsWith(".png"))
      .sort(); // 按文件名排序，確保頁面順序正確
    
    console.log(`[pdfToImage] 生成了 ${imageFiles.length} 張圖片: ${imageFiles.join(", ")}`);
    
    if (imageFiles.length === 0) {
      throw new Error("PDF 轉換失敗，沒有生成任何圖片");
    }
    
    // 上傳圖片到 S3
    const imageUrls: string[] = [];
    for (let i = 0; i < imageFiles.length; i++) {
      const imageFile = imageFiles[i];
      const imagePath = join(tempDir, imageFile);
      const imageBuffer = await readFile(imagePath);
      
      // 上傳到 S3
      const pageNum = i + 1;
      const s3Key = `pdf-images/${pdfId}/page_${pageNum}.png`;
      const { url } = await storagePut(s3Key, imageBuffer, "image/png");
      imageUrls.push(url);
      console.log(`[pdfToImage] 第 ${pageNum} 頁已上傳到 S3: ${url}`);
      
      // 刪除臨時圖片文件
      await unlink(imagePath);
    }
    
    console.log(`[pdfToImage] 所有頁面處理完成，共 ${imageUrls.length} 張圖片`);
    return imageUrls;
    
  } catch (error) {
    console.error(`[pdfToImage] PDF 轉圖片失敗:`, error);
    throw error;
  } finally {
    // 清理臨時文件
    if (pdfPath) {
      try {
        await unlink(pdfPath);
        console.log(`[pdfToImage] 臨時 PDF 文件已刪除: ${pdfPath}`);
      } catch (cleanupError) {
        console.warn(`[pdfToImage] 刪除臨時 PDF 文件失敗:`, cleanupError);
      }
    }
    
    // 清理臨時目錄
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
