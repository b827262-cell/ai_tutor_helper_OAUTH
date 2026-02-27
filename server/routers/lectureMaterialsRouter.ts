import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { 
  subjects, 
  lectureTeachers, 
  lectureTeacherSubjects,
  teacherMaterials,
  materialContents 
} from "../../drizzle/schema";
import { eq, and, desc, like, inArray } from "drizzle-orm";
import { cleanContent, parseChapters, extractSummary } from "../utils/textParser";

// ==================== 類科管理 ====================

export const subjectRouter = router({
  // 獲取所有類科
  list: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const allSubjects = await db.select().from(subjects).orderBy(subjects.name);
    return allSubjects;
  }),

  // 創建類科
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1).max(100),
      description: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以創建類科' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 檢查類科是否已存在
      const existing = await db.select().from(subjects).where(eq(subjects.name, input.name)).limit(1);
      if (existing.length > 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '類科已存在' });
      }

      const [newSubject] = await db.insert(subjects).values({
        name: input.name,
        description: input.description || null,
      });

      return { success: true, id: newSubject.insertId };
    }),

  // 更新類科
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).max(100).optional(),
      description: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以更新類科' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.update(subjects).set({
        name: input.name,
        description: input.description,
      }).where(eq(subjects.id, input.id));

      return { success: true };
    }),

  // 刪除類科
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以刪除類科' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 檢查是否有講義使用此類科
      const materials = await db.select().from(teacherMaterials).where(eq(teacherMaterials.subjectId, input.id)).limit(1);
      if (materials.length > 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '此類科下有講義，無法刪除' });
      }

      await db.delete(subjects).where(eq(subjects.id, input.id));
      return { success: true };
    }),
});

// ==================== 講義老師管理 ====================

export const lectureTeacherRouter = router({
  // 獲取所有老師
  list: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const teachers = await db.select().from(lectureTeachers).orderBy(lectureTeachers.name);
    
    // 獲取每個老師的類科
    const teachersWithSubjects = await Promise.all(teachers.map(async (teacher) => {
      const teacherSubjectsData = await db
        .select({
          subjectId: lectureTeacherSubjects.subjectId,
          subjectName: subjects.name,
        })
        .from(lectureTeacherSubjects)
        .leftJoin(subjects, eq(lectureTeacherSubjects.subjectId, subjects.id))
        .where(eq(lectureTeacherSubjects.lectureTeacherId, teacher.id));

      return {
        ...teacher,
        subjects: teacherSubjectsData.map(ts => ({ id: ts.subjectId, name: ts.subjectName })),
      };
    }));

    return teachersWithSubjects;
  }),

  // 獲取單一老師
  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const [teacher] = await db.select().from(lectureTeachers).where(eq(lectureTeachers.id, input.id));
      if (!teacher) {
        throw new TRPCError({ code: 'NOT_FOUND', message: '找不到該老師' });
      }

      // 獲取老師的類科
      const teacherSubjectsData = await db
        .select({
          subjectId: lectureTeacherSubjects.subjectId,
          subjectName: subjects.name,
        })
        .from(lectureTeacherSubjects)
        .leftJoin(subjects, eq(lectureTeacherSubjects.subjectId, subjects.id))
        .where(eq(lectureTeacherSubjects.lectureTeacherId, teacher.id));

      return {
        ...teacher,
        subjects: teacherSubjectsData.map(ts => ({ id: ts.subjectId, name: ts.subjectName })),
      };
    }),

  // 創建老師
  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1).max(100),
      description: z.string().optional(),
      styleContent: z.string().optional(),
      subjectIds: z.array(z.number()).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以創建老師' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const [newTeacher] = await db.insert(lectureTeachers).values({
        name: input.name,
        description: input.description || null,
        styleContent: input.styleContent || null,
        isActive: 1,
      });

      const teacherId = newTeacher.insertId;

      // 關聯類科
      if (input.subjectIds && input.subjectIds.length > 0) {
        await db.insert(lectureTeacherSubjects).values(
          input.subjectIds.map(subjectId => ({
            lectureTeacherId: teacherId,
            subjectId,
          }))
        );
      }

      return { success: true, id: teacherId };
    }),

  // 更新老師
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).max(100).optional(),
      description: z.string().optional(),
      styleContent: z.string().optional(),
      isActive: z.number().optional(),
      subjectIds: z.array(z.number()).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以更新老師' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      await db.update(lectureTeachers).set({
        name: input.name,
        description: input.description,
        styleContent: input.styleContent,
        isActive: input.isActive,
      }).where(eq(lectureTeachers.id, input.id));

      // 更新類科關聯
      if (input.subjectIds !== undefined) {
        // 刪除舊的關聯
        await db.delete(lectureTeacherSubjects).where(eq(lectureTeacherSubjects.lectureTeacherId, input.id));
        
        // 添加新的關聯
        if (input.subjectIds.length > 0) {
          await db.insert(lectureTeacherSubjects).values(
            input.subjectIds.map(subjectId => ({
              lectureTeacherId: input.id,
              subjectId,
            }))
          );
        }
      }

      return { success: true };
    }),

  // 刪除老師
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以刪除老師' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 檢查是否有講義
      const materials = await db.select().from(teacherMaterials).where(eq(teacherMaterials.lectureTeacherId, input.id)).limit(1);
      if (materials.length > 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '此老師下有講義，無法刪除' });
      }

      // 刪除類科關聯
      await db.delete(lectureTeacherSubjects).where(eq(lectureTeacherSubjects.lectureTeacherId, input.id));
      
      // 刪除老師
      await db.delete(lectureTeachers).where(eq(lectureTeachers.id, input.id));
      
      return { success: true };
    }),
});

// ==================== 講義管理 ====================

export const teacherMaterialRouter = router({
  // 獲取講義列表
  list: publicProcedure
    .input(z.object({
      teacherId: z.number().optional(),
      subjectId: z.number().optional(),
      isActive: z.number().optional(),
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      let query = db
        .select({
          id: teacherMaterials.id,
          title: teacherMaterials.title,
          description: teacherMaterials.description,
          fileName: teacherMaterials.fileName,
          totalChunks: teacherMaterials.totalChunks,
          isProcessed: teacherMaterials.isProcessed,
          isActive: teacherMaterials.isActive,
          createdAt: teacherMaterials.createdAt,
          teacherId: teacherMaterials.lectureTeacherId,
          teacherName: lectureTeachers.name,
          subjectId: teacherMaterials.subjectId,
          subjectName: subjects.name,
        })
        .from(teacherMaterials)
        .leftJoin(lectureTeachers, eq(teacherMaterials.lectureTeacherId, lectureTeachers.id))
        .leftJoin(subjects, eq(teacherMaterials.subjectId, subjects.id))
        .orderBy(desc(teacherMaterials.createdAt));

      const materials = await query;
      
      // 過濾
      let filtered = materials;
      if (input?.teacherId) {
        filtered = filtered.filter(m => m.teacherId === input.teacherId);
      }
      if (input?.subjectId) {
        filtered = filtered.filter(m => m.subjectId === input.subjectId);
      }
      if (input?.isActive !== undefined) {
        filtered = filtered.filter(m => m.isActive === input.isActive);
      }

      return filtered;
    }),

  // 批次上傳講義（TXT 檔案）
  batchUpload: protectedProcedure
    .input(z.object({
      teacherId: z.number(),
      subjectId: z.number(),
      materials: z.array(z.object({
        title: z.string(),
        content: z.string(), // TXT 內容（UTF-8 編碼）
        fileName: z.string(),
      })),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以上傳講義' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const results = [];

      for (const material of input.materials) {
        // 1. 清理內容（移除版權聲明、重複頁首等）
        const cleanedContent = cleanContent(material.content);
        
        // 2. 解析章節結構
        const allChapters = parseChapters(cleanedContent);
        
        // 3. 過濾掉空內容的章節
        const chapters = allChapters.filter(chapter => chapter.content.trim().length > 0);
        
        // 創建講義記錄
        const [newMaterial] = await db.insert(teacherMaterials).values({
          lectureTeacherId: input.teacherId,
          subjectId: input.subjectId,
          title: material.title,
          fileName: material.fileName,
          totalChunks: chapters.length,
          isProcessed: 0,
          isActive: 1,
        });

        const materialId = newMaterial.insertId;

        // 4. 儲存章節內容
        for (let i = 0; i < chapters.length; i++) {
          const chapter = chapters[i];
          await db.insert(materialContents).values({
            materialId,
            chunkIndex: i,
            chapterTitle: chapter.title,
            chapterLevel: chapter.level, // 章節層級：1=主章節, 2=子章節, 3=小節
            content: chapter.content,
            wordCount: chapter.content.length,
          });
        }

        // 5. 更新講義狀態
        await db.update(teacherMaterials).set({
          isProcessed: 1,
        }).where(eq(teacherMaterials.id, materialId));

        results.push({ 
          id: materialId, 
          title: material.title, 
          chunks: chapters.length,
          chapters: chapters.map(c => ({ level: c.level, title: c.title, wordCount: c.content.length }))
        });
      }

      return { success: true, results };
    }),

  // 更新講義標題
  updateTitle: protectedProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).max(255),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以更新講義' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      await db.update(teacherMaterials)
        .set({ title: input.title })
        .where(eq(teacherMaterials.id, input.id));
      
      return { success: true };
    }),

  // 刪除講義
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以刪除講義' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 刪除講義內容
      await db.delete(materialContents).where(eq(materialContents.materialId, input.id));
      
      // 刪除講義
      await db.delete(teacherMaterials).where(eq(teacherMaterials.id, input.id));
      
      return { success: true };
    }),

  // 搜尋講義內容
  search: publicProcedure
    .input(z.object({
      query: z.string(),
      teacherId: z.number().optional(),
      subjectId: z.number().optional(),
      limit: z.number().default(10),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 獲取符合條件的講義
      let materialsQuery = db.select().from(teacherMaterials).where(eq(teacherMaterials.isActive, 1));
      
      const materials = await materialsQuery;
      
      let filtered = materials;
      if (input.teacherId) {
        filtered = filtered.filter(m => m.lectureTeacherId === input.teacherId);
      }
      if (input.subjectId) {
        filtered = filtered.filter(m => m.subjectId === input.subjectId);
      }

      const materialIds = filtered.map(m => m.id);
      
      if (materialIds.length === 0) {
        return [];
      }

      // 搜尋內容（簡單的關鍵詞匹配）
      const contents = await db
        .select()
        .from(materialContents)
        .where(inArray(materialContents.materialId, materialIds));

      // 過濾包含關鍵詞的內容
      const keywords = input.query.toLowerCase().split(' ').filter(k => k.length > 0);
      const matchedContents = contents.filter(content => {
        const contentLower = content.content.toLowerCase();
        return keywords.some(keyword => contentLower.includes(keyword));
      });

      // 計算相關性分數（簡單的關鍵詞匹配次數）
      const scored = matchedContents.map(content => {
        const contentLower = content.content.toLowerCase();
        const score = keywords.reduce((sum, keyword) => {
          const matches = (contentLower.match(new RegExp(keyword, 'g')) || []).length;
          return sum + matches;
        }, 0);
        return { ...content, score };
      });

      // 排序並限制數量
      const sorted = scored.sort((a, b) => b.score - a.score).slice(0, input.limit);

      // 獲取講義和老師資訊
      const results = await Promise.all(sorted.map(async (content) => {
        const material = materials.find(m => m.id === content.materialId);
        if (!material) return null;

        const teacher = await db.select().from(lectureTeachers).where(eq(lectureTeachers.id, material.lectureTeacherId)).limit(1);
        const subject = await db.select().from(subjects).where(eq(subjects.id, material.subjectId)).limit(1);

        return {
          content: content.content,
          chapterTitle: content.chapterTitle,
          materialTitle: material.title,
          teacherName: teacher[0]?.name || '',
          subjectName: subject[0]?.name || '',
          score: content.score,
        };
      }));

      return results.filter(r => r !== null);
    }),
});

// ==================== 講義內容管理 ====================

export const materialContentsRouter = router({
  // 獲取講義的所有章節內容
  getByMaterialId: publicProcedure
    .input(z.object({
      materialId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const contents = await db
        .select()
        .from(materialContents)
        .where(eq(materialContents.materialId, input.materialId))
        .orderBy(materialContents.chunkIndex);
      
      return contents;
    }),
});

// ==================== 輔助函數 ====================

// 分段處理內容
function splitContent(content: string): Array<{ title: string | null; content: string }> {
  const chunks: Array<{ title: string | null; content: string }> = [];
  
  // 按照 Markdown 標題分段（# 開頭）
  const lines = content.split('\n');
  let currentChunk: { title: string | null; content: string } = { title: null, content: '' };
  
  for (const line of lines) {
    // 檢查是否為標題
    const titleMatch = line.match(/^(#{1,3})\s+(.+)$/);
    
    if (titleMatch) {
      // 如果當前chunk有內容，保存它
      if (currentChunk.content.trim().length > 0) {
        chunks.push(currentChunk);
      }
      
      // 開始新的chunk
      currentChunk = {
        title: titleMatch[2],
        content: line + '\n',
      };
    } else {
      currentChunk.content += line + '\n';
    }
  }
  
  // 保存最後一個chunk
  if (currentChunk.content.trim().length > 0) {
    chunks.push(currentChunk);
  }
  
  // 如果沒有找到任何標題，將整個內容作為一個chunk
  if (chunks.length === 0) {
    chunks.push({ title: null, content });
  }
  
  return chunks;
}
