/**
 * PDF 轉圖片模組
 * 
 * 使用 pdf2image Python 套件將 PDF 轉換成圖片
 * 然後上傳到 S3 獲取公開 URL，供 Vision API 使用
 */

import { exec } from "child_process";
import { promisify } from "util";
import { readFile, unlink, mkdtemp, writeFile } from "fs/promises";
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
  
  try {
    // 創建臨時目錄
    tempDir = await mkdtemp(join(tmpdir(), `pdf-${pdfId}-`));
    console.log(`[pdfToImage] 創建臨時目錄: ${tempDir}`);
    
    // 下載 PDF 到臨時目錄
    const pdfPath = join(tempDir, "input.pdf");
    console.log(`[pdfToImage] 下載 PDF: ${pdfUrl}`);
    
    // 使用 fetch API 下載 PDF
    const response = await fetch(pdfUrl);
    if (!response.ok) {
      throw new Error(`下載 PDF 失敗: ${response.statusText}`);
    }
    const pdfBuffer = Buffer.from(await response.arrayBuffer());
    await writeFile(pdfPath, pdfBuffer);
    console.log(`[pdfToImage] PDF 下載完成: ${pdfPath}`);
    
    // 使用 pdf2image 轉換 PDF 為圖片
    console.log(`[pdfToImage] 開始轉換 PDF 為圖片...`);
    const outputPrefix = join(tempDir, "page");
    
    // 調用 Python pdf2image（使用臨時檔案避免引號轉義問題）
    const pythonScript = `import sys
from pdf2image import convert_from_path

try:
    images = convert_from_path("${pdfPath}", dpi=200, fmt='png')
    for i, image in enumerate(images):
        image.save(f"${outputPrefix}_{i+1}.png", "PNG")
    print(f"SUCCESS:{len(images)}")
except Exception as e:
    print(f"ERROR:{str(e)}", file=sys.stderr)
    sys.exit(1)
`;
    
    // 寫入臨時 Python 檔案
    const pythonFilePath = join(tempDir, "convert.py");
    await writeFile(pythonFilePath, pythonScript);
    
    const { stdout, stderr } = await execAsync(`/usr/bin/python3 "${pythonFilePath}"`);
    
    if (stderr && stderr.includes("ERROR:")) {
      throw new Error(`PDF 轉圖片失敗: ${stderr}`);
    }
    
    // 解析輸出獲取頁數
    const match = stdout.match(/SUCCESS:(\d+)/);
    if (!match) {
      throw new Error(`無法解析 PDF 頁數: ${stdout}`);
    }
    
    const pageCount = parseInt(match[1]);
    console.log(`[pdfToImage] PDF 共 ${pageCount} 頁`);
    
    // 上傳所有圖片到 S3
    const imageUrls: string[] = [];
    
    for (let i = 1; i <= pageCount; i++) {
      const imagePath = `${outputPrefix}_${i}.png`;
      console.log(`[pdfToImage] 上傳第 ${i} 頁圖片...`);
      
      // 讀取圖片檔案
      const imageBuffer = await readFile(imagePath);
      
      // 上傳到 S3
      const s3Key = `pdf-images/${pdfId}/page-${i}.png`;
      const { url } = await storagePut(s3Key, imageBuffer, "image/png");
      
      imageUrls.push(url);
      console.log(`[pdfToImage] 第 ${i} 頁上傳成功: ${url}`);
      
      // 刪除臨時圖片檔案
      await unlink(imagePath);
    }
    
    // 刪除臨時 PDF 檔案
    await unlink(pdfPath);
    
    console.log(`[pdfToImage] 完成！共上傳 ${imageUrls.length} 張圖片`);
    return imageUrls;
    
  } catch (error) {
    console.error("[pdfToImage] 錯誤:", error);
    throw error;
  } finally {
    // 清理臨時目錄
    if (tempDir) {
      try {
        await execAsync(`rm -rf "${tempDir}"`);
        console.log(`[pdfToImage] 清理臨時目錄: ${tempDir}`);
      } catch (err) {
        console.warn(`[pdfToImage] 清理臨時目錄失敗: ${err}`);
      }
    }
  }
}

/**
 * 從本地檔案路徑轉換 PDF 為圖片並上傳到 S3
 * 
 * @param pdfPath - PDF 檔案的本地路徑
 * @param pdfId - PDF 的 ID（用於生成檔案名稱）
 * @returns 圖片 URL 陣列
 */
export async function convertLocalPdfToImages(pdfPath: string, pdfId: number): Promise<string[]> {
  let tempDir: string | null = null;
  
  try {
    // 創建臨時目錄
    tempDir = await mkdtemp(join(tmpdir(), `pdf-${pdfId}-`));
    console.log(`[pdfToImage] 創建臨時目錄: ${tempDir}`);
    
    // 使用 pdf2image 轉換 PDF 為圖片
    console.log(`[pdfToImage] 開始轉換 PDF 為圖片: ${pdfPath}`);
    const outputPrefix = join(tempDir, "page");
    
    // 調用 Python pdf2image（使用臨時檔案避免引號轉義問題）
    const pythonScript = `import sys
from pdf2image import convert_from_path

try:
    images = convert_from_path("${pdfPath}", dpi=200, fmt='png')
    for i, image in enumerate(images):
        image.save(f"${outputPrefix}_{i+1}.png", "PNG")
    print(f"SUCCESS:{len(images)}")
except Exception as e:
    print(f"ERROR:{str(e)}", file=sys.stderr)
    sys.exit(1)
`;
    
    // 寫入臨時 Python 檔案
    const pythonFilePath = join(tempDir, "convert.py");
    await writeFile(pythonFilePath, pythonScript);
    
    const { stdout, stderr } = await execAsync(`/usr/bin/python3 "${pythonFilePath}"`);
    
    if (stderr && stderr.includes("ERROR:")) {
      throw new Error(`PDF 轉圖片失敗: ${stderr}`);
    }
    
    // 解析輸出獲取頁數
    const match = stdout.match(/SUCCESS:(\d+)/);
    if (!match) {
      throw new Error(`無法解析 PDF 頁數: ${stdout}`);
    }
    
    const pageCount = parseInt(match[1]);
    console.log(`[pdfToImage] PDF 共 ${pageCount} 頁`);
    
    // 上傳所有圖片到 S3
    const imageUrls: string[] = [];
    
    for (let i = 1; i <= pageCount; i++) {
      const imagePath = `${outputPrefix}_${i}.png`;
      console.log(`[pdfToImage] 上傳第 ${i} 頁圖片...`);
      
      // 讀取圖片檔案
      const imageBuffer = await readFile(imagePath);
      
      // 上傳到 S3
      const s3Key = `pdf-images/${pdfId}/page-${i}.png`;
      const { url } = await storagePut(s3Key, imageBuffer, "image/png");
      
      imageUrls.push(url);
      console.log(`[pdfToImage] 第 ${i} 頁上傳成功: ${url}`);
      
      // 刪除臨時圖片檔案
      await unlink(imagePath);
    }
    
    console.log(`[pdfToImage] 完成！共上傳 ${imageUrls.length} 張圖片`);
    return imageUrls;
    
  } catch (error) {
    console.error("[pdfToImage] 錯誤:", error);
    throw error;
  } finally {
    // 清理臨時目錄
    if (tempDir) {
      try {
        await execAsync(`rm -rf "${tempDir}"`);
        console.log(`[pdfToImage] 清理臨時目錄: ${tempDir}`);
      } catch (err) {
        console.warn(`[pdfToImage] 清理臨時目錄失敗: ${err}`);
      }
    }
  }
}
