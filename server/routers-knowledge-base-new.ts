// 全新的 PDF 上傳 API（簡潔版）
import { z } from "zod";
import { protectedProcedure } from "./_core/trpc";
import { storagePut } from "./storage";
import { parsePdf } from "./pdfParser";
import * as db from "./db";

export const uploadPdfNew = protectedProcedure
  .input(
    z.object({
      title: z.string(),
      category: z.string(),
      subject: z.string().optional(),
      description: z.string().optional(),
      fileName: z.string(),
      fileKey: z.string(),
      fileSize: z.number(),
      fileBuffer: z.string(), // Base64 encoded
      keepOriginalPdf: z.boolean().optional().default(true),
    })
  )
  .mutation(async ({ ctx, input }) => {
    console.log(`\n========== [uploadPdf-NEW] START ==========`);
    console.log(`[uploadPdf-NEW] User: ${ctx.user.name} (${ctx.user.email})`);
    console.log(`[uploadPdf-NEW] File: ${input.fileName}, Size: ${input.fileSize} bytes`);

    // 1. 檢查權限
    if (ctx.user.role !== "admin") {
      throw new Error("Only admin can upload PDF");
    }

    // 2. 解碼 Base64
    const pdfBuffer = Buffer.from(input.fileBuffer, "base64");
    console.log(`[uploadPdf-NEW] Buffer decoded: ${pdfBuffer.length} bytes`);

    // 3. 上傳到 S3
    console.log(`[uploadPdf-NEW] Uploading to S3...`);
    const { url: fileUrl } = await storagePut(input.fileKey, pdfBuffer, "application/pdf");
    console.log(`[uploadPdf-NEW] S3 upload completed: ${fileUrl}`);

    // 4. 上傳原始 PDF（如果需要）
    let originalPdfUrl: string | undefined;
    let originalPdfKey: string | undefined;
    if (input.keepOriginalPdf) {
      originalPdfKey = `knowledge-base/original/${Date.now()}-${input.fileName}`;
      const { url } = await storagePut(originalPdfKey, pdfBuffer, "application/pdf");
      originalPdfUrl = url;
      console.log(`[uploadPdf-NEW] Original PDF uploaded: ${originalPdfUrl}`);
    }

    // 5. 解析 PDF
    console.log(`[uploadPdf-NEW] Parsing PDF...`);
    let pageCount = 0;
    let extractedContent = "";
    let status: "completed" | "failed" | "pending" = "pending";

    try {
      const parseResult = await parsePdf(pdfBuffer);
      pageCount = parseResult.pageCount;
      extractedContent = parseResult.extractedContent;
      status = "completed";
      console.log(`[uploadPdf-NEW] Parse SUCCESS: ${pageCount} pages, ${extractedContent.length} chars`);
    } catch (error) {
      console.error(`[uploadPdf-NEW] Parse FAILED:`, error);
      status = "failed";
    }

    // 6. 保存到資料庫
    console.log(`[uploadPdf-NEW] Saving to database...`);
    const result = await db.createKnowledgeBasePdf({
      title: input.title,
      category: input.category,
      subject: input.subject,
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
      uploadedBy: ctx.user.id,
    });

    // 7. 返回結果
    const returnValue = {
      success: true,
      id: result.insertId,
      status,
      pageCount,
    };

    console.log(`[uploadPdf-NEW] SUCCESS! Returning:`, JSON.stringify(returnValue));
    console.log(`========== [uploadPdf-NEW] END ==========\n`);

    return returnValue;
  });
