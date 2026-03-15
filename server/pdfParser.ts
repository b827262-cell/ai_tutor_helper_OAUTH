/**
 * PDF 解析工具
 * 使用 pdftotext 提取 PDF 文字內容（最優先）
 * 備用方案：使用 Manus AI Vision (GPT-4o) 或 pdfjs-dist 直接提取文字
 */
import { invokeLLM } from './_core/llm-providers';
import { storagePut } from './storage';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface PdfParseResult {
  pageCount: number;
  extractedContent: string;
  pages: Array<{
    pageNumber: number;
    text: string;
  }>;
  method?: 'llm' | 'pdfjs' | 'ocr' | 'hybrid';
  warnings?: string[];
}

/**
 * 使用 LLM Vision 識別 PDF 圖片（OCR 方案）
 */
async function extractTextWithOCR(pdfBuffer: Buffer, pdfUrl: string): Promise<{
  text: string;
  pageCount: number;
  pages: Array<{ pageNumber: number; text: string }>;
}> {
  console.log('[PDF Parser] Using OCR method (LLM Vision)');
  
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
    });
    
    const pdfDocument = await loadingTask.promise;
    const pageCount = pdfDocument.numPages;
    
    console.log(`[PDF Parser] OCR processing ${pageCount} pages...`);
    
    const pages: Array<{ pageNumber: number; text: string }> = [];
    let fullText = '';
    
    // 對每一頁使用 LLM Vision 識別
    for (let i = 1; i <= Math.min(pageCount, 20); i++) { // 限制最多 20 頁，避免過長時間
      try {
        const response = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: '你是一個專業的 OCR 助手，擅長識別圖片中的文字。請提取圖片中的所有文字內容，保持原有的格式和結構。如果有數學公式，請使用 LaTeX 格式。',
            },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `請識別這個 PDF 的第 ${i} 頁內容：`,
                },
                {
                  type: 'file_url',
                  file_url: {
                    url: `${pdfUrl}#page=${i}`,
                    mime_type: 'application/pdf',
                  },
                },
              ],
            },
          ],
        });
        
        const pageText = typeof response.choices[0].message.content === 'string'
          ? response.choices[0].message.content
          : '';
        
        if (pageText && pageText.length > 10) {
          pages.push({ pageNumber: i, text: pageText });
          fullText += `\n\n--- 第 ${i} 頁 ---\n\n${pageText}`;
          console.log(`[PDF Parser] OCR page ${i} completed (${pageText.length} chars)`);
        } else {
          console.warn(`[PDF Parser] OCR page ${i} returned empty or too short content`);
          pages.push({
            pageNumber: i,
            text: `[第 ${i} 頁 OCR 識別失敗或無內容]`,
          });
        }
      } catch (ocrError) {
        console.error(`[PDF Parser] OCR page ${i} failed:`, ocrError);
        pages.push({
          pageNumber: i,
          text: `[第 ${i} 頁 OCR 識別失敗]`,
        });
      }
    }
    
    if (pageCount > 20) {
      console.warn(`[PDF Parser] PDF has ${pageCount} pages, only processed first 20 pages`);
      fullText += `\n\n[注意：此 PDF 共 ${pageCount} 頁，僅處理前 20 頁]`;
    }
    
    return {
      text: fullText.trim(),
      pageCount,
      pages,
    };
  } catch (error) {
    console.error('[PDF Parser] OCR method failed:', error);
    throw new Error(`OCR 識別失敗: ${error instanceof Error ? error.message : '未知錯誤'}`);
  }
}

/**
 * 使用 pdftotext 命令提取 PDF 文字（最優先方案）
 */
async function extractTextWithPdftotext(pdfBuffer: Buffer): Promise<{
  text: string;
  pageCount: number;
  pages: Array<{ pageNumber: number; text: string }>;
}> {
  console.log('[PDF Parser] Using pdftotext method (highest priority)');
  
  const tmpDir = os.tmpdir();
  const tmpPdfPath = path.join(tmpDir, `pdf-parse-${Date.now()}-${Math.random().toString(36).substring(7)}.pdf`);
  
  try {
    // 將 Buffer 寫入臨時檔案
    fs.writeFileSync(tmpPdfPath, pdfBuffer);
    
    // 使用 pdftotext 提取文字（-layout 保持版面分隔）
    const output = execSync(`pdftotext -layout "${tmpPdfPath}" -`, {
      maxBuffer: 50 * 1024 * 1024, // 50MB buffer
      timeout: 30000, // 30 seconds
    }).toString('utf8');
    
    if (!output || output.trim().length < 10) {
      throw new Error('pdftotext 提取的內容過短或為空');
    }
    
    // 用 pdfinfo 取得頁數
    let pageCount = 1;
    try {
      const pdfInfoOutput = execSync(`pdfinfo "${tmpPdfPath}"`, { timeout: 10000 }).toString('utf8');
      const pagesMatch = pdfInfoOutput.match(/Pages:\s*(\d+)/);
      if (pagesMatch) {
        pageCount = parseInt(pagesMatch[1], 10);
      }
    } catch {
      // 用內容長度估算頁數
      pageCount = Math.max(1, Math.ceil(output.length / 3000));
    }
    
    // 將內容分頁（用 form feed \f 分隔）
    const pageTexts = output.split('\f').filter(t => t.trim().length > 0);
    const pages: Array<{ pageNumber: number; text: string }> = pageTexts.map((text, i) => ({
      pageNumber: i + 1,
      text: text.trim(),
    }));
    
    if (pages.length > 0) {
      pageCount = pages.length;
    }
    
    console.log(`[PDF Parser] pdftotext extracted ${output.trim().length} chars, ${pageCount} pages`);
    
    return {
      text: output.trim(),
      pageCount,
      pages: pages.length > 0 ? pages : [{ pageNumber: 1, text: output.trim() }],
    };
  } finally {
    // 清除臨時檔案
    try { fs.unlinkSync(tmpPdfPath); } catch {}
  }
}

/**
 * 使用 pdfjs-dist 提取 PDF 文字（備用方案）
 */
async function extractTextWithPdfjs(pdfBuffer: Buffer): Promise<{
  text: string;
  pageCount: number;
  pages: Array<{ pageNumber: number; text: string }>;
}> {
  console.log('[PDF Parser] Using pdfjs-dist fallback method');
  
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
    });
    
    const pdfDocument = await loadingTask.promise;
    const pageCount = pdfDocument.numPages;
    
    console.log('[PDF Parser] PDF has', pageCount, 'pages');
    
    const pages: Array<{ pageNumber: number; text: string }> = [];
    let fullText = '';
    
    for (let i = 1; i <= pageCount; i++) {
      const page = await pdfDocument.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: any) => item.str)
        .join(' ')
        .trim();
      
      if (pageText) {
        pages.push({
          pageNumber: i,
          text: pageText,
        });
        fullText += `\n\n--- 第 ${i} 頁 ---\n\n${pageText}`;
      } else {
        console.warn(`[PDF Parser] Page ${i} has no text content`);
        pages.push({
          pageNumber: i,
          text: `[第 ${i} 頁無文字內容，可能是圖片或掃描頁面]`,
        });
      }
    }
    
    return {
      text: fullText.trim(),
      pageCount,
      pages,
    };
  } catch (error) {
    console.error('[PDF Parser] pdfjs-dist extraction failed:', error);
    throw new Error(`pdfjs-dist 文字提取失敗: ${error instanceof Error ? error.message : '未知錯誤'}`);
  }
}

/**
 * 使用 LLM Vision 提取 PDF 內容（主要方案）
 */
async function extractTextWithLLM(pdfBuffer: Buffer, pdfUrl: string): Promise<{
  text: string;
  pageCount: number;
  pages: Array<{ pageNumber: number; text: string }>;
}> {
  console.log('[PDF Parser] Using LLM Vision method');
  
  const response = await invokeLLM({
    messages: [
      {
        role: 'system',
        content: `你是一個專業的 PDF 文字提取助手，擅長處理各種複雜內容。

請仔細閱讀 PDF 文件，並提取其中的所有文字內容，特別注意以下點：

1. **數學公式**：
   - 使用 LaTeX 格式表示數學公式，例如：$x^2 + y^2 = z^2$
   - 保持公式的完整性和準確性
   - 區分行內公式（$...$）和獨立公式（$$...$$）

2. **表格**：
   - 使用 Markdown 表格格式
   - 保持表格的結構和對齊
   - 清楚標記表頭和數據列

3. **列表和編號**：
   - 保持原有的列表結構（有序、無序）
   - 保持編號的連續性

4. **段落和格式**：
   - 保持原有的段落分隔
   - 保持標題的階層結構
   - 保持粗體、斜體等格式

5. **特殊內容**：
   - 圖表標題和編號
   - 參考文獻和腳註
   - 代碼塊（使用代碼塊格式）

請確保提取的內容完整、準確、易於閱讀。`,
      },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: '請按照上述要求，提取這個 PDF 文件中的所有文字內容：',
          },
          {
            type: 'file_url',
            file_url: {
              url: pdfUrl,
              mime_type: 'application/pdf',
            },
          },
        ],
      },
    ],
  });
  
  const extractedContent = typeof response.choices[0].message.content === 'string' 
    ? response.choices[0].message.content 
    : '';
  
  console.log('[PDF Parser] LLM extracted content length:', extractedContent.length);
  
  if (!extractedContent || extractedContent.length < 50) {
    throw new Error('LLM 提取的內容過短或為空');
  }
  
  // 使用 pdfjs 取得真實頁數
  let realPageCount = 1;
  try {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs' as any);
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBuffer) });
    const pdfDoc = await loadingTask.promise;
    realPageCount = pdfDoc.numPages;
    console.log('[PDF Parser] Real page count from pdfjs:', realPageCount);
  } catch (e) {
    console.warn('[PDF Parser] Could not get real page count, using content-based estimate:', e);
    // fallback: 每 3000 字元一頁（中文密度較高）
    realPageCount = Math.max(1, Math.ceil(extractedContent.length / 3000));
  }
  
  // 將內容平均分配到各頁
  const charsPerPage = Math.ceil(extractedContent.length / realPageCount);
  const pages: Array<{ pageNumber: number; text: string }> = [];
  for (let i = 0; i < realPageCount; i++) {
    const start = i * charsPerPage;
    const end = Math.min((i + 1) * charsPerPage, extractedContent.length);
    const pageText = extractedContent.substring(start, end);
    if (pageText.trim()) {
      pages.push({
        pageNumber: i + 1,
        text: pageText,
      });
    }
  }
  
  return {
    text: extractedContent.trim(),
    pageCount: realPageCount,
    pages: pages.length > 0 ? pages : [{ pageNumber: 1, text: extractedContent.trim() }],
  };
}

/**
 * 解析 PDF 檔案，提取文字內容
 * @param pdfBuffer PDF 檔案的 Buffer
 * @returns 解析結果
 */
export async function parsePdf(pdfBuffer: Buffer): Promise<PdfParseResult> {
  const warnings: string[] = [];
  let method: 'llm' | 'pdfjs' | 'hybrid' = 'pdfjs';
  
  try {
    // 步驟 1: 優先使用 pdftotext（最快最可靠）
    console.log('[PDF Parser] Step 1: Attempting pdftotext extraction (highest priority)');
    try {
      const pdftotextResult = await extractTextWithPdftotext(pdfBuffer);
      
      // pdftotext 成功且內容足夠
      if (pdftotextResult.text.length >= 100) {
        console.log(`[PDF Parser] pdftotext succeeded: ${pdftotextResult.text.length} chars`);
        return {
          pageCount: pdftotextResult.pageCount,
          extractedContent: pdftotextResult.text,
          pages: pdftotextResult.pages,
          method: 'pdfjs', // 標記為 pdfjs 以保持相容性
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      } else {
        console.warn(`[PDF Parser] pdftotext content too short (${pdftotextResult.text.length} chars), trying LLM`);
        warnings.push(`pdftotext 提取內容較短（${pdftotextResult.text.length} 字元），可能是掃描版 PDF，嘗試 LLM Vision`);
      }
    } catch (pdftotextError) {
      console.warn('[PDF Parser] pdftotext failed:', pdftotextError instanceof Error ? pdftotextError.message : pdftotextError);
      warnings.push(`pdftotext 解析失敗，嘗試 LLM Vision`);
    }
    
    // 步驟 2: 上傳 PDF 到 S3（LLM 需要 URL）
    console.log('[PDF Parser] Step 2: Uploading PDF to S3 for LLM Vision');
    const randomSuffix = Math.random().toString(36).substring(7);
    const pdfKey = `temp/pdf-parse-${Date.now()}-${randomSuffix}.pdf`;
    
    let pdfUrl: string | null = null;
    try {
      const result = await storagePut(pdfKey, pdfBuffer, 'application/pdf');
      pdfUrl = result.url;
      console.log('[PDF Parser] PDF uploaded to S3:', pdfUrl);
    } catch (s3Error) {
      console.error('[PDF Parser] S3 upload failed:', s3Error);
      warnings.push('S3 上傳失敗，將使用本地解析方法');
    }
    
    // 步驟 3: 嘗試使用 LLM Vision 提取（如果有 URL）
    if (pdfUrl) {
      try {
        console.log('[PDF Parser] Step 3: Attempting LLM Vision extraction');
        const llmResult = await extractTextWithLLM(pdfBuffer, pdfUrl);
        
        return {
          pageCount: llmResult.pageCount,
          extractedContent: llmResult.text,
          pages: llmResult.pages,
          method: 'llm',
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      } catch (llmError) {
        console.error('[PDF Parser] LLM extraction failed:', llmError);
        warnings.push(`LLM 解析失敗: ${llmError instanceof Error ? llmError.message : '未知錯誤'}`);
        warnings.push('正在嘗試備用方案（pdfjs-dist）...');
      }
    }
    
    // 步驟 4: 備用方案 - 使用 pdfjs-dist 直接提取
    console.log('[PDF Parser] Step 4: Using pdfjs-dist fallback');
    try {
      const pdfjsResult = await extractTextWithPdfjs(pdfBuffer);
      method = pdfUrl ? 'hybrid' : 'pdfjs';
      
      // 如果 pdfjs-dist 提取的內容過短，嘗試 OCR（但不丟棄結果）
      if (!pdfjsResult.text || pdfjsResult.text.length < 100) {
        console.warn('[PDF Parser] pdfjs-dist extracted content is short:', pdfjsResult.text.length, 'chars');
        warnings.push(`pdfjs-dist 提取內容較短（${pdfjsResult.text.length} 字元），可能是掃描版 PDF`);
        
        // 步驟 4: 嘗試 OCR 識別（如果有 URL）
        if (pdfUrl) {
          console.log('[PDF Parser] Step 4: Attempting OCR recognition');
          warnings.push('正在嘗試 OCR 識別...');
          
          try {
            const ocrResult = await extractTextWithOCR(pdfBuffer, pdfUrl);
            
            // OCR 成功，使用 OCR 結果
            if (ocrResult.text.length > pdfjsResult.text.length) {
              method = 'hybrid';
              warnings.push(`OCR 識別成功（${ocrResult.text.length} 字元），優於 pdfjs-dist`);
              
              return {
                pageCount: ocrResult.pageCount,
                extractedContent: ocrResult.text,
                pages: ocrResult.pages,
                method,
                warnings: warnings.length > 0 ? warnings : undefined,
              };
            } else {
              warnings.push(`OCR 識別成功但內容較短，使用 pdfjs-dist 結果`);
            }
          } catch (ocrError) {
            console.error('[PDF Parser] OCR also failed:', ocrError);
            warnings.push(`OCR 識別失敗: ${ocrError instanceof Error ? ocrError.message : '未知錯誤'}`);
            warnings.push('將使用 pdfjs-dist 的部分結果');
          }
        }
        
        // 即使內容較短，也返回 pdfjs-dist 的結果（不拋出錯誤）
        if (pdfjsResult.text.length === 0) {
          warnings.push('警告：pdfjs-dist 無法提取任何內容，可能需要手動 OCR 處理');
        }
      }
      
      return {
        pageCount: pdfjsResult.pageCount,
        extractedContent: pdfjsResult.text,
        pages: pdfjsResult.pages,
        method,
        warnings: warnings.length > 0 ? warnings : undefined,
      };
    } catch (pdfjsError) {
      console.error('[PDF Parser] pdfjs-dist extraction also failed:', pdfjsError);
      warnings.push(`pdfjs-dist 解析失敗: ${pdfjsError instanceof Error ? pdfjsError.message : '未知錯誤'}`);
      
      // 兩種方法都失敗了
      throw new Error(
        `PDF 解析完全失敗。可能原因：\n` +
        `1. 這是掃描版 PDF（圖片格式），沒有可提取的文字層\n` +
        `2. PDF 檔案損壞或格式不支援\n` +
        `3. PDF 內容被加密或受保護\n\n` +
        `建議：\n` +
        `- 如果是掃描版，請使用 OCR 工具轉換後再上傳\n` +
        `- 如果是加密 PDF，請先解除保護\n` +
        `- 或者直接截圖/拍照上傳圖片檔案`
      );
    }
  } catch (error) {
    console.error('[PDF Parser] Fatal error:', error);
    
    // 如果是我們自己拋出的詳細錯誤，直接傳遞
    if (error instanceof Error && error.message.includes('PDF 解析完全失敗')) {
      throw error;
    }
    
    // 否則包裝成通用錯誤
    throw new Error(
      `PDF 解析過程發生錯誤: ${error instanceof Error ? error.message : '未知錯誤'}\n\n` +
      `請檢查：\n` +
      `1. PDF 檔案是否完整且未損壞\n` +
      `2. 檔案大小是否在合理範圍內（建議 < 10MB）\n` +
      `3. 是否為標準 PDF 格式`
    );
  }
}
