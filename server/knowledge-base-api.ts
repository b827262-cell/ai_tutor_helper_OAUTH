/**
 * 知識庫 API 端點
 * 支援本地端 GUI 上傳和管理知識庫內容
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import * as db from "./db";
import type { InsertKnowledgeBasePdf, InsertKnowledgeBasePage } from "../drizzle/schema";

// ==================== 輸入參數 Schema ====================

/**
 * 上傳知識庫內容的輸入參數
 */
export const uploadKnowledgeInputSchema = z.object({
  // 基本資訊
  title: z.string().min(1, "標題不能為空"),
  type: z.enum(["exam", "knowledge"]).default("knowledge"),
  source: z.string().default("manual_upload_knowledge"),
  category: z.string().min(1, "分類不能為空"),
  subject: z.string().optional(),
  
  // 檔案資訊
  fileName: z.string().min(1, "檔案名稱不能為空"),
  fileUrl: z.string().optional(), // 如果已上傳到 S3
  fileKey: z.string().optional(), // S3 key
  
  // 內容
  extractedContent: z.string().min(1, "內容不能為空"),
  pageCount: z.number().int().positive().default(1),
  
  // 上傳來源和元數據
  uploadSource: z.enum(["local_gui", "web", "api"]).default("local_gui"),
  uploadMetadata: z.object({
    clientVersion: z.string().optional(),
    ocrEngine: z.string().optional(),
    ocrFormat: z.string().optional(),
    processingTime: z.number().optional(),
    originalFilePath: z.string().optional(),
  }).optional(),
  
  // 分頁內容（可選）
  pages: z.array(z.object({
    pageNumber: z.number().int().positive(),
    pageContent: z.string(),
    characterCount: z.number().int().nonnegative().optional(),
  })).optional(),
  
  // 向量索引元數據（可選）
  vectorIndexMetadata: z.object({
    chunkCount: z.number().int().positive().optional(),
    embeddingModel: z.string().optional(),
    indexedAt: z.string().optional(),
  }).optional(),
});

export type UploadKnowledgeInput = z.infer<typeof uploadKnowledgeInputSchema>;

/**
 * 列出知識庫項目的輸入參數
 */
export const listKnowledgeInputSchema = z.object({
  type: z.enum(["exam", "knowledge"]).optional(),
  category: z.string().optional(),
  source: z.string().optional(),
  uploadSource: z.enum(["local_gui", "web", "api"]).optional(),
  limit: z.number().int().positive().max(100).default(50),
  offset: z.number().int().nonnegative().default(0),
});

export type ListKnowledgeInput = z.infer<typeof listKnowledgeInputSchema>;

/**
 * 取得單一知識庫項目的輸入參數
 */
export const getKnowledgeByIdInputSchema = z.object({
  id: z.number().int().positive(),
  includePages: z.boolean().default(false),
});

export type GetKnowledgeByIdInput = z.infer<typeof getKnowledgeByIdInputSchema>;

/**
 * 刪除知識庫項目的輸入參數
 */
export const deleteKnowledgeInputSchema = z.object({
  id: z.number().int().positive(),
});

export type DeleteKnowledgeInput = z.infer<typeof deleteKnowledgeInputSchema>;

/**
 * 搜尋知識庫的輸入參數
 */
export const searchKnowledgeInputSchema = z.object({
  keyword: z.string().min(1, "搜尋關鍵字不能為空"),
  type: z.enum(["exam", "knowledge"]).optional(),
  category: z.string().optional(),
  limit: z.number().int().positive().max(50).default(20),
});

export type SearchKnowledgeInput = z.infer<typeof searchKnowledgeInputSchema>;

// ==================== API 處理函數 ====================

/**
 * 上傳知識庫內容
 */
export async function uploadKnowledgeHandler(
  input: UploadKnowledgeInput,
  userId: number
): Promise<{ success: boolean; pdfId: number; message: string }> {
  console.log(`\n========== [uploadKnowledgeHandler] START ==========`);
  console.log(`[uploadKnowledgeHandler] User ID: ${userId}`);
  console.log(`[uploadKnowledgeHandler] Title: ${input.title}`);
  console.log(`[uploadKnowledgeHandler] Type: ${input.type}`);
  console.log(`[uploadKnowledgeHandler] Upload Source: ${input.uploadSource}`);

  try {
    // 準備 PDF 資料
    const pdfData: InsertKnowledgeBasePdf = {
      title: input.title,
      type: input.type,
      source: input.source,
      category: input.category,
      subject: input.subject || null,
      fileName: input.fileName,
      fileUrl: input.fileUrl || "", // 如果沒有 URL，使用空字串
      fileKey: input.fileKey || "", // 如果沒有 key，使用空字串
      fileSize: Buffer.from(input.extractedContent).length,
      pageCount: input.pageCount,
      extractedContent: input.extractedContent,
      status: "completed",
      uploadedBy: userId,
      
      // 新增欄位：上傳來源和元數據
      uploadSource: input.uploadSource,
      uploadMetadata: input.uploadMetadata ? JSON.stringify(input.uploadMetadata) : null,
      
      // 向量索引資訊
      hasVectorIndex: input.vectorIndexMetadata ? 1 : 0,
      vectorIndexMetadata: input.vectorIndexMetadata ? JSON.stringify(input.vectorIndexMetadata) : null,
    };

    // 插入 PDF 記錄
    console.log(`[uploadKnowledgeHandler] Inserting PDF record...`);
    const result = await db.createKnowledgeBasePdf(pdfData);
    const pdfId = result.insertId;
    console.log(`[uploadKnowledgeHandler] PDF inserted with ID: ${pdfId}`);

    // 如果有分頁內容，插入分頁記錄
    if (input.pages && input.pages.length > 0) {
      console.log(`[uploadKnowledgeHandler] Inserting ${input.pages.length} page records...`);
      
      const pageData: InsertKnowledgeBasePage[] = input.pages.map(page => ({
        pdfId: pdfId,
        pageNumber: page.pageNumber,
        pageContent: page.pageContent,
        characterCount: page.characterCount || page.pageContent.length,
      }));

      await db.createKnowledgeBasePages(pageData);
      console.log(`[uploadKnowledgeHandler] Pages inserted successfully`);
    }

    console.log(`[uploadKnowledgeHandler] SUCCESS`);
    console.log(`========== [uploadKnowledgeHandler] END ==========\n`);

    return {
      success: true,
      pdfId: pdfId,
      message: "知識庫內容上傳成功"
    };

  } catch (error) {
    console.error(`[uploadKnowledgeHandler] ERROR:`, error);
    console.log(`========== [uploadKnowledgeHandler] END (ERROR) ==========\n`);
    
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `上傳失敗: ${error instanceof Error ? error.message : "未知錯誤"}`,
    });
  }
}

/**
 * 列出知識庫項目
 */
export async function listKnowledgeHandler(
  input: ListKnowledgeInput
): Promise<{
  success: boolean;
  items: Array<{
    id: number;
    title: string;
    type: string;
    category: string;
    subject: string | null;
    fileName: string;
    pageCount: number;
    status: string;
    uploadSource: string;
    createdAt: Date;
  }>;
  total: number;
}> {
  console.log(`\n========== [listKnowledgeHandler] START ==========`);
  console.log(`[listKnowledgeHandler] Filters:`, input);

  try {
    // 取得知識庫列表
    const items = await db.getKnowledgeBasePdfs({
      type: input.type,
      category: input.category
    });

    // 過濾上傳來源（如果指定）
    let filteredItems = items;
    if (input.uploadSource) {
      filteredItems = items.filter(item => 
        (item as any).uploadSource === input.uploadSource
      );
    }

    // 過濾來源（如果指定）
    if (input.source) {
      filteredItems = filteredItems.filter(item => 
        item.source === input.source
      );
    }

    // 分頁
    const total = filteredItems.length;
    const paginatedItems = filteredItems.slice(
      input.offset,
      input.offset + input.limit
    );

    // 格式化結果
    const formattedItems = paginatedItems.map(item => ({
      id: item.id,
      title: item.title,
      type: item.type,
      category: item.category,
      subject: item.subject,
      fileName: item.fileName,
      pageCount: item.pageCount || 0,
      status: item.status,
      uploadSource: (item as any).uploadSource || "unknown",
      createdAt: item.createdAt,
    }));

    console.log(`[listKnowledgeHandler] Found ${total} items, returning ${formattedItems.length}`);
    console.log(`========== [listKnowledgeHandler] END ==========\n`);

    return {
      success: true,
      items: formattedItems,
      total: total,
    };

  } catch (error) {
    console.error(`[listKnowledgeHandler] ERROR:`, error);
    console.log(`========== [listKnowledgeHandler] END (ERROR) ==========\n`);
    
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `查詢失敗: ${error instanceof Error ? error.message : "未知錯誤"}`,
    });
  }
}

/**
 * 取得單一知識庫項目
 */
export async function getKnowledgeByIdHandler(
  input: GetKnowledgeByIdInput
): Promise<{
  success: boolean;
  item: {
    id: number;
    title: string;
    type: string;
    source: string;
    category: string;
    subject: string | null;
    fileName: string;
    fileUrl: string;
    extractedContent: string;
    pageCount: number;
    status: string;
    uploadSource: string;
    uploadMetadata: any;
    vectorIndexMetadata: any;
    createdAt: Date;
    updatedAt: Date;
    pages?: Array<{
      pageNumber: number;
      pageContent: string;
      characterCount: number;
    }>;
  };
}> {
  console.log(`\n========== [getKnowledgeByIdHandler] START ==========`);
  console.log(`[getKnowledgeByIdHandler] ID: ${input.id}`);

  try {
    // 取得 PDF 記錄
    const pdf = await db.getKnowledgeBasePdfById(input.id);

    if (!pdf) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "找不到指定的知識庫項目",
      });
    }

    // 準備結果
    const result: any = {
      id: pdf.id,
      title: pdf.title,
      type: pdf.type,
      source: pdf.source,
      category: pdf.category,
      subject: pdf.subject,
      fileName: pdf.fileName,
      fileUrl: pdf.fileUrl,
      extractedContent: pdf.extractedContent || "",
      pageCount: pdf.pageCount || 0,
      status: pdf.status,
      uploadSource: (pdf as any).uploadSource || "unknown",
      uploadMetadata: (pdf as any).uploadMetadata ? JSON.parse((pdf as any).uploadMetadata) : null,
      vectorIndexMetadata: (pdf as any).vectorIndexMetadata ? JSON.parse((pdf as any).vectorIndexMetadata) : null,
      createdAt: pdf.createdAt,
      updatedAt: pdf.updatedAt,
    };

    // 如果需要包含分頁內容
    if (input.includePages) {
      console.log(`[getKnowledgeByIdHandler] Loading pages...`);
      const pages = await db.getKnowledgeBasePagesByPdfId(input.id);
      
      result.pages = pages.map(page => ({
        pageNumber: page.pageNumber,
        pageContent: page.pageContent || "",
        characterCount: page.characterCount || 0,
      }));
      
      console.log(`[getKnowledgeByIdHandler] Loaded ${result.pages.length} pages`);
    }

    console.log(`[getKnowledgeByIdHandler] SUCCESS`);
    console.log(`========== [getKnowledgeByIdHandler] END ==========\n`);

    return {
      success: true,
      item: result,
    };

  } catch (error) {
    console.error(`[getKnowledgeByIdHandler] ERROR:`, error);
    console.log(`========== [getKnowledgeByIdHandler] END (ERROR) ==========\n`);
    
    if (error instanceof TRPCError) {
      throw error;
    }
    
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `查詢失敗: ${error instanceof Error ? error.message : "未知錯誤"}`,
    });
  }
}

/**
 * 刪除知識庫項目
 */
export async function deleteKnowledgeHandler(
  input: DeleteKnowledgeInput,
  userId: number
): Promise<{ success: boolean; message: string }> {
  console.log(`\n========== [deleteKnowledgeHandler] START ==========`);
  console.log(`[deleteKnowledgeHandler] ID: ${input.id}, User ID: ${userId}`);

  try {
    // 檢查項目是否存在
    const pdf = await db.getKnowledgeBasePdfById(input.id);

    if (!pdf) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "找不到指定的知識庫項目",
      });
    }

    // 檢查權限（只有上傳者或管理員可以刪除）
    // TODO: 實作角色檢查
    // if (pdf.uploadedBy !== userId && !isAdmin(userId)) {
    //   throw new TRPCError({
    //     code: "FORBIDDEN",
    //     message: "您沒有權限刪除此項目",
    //   });
    // }

    // 刪除 PDF 記錄（會自動刪除關聯的分頁記錄，如果有設定 CASCADE）
    await db.deleteKnowledgeBasePdf(input.id);

    console.log(`[deleteKnowledgeHandler] SUCCESS`);
    console.log(`========== [deleteKnowledgeHandler] END ==========\n`);

    return {
      success: true,
      message: "知識庫項目已刪除",
    };

  } catch (error) {
    console.error(`[deleteKnowledgeHandler] ERROR:`, error);
    console.log(`========== [deleteKnowledgeHandler] END (ERROR) ==========\n`);
    
    if (error instanceof TRPCError) {
      throw error;
    }
    
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `刪除失敗: ${error instanceof Error ? error.message : "未知錯誤"}`,
    });
  }
}

/**
 * 搜尋知識庫
 */
export async function searchKnowledgeHandler(
  input: SearchKnowledgeInput
): Promise<{
  success: boolean;
  results: Array<{
    id: number;
    title: string;
    type: string;
    category: string;
    fileName: string;
    excerpt: string;
    relevance: number;
  }>;
  total: number;
}> {
  console.log(`\n========== [searchKnowledgeHandler] START ==========`);
  console.log(`[searchKnowledgeHandler] Keyword: ${input.keyword}`);

  try {
    // 搜尋知識庫
    const results = await db.searchKnowledgeBasePdfs(input.keyword);

    // 過濾類型（如果指定）
    let filteredResults = results;
    if (input.type) {
      filteredResults = results.filter(item => item.type === input.type);
    }

    // 過濾分類（如果指定）
    if (input.category) {
      filteredResults = filteredResults.filter(item => item.category === input.category);
    }

    // 限制結果數量
    const limitedResults = filteredResults.slice(0, input.limit);

    // 格式化結果
    const formattedResults = limitedResults.map(item => {
      // 提取摘錄（包含關鍵字的片段）
      const content = item.extractedContent || "";
      const keywordIndex = content.toLowerCase().indexOf(input.keyword.toLowerCase());
      let excerpt = "";
      
      if (keywordIndex !== -1) {
        const start = Math.max(0, keywordIndex - 50);
        const end = Math.min(content.length, keywordIndex + input.keyword.length + 50);
        excerpt = "..." + content.substring(start, end) + "...";
      } else {
        excerpt = content.substring(0, 100) + "...";
      }

      return {
        id: item.id,
        title: item.title,
        type: item.type,
        category: item.category,
        fileName: item.fileName,
        excerpt: excerpt,
        relevance: 1.0, // TODO: 實作相關性評分
      };
    });

    console.log(`[searchKnowledgeHandler] Found ${filteredResults.length} results`);
    console.log(`========== [searchKnowledgeHandler] END ==========\n`);

    return {
      success: true,
      results: formattedResults,
      total: filteredResults.length,
    };

  } catch (error) {
    console.error(`[searchKnowledgeHandler] ERROR:`, error);
    console.log(`========== [searchKnowledgeHandler] END (ERROR) ==========\n`);
    
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `搜尋失敗: ${error instanceof Error ? error.message : "未知錯誤"}`,
    });
  }
}
