/**
 * PDF 上傳和解析模組
 * 
 * 這個模組負責處理 PDF 文件的上傳、S3 存儲和自動解析
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { storagePut } from "./storage";
import { parsePdf } from "./pdfParser";
import * as db from "./db";
import { extractExamInfo, composeTitle, composeCategory } from "./examInfoExtractor";
import { execFile } from "child_process";
import { writeFileSync, readFileSync, unlinkSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

/** 將 Word Buffer 用 LibreOffice 轉換為 PDF Buffer */
async function convertWordBufferToPdf(wordBuffer: Buffer, originalName: string): Promise<Buffer> {
  const tmpDir = tmpdir();
  const baseName = `kbword2pdf_${Date.now()}`;
  const ext = originalName.split('.').pop()?.toLowerCase() || 'docx';
  const inputPath = join(tmpDir, `${baseName}.${ext}`);
  const outputPath = join(tmpDir, `${baseName}.pdf`);
  try {
    writeFileSync(inputPath, wordBuffer);
    await new Promise<void>((resolve, reject) => {
      execFile(
        'libreoffice',
        ['--headless', '--convert-to', 'pdf', '--outdir', tmpDir, inputPath],
        { timeout: 120_000, maxBuffer: 50 * 1024 * 1024 },
        (err, _stdout, stderr) => {
          if (err) reject(new Error(`LibreOffice 轉換失敗: ${stderr || err.message}`));
          else resolve();
        }
      );
    });
    if (!existsSync(outputPath)) throw new Error('LibreOffice 轉換後找不到 PDF 檔案');
    return readFileSync(outputPath);
  } finally {
    try { unlinkSync(inputPath); } catch {}
    try { if (existsSync(outputPath)) unlinkSync(outputPath); } catch {}
  }
}

// 輸入參數的 Zod schema
export const uploadPdfInputSchema = z.object({
  title: z.string(),
  pdfType: z.enum(["exam", "book", "handout", "answer"]).default("exam"), // PDF 類型（新增 answer）
  hasQuestions: z.boolean().default(false), // 是否包含考題（用於電子書/講義）
  source: z.enum(["manual_upload_exam", "exam_gov_crawler", "school_crawler", "manual_upload_knowledge", "mocat_knowledge", "mocat_judgment", "higher_edu", "ebook", "lecture_notes"]).default("manual_upload_exam"), // 來源
  sourceCategory: z.string().optional(), // 來源分類
  category: z.string(),
  subject: z.string().optional(),
  description: z.string().optional(),
  tags: z.string().optional(), // 標籤（JSON 字串）
  examCode: z.string().optional(), // 考試代碼（從檔名解析）
  subjectCode: z.string().optional(), // 科目代碼（從檔名解析）
  fileName: z.string(),
  fileUrl: z.string(),
  fileKey: z.string(),
  fileSize: z.number(),
  fileBuffer: z.string(), // Base64 encoded
  keepOriginalPdf: z.boolean().optional().default(true),
  autoExtractInfo: z.boolean().optional().default(false), // 是否自動提取考試資訊
  relatedExamPdfId: z.number().optional(), // 關聯的試卷 ID（當 pdfType 為 answer 時使用）
  jsonContent: z.string().optional(), // OCR JSON 內容（可選，用於 JSON 優先解析）
});

export type UploadPdfInput = z.infer<typeof uploadPdfInputSchema>;

// 返回值的類型
export interface UploadPdfResult {
  success: boolean;
  id: number;
  status: "completed" | "failed" | "pending";
  pageCount: number;
}

/**
 * 上傳 PDF 並自動解析
 */
export async function uploadPdfHandler(
  input: UploadPdfInput,
  userId: number
): Promise<UploadPdfResult> {
  console.log(`\n========== [uploadPdfHandler] START ==========`);
  console.log(`[uploadPdfHandler] User ID: ${userId}`);
  console.log(`[uploadPdfHandler] File: ${input.fileName}, Size: ${input.fileSize} bytes`);

  try {
    // 0. 檢查重複標題
    console.log(`[uploadPdfHandler] Checking for duplicate title: ${input.title}`);
    const existingPdfs = await db.getKnowledgeBasePdfs({});
    const duplicatePdf = existingPdfs.find(pdf => pdf.title === input.title);
    if (duplicatePdf) {
      console.log(`[uploadPdfHandler] Duplicate title found: ${input.title} (ID: ${duplicatePdf.id}), returning existing record.`);
      return { success: true, id: duplicatePdf.id, status: 'completed' as const, pageCount: duplicatePdf.pageCount || 0, isDuplicate: true };
    }
    console.log(`[uploadPdfHandler] No duplicate title found, proceeding...`);

    // 1. 處理 PDF（如果有）
    let pdfBuffer: Buffer | null = null;
    let fileUrl = "";
    let originalPdfUrl: string | undefined;
    let originalPdfKey: string | undefined;
    let pageCount = 0;
    let extractedContent = "";

    if (input.fileBuffer && input.fileBuffer.length > 0) {
      // 有檔案 buffer
      let rawBuffer = Buffer.from(input.fileBuffer, "base64");
      console.log(`[uploadPdfHandler] Buffer decoded: ${rawBuffer.length} bytes`);

      // 偵測是否為 Word 檔案，若是則先轉 PDF
      const isWord = input.fileName.toLowerCase().endsWith('.doc') || input.fileName.toLowerCase().endsWith('.docx');
      if (isWord) {
        console.log(`[uploadPdfHandler] Word 檔案偵測到，開始 LibreOffice 轉換...`);
        try {
          rawBuffer = await convertWordBufferToPdf(rawBuffer, input.fileName);
          console.log(`[uploadPdfHandler] Word 轉 PDF 成功，PDF 大小: ${rawBuffer.length} bytes`);
        } catch (wordErr: any) {
          console.error(`[uploadPdfHandler] Word 轉 PDF 失敗:`, wordErr.message);
          throw new Error(`Word 轉 PDF 失敗: ${wordErr.message}`);
        }
      }
      pdfBuffer = rawBuffer;

      // 2. 上傳到 S3（Word 已轉為 PDF，統一以 .pdf 存儲）
      console.log(`[uploadPdfHandler] Uploading to S3...`);
      const pdfFileKey = isWord ? input.fileKey.replace(/\.(docx?|doc)$/i, '.pdf') : input.fileKey;
      const { url } = await storagePut(pdfFileKey, pdfBuffer, "application/pdf");
      fileUrl = url;
      console.log(`[uploadPdfHandler] S3 upload completed: ${fileUrl}`);

      // 3. 上傳原始 PDF（如果需要）
      if (input.keepOriginalPdf) {
        const key = `knowledge-base/original/${Date.now()}-${input.fileName}`;
        const { url } = await storagePut(key, pdfBuffer, "application/pdf");
        originalPdfUrl = url;
        originalPdfKey = key;
        console.log(`[uploadPdfHandler] Original PDF uploaded: ${originalPdfUrl}`);
      }

      // 4. 解析 PDF
      console.log(`[uploadPdfHandler] Parsing PDF...`);
      try {
        const parseResult = await parsePdf(pdfBuffer);
        pageCount = parseResult.pageCount;
        extractedContent = parseResult.extractedContent;
        console.log(`[uploadPdfHandler] Parse SUCCESS: ${pageCount} pages, ${extractedContent.length} chars`);
      } catch (error) {
        console.error(`[uploadPdfHandler] Parse FAILED:`, error);
      }
    } else {
      // 沒有 PDF buffer，使用傳入的 fileUrl（例如從智能題庫匯入時直接帶入原始 URL）
      console.log(`[uploadPdfHandler] No PDF buffer provided, using input.fileUrl: ${input.fileUrl}`);
      fileUrl = input.fileUrl || '';
      pageCount = 0;
    }

    // 5. 自動提取考試資訊（如果啟用）
    let finalTitle = input.title;
    let finalCategory = input.category;
    let finalSubject = input.subject;
    let finalDescription = input.description;
    let extractedExamInfo: any = null;
    
    if (input.autoExtractInfo && extractedContent && extractedContent.length > 50) {
      console.log(`[uploadPdfHandler] Auto-extracting exam info...`);
      try {
        const examInfo = await extractExamInfo(extractedContent);
        extractedExamInfo = examInfo;
        
        // 自動組合標題和分類
        if (examInfo.confidence === 'high' || examInfo.confidence === 'medium') {
          finalTitle = composeTitle(examInfo);
          finalCategory = composeCategory(examInfo);
          finalSubject = examInfo.subject !== '未知' ? examInfo.subject : input.subject;
          
          // 將考試資訊儲存到 description 欄位（JSON 格式）
          finalDescription = JSON.stringify({
            examName: examInfo.examName,
            department: examInfo.department,
            subject: examInfo.subject,
            confidence: examInfo.confidence,
            extractedAt: new Date().toISOString(),
          });
          
          console.log(`[uploadPdfHandler] Exam info extracted (confidence: ${examInfo.confidence}):`);
          console.log(`  - Title: ${finalTitle}`);
          console.log(`  - Category: ${finalCategory}`);
          console.log(`  - Subject: ${finalSubject}`);
        } else {
          console.log(`[uploadPdfHandler] Exam info confidence too low (${examInfo.confidence}), using manual input`);
        }
      } catch (error) {
        console.error(`[uploadPdfHandler] Auto-extraction failed:`, error);
        // 繼續使用手動輸入的資訊
      }
    } else if (input.examCode && input.subjectCode) {
      console.log(`[uploadPdfHandler] Found exam code: ${input.examCode}, subject code: ${input.subjectCode}`);
      // 未來可以在這裡查詢考選部資料庫，獲取完整的考試名稱和科目名稱
      // 目前先使用檔名作為 title
      finalTitle = `${input.examCode}_${input.subjectCode}`;
      finalCategory = "exam";
    }
    
    // 6. 保存到資料庫
    console.log(`[uploadPdfHandler] Saving to database...`);
    const status: "completed" | "failed" | "pending" = input.jsonContent ? "completed" : (extractedContent ? "completed" : "pending");
    const result = await db.createKnowledgeBasePdf({
      title: finalTitle,
      type: input.pdfType === "exam" ? "exam" : "knowledge", // PDF 類型：exam 或 knowledge
      pdfType: input.pdfType, // PDF 細分類型：exam/answer/book/handout
      source: input.source, // 來源
      sourceCategory: input.sourceCategory, // 來源分類
      category: finalCategory,
      subject: finalSubject,
      description: finalDescription,
      tags: input.tags, // 標籤（JSON 字串）
      fileName: input.fileName,
      fileUrl,
      fileKey: input.fileKey,
      originalPdfUrl,
      originalPdfKey,
      fileSize: input.fileSize,
      pageCount,
      extractedContent,
      status,
      uploadedBy: userId,
      relatedExamPdfId: input.relatedExamPdfId, // 關聯的試卷 ID
    });

    // 7. 返回結果
    const returnValue: UploadPdfResult = {
      success: true,
      id: result.insertId,
      status,
      pageCount,
    };

    console.log(`[uploadPdfHandler] SUCCESS! Returning:`, JSON.stringify(returnValue));
    console.log(`========== [uploadPdfHandler] END ==========\n`);

    return returnValue;
  } catch (error) {
    console.error(`[uploadPdfHandler] ERROR:`, error);
    console.log(`========== [uploadPdfHandler] END (ERROR) ==========\n`);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
