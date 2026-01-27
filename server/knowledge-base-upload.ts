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

// 輸入參數的 Zod schema
export const uploadPdfInputSchema = z.object({
  title: z.string(),
  pdfType: z.enum(["exam", "book", "handout"]).default("exam"), // PDF 類型
  hasQuestions: z.boolean().default(false), // 是否包含考題（用於電子書/講義）
  source: z.enum(["manual_upload_exam", "exam_gov_crawler", "school_crawler", "manual_upload_knowledge", "mocat_knowledge", "mocat_judgment", "higher_edu", "ebook", "lecture_notes"]).default("manual_upload_exam"), // 來源
  sourceCategory: z.string().optional(), // 來源分類
  category: z.string(),
  subject: z.string().optional(),
  description: z.string().optional(),
  examCode: z.string().optional(), // 考試代碼（從檔名解析）
  subjectCode: z.string().optional(), // 科目代碼（從檔名解析）
  fileName: z.string(),
  fileUrl: z.string(),
  fileKey: z.string(),
  fileSize: z.number(),
  fileBuffer: z.string(), // Base64 encoded
  keepOriginalPdf: z.boolean().optional().default(true),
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
    // 1. 解碼 Base64
    const pdfBuffer = Buffer.from(input.fileBuffer, "base64");
    console.log(`[uploadPdfHandler] Buffer decoded: ${pdfBuffer.length} bytes`);

    // 2. 上傳到 S3
    console.log(`[uploadPdfHandler] Uploading to S3...`);
    const { url: fileUrl } = await storagePut(input.fileKey, pdfBuffer, "application/pdf");
    console.log(`[uploadPdfHandler] S3 upload completed: ${fileUrl}`);

    // 3. 上傳原始 PDF（如果需要）
    let originalPdfUrl: string | undefined;
    let originalPdfKey: string | undefined;
    if (input.keepOriginalPdf) {
      const key = `knowledge-base/original/${Date.now()}-${input.fileName}`;
      const { url } = await storagePut(key, pdfBuffer, "application/pdf");
      originalPdfUrl = url;
      originalPdfKey = key;
      console.log(`[uploadPdfHandler] Original PDF uploaded: ${originalPdfUrl}`);
    }

    // 4. 解析 PDF
    console.log(`[uploadPdfHandler] Parsing PDF...`);
    let pageCount = 0;
    let extractedContent = "";
    let status: "completed" | "failed" | "pending" = "pending";

    try {
      const parseResult = await parsePdf(pdfBuffer);
      pageCount = parseResult.pageCount;
      extractedContent = parseResult.extractedContent;
      status = "completed";
      console.log(`[uploadPdfHandler] Parse SUCCESS: ${pageCount} pages, ${extractedContent.length} chars`);
    } catch (error) {
      console.error(`[uploadPdfHandler] Parse FAILED:`, error);
      status = "failed";
    }

    // 5. 處理 examCode 和 subjectCode（如果有）
    let finalTitle = input.title;
    let finalCategory = input.category;
    let finalSubject = input.subject;
    
    if (input.examCode && input.subjectCode) {
      console.log(`[uploadPdfHandler] Found exam code: ${input.examCode}, subject code: ${input.subjectCode}`);
      // 未來可以在這裡查詢考選部資料庫，獲取完整的考試名稱和科目名稱
      // 目前先使用檔名作為 title
      finalTitle = `${input.examCode}_${input.subjectCode}`;
      finalCategory = "exam";
    }
    
    // 6. 保存到資料庫
    console.log(`[uploadPdfHandler] Saving to database...`);
    const result = await db.createKnowledgeBasePdf({
      title: finalTitle,
      type: input.pdfType === "exam" ? "exam" : "knowledge", // PDF 類型：exam 或 knowledge
      source: input.source, // 來源
      sourceCategory: input.sourceCategory, // 來源分類
      category: finalCategory,
      subject: finalSubject,
      description: input.description,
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
