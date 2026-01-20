import mammoth from 'mammoth';
import { extractTextFromImage } from './ollama';

let pdfjsLib: any = null;

// Lazy load pdfjs to avoid DOMMatrix error
async function getPdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = `pdfjs-dist/build/pdf.worker.mjs`;
  }
  return pdfjsLib;
}

/**
 * Extract text from PDF buffer
 */
export async function extractTextFromPDF(buffer: Buffer): Promise<string> {
  try {
    const pdfjs = await getPdfjs();
    const data = new Uint8Array(buffer);
    const loadingTask = pdfjs.getDocument({ data });
    const pdf = await loadingTask.promise;
    
    let fullText = '';
    
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: any) => item.str)
        .join(' ');
      fullText += pageText + '\n\n';
    }
    
    return fullText.trim();
  } catch (error) {
    console.error('[FileProcessor] PDF extraction error:', error);
    throw new Error('Failed to extract text from PDF');
  }
}

/**
 * Extract text from DOCX buffer
 */
export async function extractTextFromDOCX(buffer: Buffer): Promise<string> {
  try {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  } catch (error) {
    console.error('[FileProcessor] DOCX extraction error:', error);
    throw new Error('Failed to extract text from DOCX');
  }
}

/**
 * Extract text from image buffer using Ollama vision
 */
export async function extractTextFromImageBuffer(buffer: Buffer): Promise<string> {
  try {
    const base64Image = buffer.toString('base64');
    return await extractTextFromImage(base64Image);
  } catch (error) {
    console.error('[FileProcessor] Image extraction error:', error);
    throw new Error('Failed to extract text from image');
  }
}

/**
 * Process uploaded file based on its type
 */
export async function processUploadedFile(
  buffer: Buffer,
  mimeType: string
): Promise<{ text: string; fileType: string }> {
  let text = '';
  let fileType = 'unknown';

  if (mimeType === 'application/pdf') {
    text = await extractTextFromPDF(buffer);
    fileType = 'pdf';
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword'
  ) {
    text = await extractTextFromDOCX(buffer);
    fileType = 'docx';
  } else if (mimeType.startsWith('image/')) {
    text = await extractTextFromImageBuffer(buffer);
    fileType = 'image';
  } else if (mimeType === 'text/plain') {
    text = buffer.toString('utf-8');
    fileType = 'text';
  } else {
    throw new Error(`Unsupported file type: ${mimeType}`);
  }

  return { text, fileType };
}

/**
 * Convert image buffer to base64 for storage/display
 */
export function imageBufferToBase64(buffer: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${buffer.toString('base64')}`;
}
