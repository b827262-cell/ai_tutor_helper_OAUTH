import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { requirePermission } from "../permissions";
import { storagePut } from "../storage";
import * as crypto from "crypto";
import { ibrainPackages, ibrainQuestions } from "../../drizzle/schema";
import { getDb } from "../db";
import { eq, desc } from "drizzle-orm";

/**
 * iBrain 資料包管理 Router
 * 
 * 功能：
 * - 上傳 .ibrain 資料包
 * - 解析資料包內容
 * - 儲存題目到資料庫
 * - 管理資料包列表
 */

// ==================== 輔助函數 ====================

/**
 * 計算檔案的 SHA-256 hash
 */
function calculateHash(content: Buffer | string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

/**
 * 解析 .ibrain 資料包
 * 
 * .ibrain 檔案格式：
 * - 可能是加密的 JSON
 * - 可能是純 JSON
 * 
 * 資料結構：
 * {
 *   "metadata": {
 *     "exam_name": "112年公務人員高等考試三級考試試題",
 *     "category": "土木工程",
 *     "subject": "結構學",
 *     "year": 112,
 *     "extracted_at": "2024-01-01T00:00:00Z",
 *     "version": "1.0"
 *   },
 *   "questions": [
 *     {
 *       "question": "題目內容",
 *       "options": ["A選項", "B選項", "C選項", "D選項"],
 *       "answer": "A",
 *       "explanation": "解析內容"
 *     }
 *   ]
 * }
 */
function parseIbrainPackage(content: Buffer): {
  metadata: {
    examName?: string;
    category?: string;
    subject?: string;
    year?: number;
    documentType?: string;
    extractedAt?: string;
    version?: string;
  };
  questions: Array<{
    question: string;
    options?: string[];
    answer?: string;
    explanation?: string;
    metadata?: Record<string, any>;
  }>;
} {
  try {
    // 嘗試直接解析為 JSON
    const jsonStr = content.toString("utf-8");
    const data = JSON.parse(jsonStr);
    
    // 驗證資料結構
    if (!data.metadata || !data.questions || !Array.isArray(data.questions)) {
      throw new Error("Invalid .ibrain package structure");
    }
    
    return {
      metadata: {
        examName: data.metadata.exam_name,
        category: data.metadata.category,
        subject: data.metadata.subject,
        year: data.metadata.year,
        documentType: data.metadata.document_type || "exam",
        extractedAt: data.metadata.extracted_at,
        version: data.metadata.version || "1.0",
      },
      questions: data.questions.map((q: any) => ({
        question: q.question,
        options: q.options,
        answer: q.answer,
        explanation: q.explanation,
        metadata: q.metadata,
      })),
    };
  } catch (error) {
    throw new Error(`Failed to parse .ibrain package: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}

/**
 * 判斷題目類型
 */
function determineQuestionType(question: {
  options?: string[];
  answer?: string;
}): "multiple_choice" | "essay" | "short_answer" {
  if (question.options && question.options.length > 0) {
    return "multiple_choice";
  }
  
  // 如果有答案但沒有選項，可能是簡答題或申論題
  // 這裡簡單判斷：答案較短為簡答題，較長為申論題
  if (question.answer) {
    return question.answer.length > 100 ? "essay" : "short_answer";
  }
  
  return "essay";
}

// ==================== tRPC Router ====================

export const ibrainPackageRouter = router({
  /**
   * 上傳 .ibrain 資料包
   */
  upload: protectedProcedure
    .input(
      z.object({
        fileName: z.string(),
        fileContent: z.string(), // Base64 編碼的檔案內容
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      requirePermission(ctx.user, "manage_knowledge_base");
      try {
        // 1. 解碼檔案內容
        const fileBuffer = Buffer.from(input.fileContent, "base64");
        
        // 2. 計算 hash（用於去重）
        const packageHash = calculateHash(fileBuffer);
        
        // 3. 檢查是否已經上傳過
        const db = await getDb();
        if (!db) throw new Error("資料庫不可用");
        
        const existingPackage = await db
          .select()
          .from(ibrainPackages)
          .where(eq(ibrainPackages.packageHash, packageHash))
          .limit(1);
        
        if (existingPackage.length > 0) {
          return {
            success: false,
            error: "此資料包已經上傳過",
            packageId: existingPackage[0].id,
          };
        }
        
        // 4. 上傳檔案到 S3
        const fileKey = `ibrain-packages/${ctx.user.id}/${Date.now()}-${input.fileName}`;
        const { url: fileUrl } = await storagePut(fileKey, fileBuffer, "application/octet-stream");
        
        // 5. 解析資料包
        const parsed = parseIbrainPackage(fileBuffer);
        
        // 6. 儲存資料包元數據
        const [insertedPackage] = await db
          .insert(ibrainPackages)
          .values({
            userId: ctx.user.id,
            fileName: input.fileName,
            fileUrl,
            fileKey,
            fileSize: fileBuffer.length,
            packageHash,
            metadata: parsed.metadata,
            status: "processing",
            totalQuestions: parsed.questions.length,
            pendingQuestions: parsed.questions.length,
          })
          .$returningId();
        
        const packageId = insertedPackage.id;
        
        // 7. 儲存題目
        const questionInserts = parsed.questions.map((q, index) => {
          const questionType = determineQuestionType(q);
          
          return {
            packageId,
            questionIndex: index,
            questionType,
            questionText: q.question,
            optionA: q.options?.[0] || null,
            optionB: q.options?.[1] || null,
            optionC: q.options?.[2] || null,
            optionD: q.options?.[3] || null,
            correctAnswer: q.answer || null,
            explanation: q.explanation || null,
            rawData: q,
            status: "pending" as const,
          };
        });
        
        await db.insert(ibrainQuestions).values(questionInserts);
        
        // 8. 更新資料包狀態
        await db
          .update(ibrainPackages)
          .set({
            status: "completed",
            processedAt: new Date(),
          })
          .where(eq(ibrainPackages.id, packageId));
        
        return {
          success: true,
          packageId,
          questionCount: parsed.questions.length,
          metadata: parsed.metadata,
        };
      } catch (error) {
        console.error("Failed to upload .ibrain package:", error);
        throw new Error(`上傳失敗：${error instanceof Error ? error.message : "未知錯誤"}`);
      }
    }),
  
  /**
   * 獲取資料包列表
   */
  list: protectedProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(100).default(20),
        offset: z.number().min(0).default(0),
        status: z.enum(["pending", "processing", "completed", "failed"]).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      // 檢查權限
      requirePermission(ctx.user, "view_knowledge_base");
      const db = await getDb();
      if (!db) throw new Error("資料庫不可用");
      
      let query = db.select().from(ibrainPackages).orderBy(desc(ibrainPackages.uploadedAt));
      
      if (input.status) {
        query = query.where(eq(ibrainPackages.status, input.status));
      }
      
      const packages = await query.limit(input.limit).offset(input.offset);
      
      return {
        packages,
        total: packages.length, // TODO: 實作總數查詢
      };
    }),
  
  /**
   * 獲取資料包詳情
   */
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      // 檢查權限
      requirePermission(ctx.user, "view_knowledge_base");
      const db = await getDb();
      if (!db) throw new Error("資料庫不可用");
      
      const [pkg] = await db
        .select()
        .from(ibrainPackages)
        .where(eq(ibrainPackages.id, input.id))
        .limit(1);
      
      if (!pkg) {
        throw new Error("資料包不存在");
      }
      
      // 獲取題目列表
      const questions = await db
        .select()
        .from(ibrainQuestions)
        .where(eq(ibrainQuestions.packageId, input.id))
        .orderBy(ibrainQuestions.questionIndex);
      
      return {
        package: pkg,
        questions,
      };
    }),
  
  /**
   * 刪除資料包
   */
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      requirePermission(ctx.user, "manage_knowledge_base");
      const db = await getDb();
      if (!db) throw new Error("資料庫不可用");
      
      // 刪除題目
      await db.delete(ibrainQuestions).where(eq(ibrainQuestions.packageId, input.id));
      
      // 刪除資料包
      await db.delete(ibrainPackages).where(eq(ibrainPackages.id, input.id));
      
      return { success: true };
    }),
  
  /**
   * 批次批准題目
   */
  approveQuestions: protectedProcedure
    .input(
      z.object({
        questionIds: z.array(z.number()),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      requirePermission(ctx.user, "manage_knowledge_base");
      const db = await getDb();
      if (!db) throw new Error("資料庫不可用");
      
      // 更新題目狀態
      for (const questionId of input.questionIds) {
        await db
          .update(ibrainQuestions)
          .set({
            status: "approved",
            reviewedBy: ctx.user.id,
            reviewedAt: new Date(),
          })
          .where(eq(ibrainQuestions.id, questionId));
      }
      
      // TODO: 更新資料包的統計數據
      
      return { success: true, count: input.questionIds.length };
    }),
  
  /**
   * 批次拒絕題目
   */
  rejectQuestions: protectedProcedure
    .input(
      z.object({
        questionIds: z.array(z.number()),
        reason: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      requirePermission(ctx.user, "manage_knowledge_base");
      const db = await getDb();
      if (!db) throw new Error("資料庫不可用");
      
      // 更新題目狀態
      for (const questionId of input.questionIds) {
        await db
          .update(ibrainQuestions)
          .set({
            status: "rejected",
            reviewedBy: ctx.user.id,
            reviewedAt: new Date(),
            reviewNote: input.reason || null,
          })
          .where(eq(ibrainQuestions.id, questionId));
      }
      
      // TODO: 更新資料包的統計數據
      
      return { success: true, count: input.questionIds.length };
    }),
});
