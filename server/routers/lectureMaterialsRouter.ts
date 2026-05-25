import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb, searchLawArticles } from "../db";
import { 
  subjects, 
  lectureTeachers, 
  lectureTeacherSubjects,
  teacherMaterials,
  materialContents,
  materialConversations,
  qaCache,
  savedAnswers,
  lectureCourses,
  courseEnrollments,
  courseAccess,
  classVerifications
} from "../../drizzle/schema";
import { eq, and, or, asc, desc, like, inArray, sql } from "drizzle-orm";
import { cleanContent, parseChapters, extractSummary } from "../utils/textParser";
import { generateFAQsForMaterial } from "../utils/faqGenerator";

// ==================== 課程群組管理 ====================
export const lectureCourseRouter = router({
  list: protectedProcedure
    .input(z.object({ teacherId: z.number().optional(), subjectId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) return [];
      let conditions: any[] = [];
      if (input?.teacherId) conditions.push(eq(lectureCourses.lectureTeacherId, input.teacherId));
      if (input?.subjectId) conditions.push(eq(lectureCourses.subjectId, input.subjectId));
      return conditions.length > 0
        ? await db.select().from(lectureCourses).where(and(...conditions)).orderBy(asc(lectureCourses.sortOrder), asc(lectureCourses.createdAt))
        : await db.select().from(lectureCourses).orderBy(asc(lectureCourses.sortOrder), asc(lectureCourses.createdAt));
    }),

  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      lectureTeacherId: z.number(),
      subjectId: z.number(),
      pointCost: z.number().min(0).max(9999).default(0),
      isPublic: z.boolean().default(false),
      accessMode: z.enum(['public', 'class_only', 'private']).default('public'),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const result = await db.insert(lectureCourses).values({
        name: input.name,
        description: input.description || null,
        lectureTeacherId: input.lectureTeacherId,
        subjectId: input.subjectId,
        pointCost: input.pointCost,
        isPublic: input.isPublic ? 1 : 0,
        accessMode: input.accessMode,
      });
      return { id: (result[0] as any).insertId, success: true };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      description: z.string().optional(),
      pointCost: z.number().min(0).max(9999).optional(),
      isPublic: z.boolean().optional(),
      accessMode: z.enum(['public', 'class_only', 'private']).optional(),
      classCode: z.string().max(50).nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const updateData: any = {};
      if (input.name !== undefined) updateData.name = input.name;
      if (input.description !== undefined) updateData.description = input.description;
      if (input.pointCost !== undefined) updateData.pointCost = input.pointCost;
      if (input.isPublic !== undefined) updateData.isPublic = input.isPublic ? 1 : 0;
      if (input.accessMode !== undefined) updateData.accessMode = input.accessMode;
      if (input.classCode !== undefined) updateData.classCode = input.classCode || null;
      await db.update(lectureCourses).set(updateData).where(eq(lectureCourses.id, input.id));
      return { success: true };
    }),

  // 設定班內生密碼（管理員專用）
  setClassCode: protectedProcedure
    .input(z.object({
      courseId: z.number(),
      classCode: z.string().max(100).nullable(), // 班級密碼
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.update(lectureCourses).set({ classCode: input.classCode } as any).where(eq(lectureCourses.id, input.courseId));
      return { success: true };
    }),

  // 驗證班內生（學員編號 + 密碼），成功後存入 DB，3 天有效
  verifyClassCode: protectedProcedure
    .input(z.object({
      courseId: z.number(),
      studentId: z.string().min(1), // 學員編號
      classCode: z.string().min(1), // 班級密碼
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [course] = await db.select().from(lectureCourses).where(eq(lectureCourses.id, input.courseId)).limit(1);
      if (!course) throw new TRPCError({ code: 'NOT_FOUND', message: '課程不存在' });
      if (course.accessMode !== 'class_only') throw new TRPCError({ code: 'BAD_REQUEST', message: '此課程不需要驗證' });
      // 管理員永遠通過
      if (ctx.user.role === 'admin') return { success: true, verified: true };
      // 沒有設定密碼：不需要驗證
      if (!course.classCode) return { success: true, verified: true };
      // 比對密碼（不區分大小寫）
      const isMatch = course.classCode.trim().toLowerCase() === input.classCode.trim().toLowerCase();
      if (!isMatch) throw new TRPCError({ code: 'UNAUTHORIZED', message: '密碼錯誤，請重試' });
      // 驗證成功：存入資料庫，3 天有效
      const expiresAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      const expiresAtStr = expiresAt.toISOString().slice(0, 19).replace('T', ' ');
      // 刪除舊的驗證記錄（同一用戶同一課程）
      await db.delete(classVerifications).where(
        and(eq(classVerifications.userId, ctx.user.id), eq(classVerifications.resourceType, 'course'), eq(classVerifications.resourceId, input.courseId))
      );
      // 插入新的驗證記錄
      await db.insert(classVerifications).values({
        userId: ctx.user.id,
        resourceType: 'course',
        resourceId: input.courseId,
        studentId: input.studentId,
        expiresAt: expiresAtStr,
      });
      return { success: true, verified: true, expiresAt: expiresAtStr };
    }),

  // 檢查班內生驗證狀態（3 天內有效則不需重新驗證）
  checkVerification: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { verified: false };
      // 管理員永遠通過
      if (ctx.user.role === 'admin') return { verified: true };
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const [record] = await db.select().from(classVerifications)
        .where(and(
          eq(classVerifications.userId, ctx.user.id),
          eq(classVerifications.resourceType, 'course'),
          eq(classVerifications.resourceId, input.courseId),
          sql`expires_at > ${now}`
        ))
        .limit(1);
      return { verified: !!record, expiresAt: record?.expiresAt };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.execute(sql`UPDATE teacher_materials SET course_id = NULL WHERE course_id = ${input.id}`);
      await db.delete(lectureCourses).where(eq(lectureCourses.id, input.id));
      return { success: true };
    }),

  // 檢查學生是否已解鎖課程
  checkCourseAccess: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { hasAccess: false, pointCost: 0 };
      // 查課程資訊
      const [course] = await db.select().from(lectureCourses).where(eq(lectureCourses.id, input.courseId)).limit(1);
      if (!course) return { hasAccess: false, pointCost: 0 };
      // 管理員永遠有權限
      if (ctx.user.role === 'admin') return { hasAccess: true, pointCost: course.pointCost ?? 0, alreadyUnlocked: true };
      // 免費課程直接有權限
      if ((course.pointCost ?? 0) === 0) return { hasAccess: true, pointCost: 0, alreadyUnlocked: true };
      // 檢查是否已解鎖
      const [access] = await db.select().from(courseAccess)
        .where(and(eq(courseAccess.userId, ctx.user.id), eq(courseAccess.courseId, input.courseId)))
        .limit(1);
      if (access) return { hasAccess: true, pointCost: course.pointCost ?? 0, alreadyUnlocked: true };
      // 檢查舊購課機制（管理員手動加入）
      const [enrollment] = await db.select().from(courseEnrollments)
        .where(and(eq(courseEnrollments.userId, ctx.user.id), eq(courseEnrollments.courseId, input.courseId), eq(courseEnrollments.isActive, 1)))
        .limit(1);
      if (enrollment) return { hasAccess: true, pointCost: course.pointCost ?? 0, alreadyUnlocked: true };
      return { hasAccess: false, pointCost: course.pointCost ?? 0, alreadyUnlocked: false };
    }),

  // 學生解鎖課程（自動扣點）
  unlockCourse: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 查課程資訊
      const [course] = await db.select().from(lectureCourses).where(eq(lectureCourses.id, input.courseId)).limit(1);
      if (!course) throw new TRPCError({ code: 'NOT_FOUND', message: '課程不存在' });
      if (!course.isPublic) throw new TRPCError({ code: 'FORBIDDEN', message: '此課程尚未開放' });
      const pointCost = course.pointCost ?? 0;
      // 免費課程直接記錄（先檢查是否已有記錄，避免重複插入）
      if (pointCost === 0) {
        const [existingFree] = await db.select().from(courseAccess)
          .where(and(eq(courseAccess.userId, ctx.user.id), eq(courseAccess.courseId, input.courseId)))
          .limit(1);
        if (!existingFree) {
          await db.insert(courseAccess).values({ userId: ctx.user.id, courseId: input.courseId, pointsSpent: 0 });
        }
        return { success: true, pointsSpent: 0 };
      }
      // 檢查是否已解鎖
      const [existing] = await db.select().from(courseAccess)
        .where(and(eq(courseAccess.userId, ctx.user.id), eq(courseAccess.courseId, input.courseId)))
        .limit(1);
      if (existing) return { success: true, pointsSpent: 0, alreadyUnlocked: true };
      // 檢查舊購課機制
      const [enrollment] = await db.select().from(courseEnrollments)
        .where(and(eq(courseEnrollments.userId, ctx.user.id), eq(courseEnrollments.courseId, input.courseId), eq(courseEnrollments.isActive, 1)))
        .limit(1);
      if (enrollment) return { success: true, pointsSpent: 0, alreadyUnlocked: true };
      // 檢查點數是否足夠
      const dbHelpers = await import('../db');
      const creditsDetail = await dbHelpers.getUserCreditsDetail(ctx.user.id);
      if (creditsDetail.totalCredits < pointCost) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: `點數不足，需要 ${pointCost} 點，目前有 ${creditsDetail.totalCredits} 點` });
      }
      // 扣點
      const desc = `課程解鎖：${course.name}`;
      const deducted = await dbHelpers.deductUserCredits(ctx.user.id, pointCost, 'ai_analysis', desc);
      if (!deducted) throw new TRPCError({ code: 'BAD_REQUEST', message: `點數不足，需要 ${pointCost} 點` });
      // 記錄解鎖
      await db.insert(courseAccess).values({ userId: ctx.user.id, courseId: input.courseId, pointsSpent: pointCost });
      return { success: true, pointsSpent: pointCost };
    }),

  assignMaterials: protectedProcedure
    .input(z.object({
      courseId: z.number(),
      materialIds: z.array(z.number()),
      releasedIds: z.array(z.number()).optional(), // 已開放的講義 ID
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 先清除此課程的所有講義
      await db.execute(sql`UPDATE teacher_materials SET course_id = NULL, is_released = 0 WHERE course_id = ${input.courseId}`);
      if (input.materialIds.length > 0) {
        // 設定課程 ID
        await db.execute(sql`UPDATE teacher_materials SET course_id = ${input.courseId} WHERE id IN (${sql.raw(input.materialIds.join(','))})`);
        // 設定開放狀態
        const releasedIds = input.releasedIds || [];
        for (const id of input.materialIds) {
          const isReleased = releasedIds.includes(id) ? 1 : 0;
          await db.execute(sql`UPDATE teacher_materials SET is_released = ${isReleased} WHERE id = ${id}`);
        }
      }
      return { success: true };
    }),

  // ==================== 課程購課權限管理 ====================
  // 取得課程已購課學生清單
  getEnrollments: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) return [];
      const rows = await db.execute(sql`
        SELECT ce.id, ce.user_id, ce.course_id, ce.note, ce.is_active, ce.created_at,
               u.name as user_name, u.email as user_email
        FROM course_enrollments ce
        LEFT JOIN users u ON u.id = ce.user_id
        WHERE ce.course_id = ${input.courseId}
        ORDER BY ce.created_at DESC
      `);
      return (rows[0] as any[]).map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        courseId: r.course_id,
        note: r.note,
        isActive: r.is_active,
        createdAt: r.created_at,
        userName: r.user_name,
        userEmail: r.user_email,
      }));
    }),

  // 新增課程購課
  addEnrollment: protectedProcedure
    .input(z.object({ courseId: z.number(), userId: z.number(), note: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 檢查是否已存在
      const existing = await db.select().from(courseEnrollments)
        .where(and(eq(courseEnrollments.userId, input.userId), eq(courseEnrollments.courseId, input.courseId)))
        .limit(1);
      if (existing.length > 0) {
        // 若已存在但停用，重新啟用
        if (!existing[0].isActive) {
          await db.update(courseEnrollments)
            .set({ isActive: 1, note: input.note || null, updatedAt: new Date().toISOString() })
            .where(eq(courseEnrollments.id, existing[0].id));
          return { success: true, action: 'reactivated' };
        }
        throw new TRPCError({ code: 'CONFLICT', message: '該學生已經購課此課程' });
      }
      await db.insert(courseEnrollments).values({
        userId: input.userId,
        courseId: input.courseId,
        note: input.note || null,
        isActive: 1,
      });
      return { success: true, action: 'created' };
    }),

  // 移除課程購課
  removeEnrollment: protectedProcedure
    .input(z.object({ enrollmentId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(courseEnrollments).where(eq(courseEnrollments.id, input.enrollmentId));
      return { success: true };
    }),

  // 查詢某類科的公開課程（學生用，可選 subjectId 過濾）
  getBySubject: protectedProcedure
    .input(z.object({ subjectId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.execute(sql`
        SELECT lc.id as course_id, lc.name as course_name, lc.description, lc.lecture_teacher_id, lc.subject_id,
               lt.name as teacher_name, s.name as subject_name, lc.point_cost,
               COALESCE(lc.access_mode, 'public') as access_mode,
               CASE WHEN (
                 lc.point_cost = 0
                 OR EXISTS (SELECT 1 FROM course_access ca WHERE ca.user_id = ${ctx.user.id} AND ca.course_id = lc.id)
                 OR EXISTS (SELECT 1 FROM course_enrollments ce WHERE ce.user_id = ${ctx.user.id} AND ce.course_id = lc.id AND ce.is_active = 1)
               ) THEN 1 ELSE 0 END as is_unlocked
        FROM lecture_courses lc
        LEFT JOIN lecture_teachers lt ON lt.id = lc.lecture_teacher_id
        LEFT JOIN subjects s ON s.id = lc.subject_id
        WHERE lc.is_active = 1 AND lc.is_public = 1
        ${input?.subjectId ? sql`AND lc.subject_id = ${input.subjectId}` : sql``}
        ORDER BY lc.sort_order ASC, lc.created_at ASC
      `);
      return (rows[0] as any[]).map((r: any) => ({
        courseId: r.course_id,
        courseName: r.course_name,
        description: r.description,
        lectureTeacherId: r.lecture_teacher_id,
        subjectId: r.subject_id,
        teacherName: r.teacher_name,
        subjectName: r.subject_name,
        pointCost: r.point_cost ?? 0,
        accessMode: r.access_mode ?? 'public',
        isUnlocked: r.is_unlocked === 1,
      }));
    }),

  // 查詢某學生已購課的課程清單
  getMyEnrollments: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return [];

      // 檢查課程免費開放開關
      const { systemSettings } = await import("../../drizzle/schema");
      const freeAccessRows = await db.select().from(systemSettings).where(eq(systemSettings.key, "system_course_free_access"));
      const isFreeAccess = freeAccessRows.length > 0 && freeAccessRows[0].value === "true";

      if (isFreeAccess) {
        // 全部開放模式：回傳所有已開放（is_public=1）的活躍課程
        const allRows = await db.execute(sql`
          SELECT lc.id as course_id, lc.name as course_name, lc.description, lc.lecture_teacher_id, lc.subject_id,
                 lt.name as teacher_name, s.name as subject_name, lc.point_cost,
                 COALESCE(lc.access_mode, 'public') as access_mode
          FROM lecture_courses lc
          LEFT JOIN lecture_teachers lt ON lt.id = lc.lecture_teacher_id
          LEFT JOIN subjects s ON s.id = lc.subject_id
          WHERE lc.is_active = 1 AND lc.is_public = 1
          ORDER BY lc.sort_order ASC, lc.created_at ASC
        `);
        return (allRows[0] as any[]).map((r: any) => ({
          courseId: r.course_id,
          courseName: r.course_name,
          description: r.description,
          lectureTeacherId: r.lecture_teacher_id,
          subjectId: r.subject_id,
          teacherName: r.teacher_name,
          subjectName: r.subject_name,
          pointCost: r.point_cost ?? 0,
          accessMode: r.access_mode ?? 'public',
          isUnlocked: true,
        }));
      }

      // 正常模式：回傳所有 is_public=1 的課程（包含 class_only），並標記學生是否已解鎖
      const rows = await db.execute(sql`
        SELECT lc.id as course_id, lc.name as course_name, lc.description, lc.lecture_teacher_id, lc.subject_id,
               lt.name as teacher_name, s.name as subject_name, lc.point_cost,
               COALESCE(lc.access_mode, 'public') as access_mode,
               CASE WHEN (
                 lc.point_cost = 0
                 OR EXISTS (SELECT 1 FROM course_access ca WHERE ca.user_id = ${ctx.user.id} AND ca.course_id = lc.id)
                 OR EXISTS (SELECT 1 FROM course_enrollments ce WHERE ce.user_id = ${ctx.user.id} AND ce.course_id = lc.id AND ce.is_active = 1)
               ) THEN 1 ELSE 0 END as is_unlocked
        FROM lecture_courses lc
        LEFT JOIN lecture_teachers lt ON lt.id = lc.lecture_teacher_id
        LEFT JOIN subjects s ON s.id = lc.subject_id
        WHERE lc.is_active = 1 AND lc.is_public = 1
        ORDER BY lc.sort_order ASC, lc.created_at ASC
      `);
      return (rows[0] as any[]).map((r: any) => ({
        courseId: r.course_id,
        courseName: r.course_name,
        description: r.description,
        lectureTeacherId: r.lecture_teacher_id,
        subjectId: r.subject_id,
        teacherName: r.teacher_name,
        subjectName: r.subject_name,
        pointCost: r.point_cost ?? 0,
        accessMode: r.access_mode ?? 'public',
        isUnlocked: r.is_unlocked === 1,
      }));
    }),

  // 查詢所有用戶（管理員用，用於新增購課時搜尋學生）
  listUsers: protectedProcedure
    .input(z.object({ search: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) return [];
      const searchTerm = input.search ? `%${input.search}%` : '%';
      const rows = await db.execute(sql`
        SELECT id, name, email FROM users
        WHERE (name LIKE ${searchTerm} OR email LIKE ${searchTerm})
        ORDER BY name ASC LIMIT 50
      `);
      return (rows[0] as any[]).map((r: any) => ({ id: r.id, name: r.name, email: r.email }));
    }),

  // 取得課程可分配的講義（只顯示同老師同類科）
  // 取得課程大綱（學生可用，只回傳已開放的講義標題）
  getCourseOutline: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { courseName: '', materials: [], totalCount: 0 };
      const [course] = await db.select().from(lectureCourses).where(eq(lectureCourses.id, input.courseId)).limit(1);
      if (!course || !course.isPublic) return { courseName: '', materials: [], totalCount: 0 };
      const rows = await db.execute(sql`
        SELECT id, title, sort_order, is_released
        FROM teacher_materials
        WHERE course_id = ${input.courseId} AND is_active = 1
        ORDER BY sort_order ASC, id ASC
      `);
      const materials = (rows[0] as any[]).map((r: any) => ({
        id: r.id,
        title: r.title,
        sortOrder: r.sort_order,
        isReleased: r.is_released,
      }));
      return { courseName: course.name, materials, totalCount: materials.length };
    }),
  getMaterialsForCourse: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) return { materials: [], assignedIds: [] };
      const course = await db.select().from(lectureCourses).where(eq(lectureCourses.id, input.courseId)).limit(1);
      if (!course.length) return { materials: [], assignedIds: [] };
      const { lectureTeacherId, subjectId } = course[0];
      // 只查詢同老師同類科的講義
      const allMaterials = await db.select({
        id: teacherMaterials.id,
        title: teacherMaterials.title,
        courseId: teacherMaterials.courseId,
        sortOrder: teacherMaterials.sortOrder,
        isReleased: teacherMaterials.isReleased,
      }).from(teacherMaterials)
        .where(and(
          eq(teacherMaterials.lectureTeacherId, lectureTeacherId),
          eq(teacherMaterials.subjectId, subjectId),
          eq(teacherMaterials.isActive, 1),
        ))
        .orderBy(asc(teacherMaterials.sortOrder), asc(teacherMaterials.id));
      const assignedIds = allMaterials.filter(m => m.courseId === input.courseId).map(m => m.id);
      return { materials: allMaterials, assignedIds };
    }),

  // ==================== 購課人數統計 ====================
  // 取得所有課程的購課人數統計（管理員用）
  getCourseStats: protectedProcedure
    .query(async ({ ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) return [];
      const rows = await db.execute(sql`
        SELECT 
          lc.id as course_id,
          lc.name as course_name,
          lc.point_cost,
          lc.is_public,
          COUNT(DISTINCT ca.user_id) as access_count,
          COUNT(DISTINCT CASE WHEN ca.points_spent > 0 THEN ca.user_id END) as paid_count,
          COUNT(DISTINCT CASE WHEN ca.points_spent = 0 THEN ca.user_id END) as free_count,
          SUM(COALESCE(ca.points_spent, 0)) as total_points_earned
        FROM lecture_courses lc
        LEFT JOIN course_access ca ON ca.course_id = lc.id
        WHERE lc.is_active = 1
        GROUP BY lc.id, lc.name, lc.point_cost, lc.is_public
        ORDER BY lc.sort_order ASC, lc.created_at ASC
      `);
      return (rows[0] as any[]).map((r: any) => ({
        courseId: r.course_id,
        courseName: r.course_name,
        pointCost: r.point_cost ?? 0,
        isPublic: r.is_public === 1,
        accessCount: Number(r.access_count) || 0,
        paidCount: Number(r.paid_count) || 0,
        freeCount: Number(r.free_count) || 0,
        totalPointsEarned: Number(r.total_points_earned) || 0,
      }));
    }),

  // 取得特定課程的購課學生名單（管理員用）
  getCourseAccessList: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) return [];
      const rows = await db.execute(sql`
        SELECT 
          ca.id,
          ca.user_id,
          ca.course_id,
          ca.points_spent,
          ca.created_at,
          u.name as user_name,
          u.email as user_email
        FROM course_access ca
        LEFT JOIN users u ON u.id = ca.user_id
        WHERE ca.course_id = ${input.courseId}
        ORDER BY ca.created_at DESC
      `);
      return (rows[0] as any[]).map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        courseId: r.course_id,
        pointsSpent: r.points_spent ?? 0,
        createdAt: r.created_at,
        userName: r.user_name || '未知用戶',
        userEmail: r.user_email || '',
      }));
    }),
});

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
      courseId: z.number().optional(), // 限定某課程的講義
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
          sortOrder: teacherMaterials.sortOrder,
          courseId: teacherMaterials.courseId,
          isReleased: teacherMaterials.isReleased,
          createdAt: teacherMaterials.createdAt,
          teacherId: teacherMaterials.lectureTeacherId,
          teacherName: lectureTeachers.name,
          subjectId: teacherMaterials.subjectId,
          subjectName: subjects.name,
        })
        .from(teacherMaterials)
        .leftJoin(lectureTeachers, eq(teacherMaterials.lectureTeacherId, lectureTeachers.id))
        .leftJoin(subjects, eq(teacherMaterials.subjectId, subjects.id))
        .orderBy(asc(teacherMaterials.title));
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
      if (input?.courseId) {
        filtered = filtered.filter(m => m.courseId === input.courseId);
      }

      // 智慧排序：先依類科名稱，再依標題中的章節編號（自然排序）
      const extractChapterNum = (title: string): number => {
        // 先嘗試匹配前置數字編號，如 "1_講義_"、"2_"、"10_" 等
        const prefixMatch = title.match(/^(\d+)[_\s]/);
        if (prefixMatch) return parseInt(prefixMatch[1], 10);
        // 再嘗試匹配中文章節編號，如 "第一章"、"第二章"、"第十一章"
        const chineseNums: Record<string, number> = {
          '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
          '六': 6, '七': 7, '八': 8, '九': 9, '十': 10,
          '十一': 11, '十二': 12, '十三': 13, '十四': 14, '十五': 15,
          '十六': 16, '十七': 17, '十八': 18, '十九': 19, '二十': 20,
        };
        const chapterMatch = title.match(/第([\u4e00-\u9fa5十二三四五六七八九]+)章/);
        if (chapterMatch) {
          const numStr = chapterMatch[1];
          if (chineseNums[numStr] !== undefined) return chineseNums[numStr];
        }
        // 沒有章節編號，放到最後
        return 9999;
      };

      filtered.sort((a, b) => {
        // 先依類科名稱排序
        const subjectA = a.subjectName || '';
        const subjectB = b.subjectName || '';
        if (subjectA !== subjectB) return subjectA.localeCompare(subjectB, 'zh-TW');
        // 同一類科內：如果有自訂排序編號（>0）則優先依 sortOrder 排序
        const sortA = a.sortOrder || 0;
        const sortB = b.sortOrder || 0;
        const hasSortA = sortA > 0;
        const hasSortB = sortB > 0;
        if (hasSortA && hasSortB) return sortA - sortB; // 兩者都有自訂排序
        if (hasSortA && !hasSortB) return -1; // A 有排序排前
        if (!hasSortA && hasSortB) return 1;  // B 有排序排前
        // 兩者都沒有自訂排序，依章節編號排序
        const numA = extractChapterNum(a.title || '');
        const numB = extractChapterNum(b.title || '');
        if (numA !== numB) return numA - numB;
        // 章節編號相同則依標題字母順序
        return (a.title || '').localeCompare(b.title || '', 'zh-TW');
      });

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

        // 6. 自動生成常見問題（30 則）
        try {
          const faqResult = await generateFAQsForMaterial(materialId, input.teacherId, 30);
          console.log(`教材 ${material.title} 生成常見問題:`, faqResult);
        } catch (error) {
          console.error(`教材 ${material.title} 生成常見問題失敗:`, error);
          // 不阻斷主流程，只記錄錯誤
        }

        results.push({ 
          id: materialId, 
          title: material.title, 
          chunks: chapters.length,
          chapters: chapters.map(c => ({ level: c.level, title: c.title, wordCount: c.content.length }))
        });
      }

      return { success: true, results };
    }),

  // 更新講義排序編號
  updateSortOrder: protectedProcedure
    .input(z.object({
      id: z.number(),
      sortOrder: z.number().min(0).max(9999),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以更新講義排序' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      await db.update(teacherMaterials)
        .set({ sortOrder: input.sortOrder })
        .where(eq(teacherMaterials.id, input.id));
      
      return { success: true };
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

  // 更新講義內容
  updateContent: protectedProcedure
    .input(z.object({
      id: z.number(),
      content: z.string(), // 新的 TXT 內容（UTF-8 編碼）
      fileName: z.string().optional(), // 新的檔案名稱（可選）
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以更新講義內容' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 1. 清理內容（移除版權聲明、重複頁首等）
      const cleanedContent = cleanContent(input.content);
      
      // 2. 解析章節結構
      const allChapters = parseChapters(cleanedContent);
      
      // 3. 過濾掉空內容的章節
      const chapters = allChapters.filter(chapter => chapter.content.trim().length > 0);
      
      // 4. 刪除舊的章節內容
      await db.delete(materialContents).where(eq(materialContents.materialId, input.id));
      
      // 5. 插入新的章節內容
      if (chapters.length > 0) {
        await db.insert(materialContents).values(
          chapters.map((chapter, index) => ({
            materialId: input.id,
            chunkIndex: index,
            chapterTitle: chapter.title || `第 ${index + 1} 章`,
            chapterLevel: chapter.level || 1,
            content: chapter.content,
            pageStart: null,
            pageEnd: null,
            wordCount: chapter.content.length,
          }))
        );
      }
      
      // 6. 更新講義記錄
      const updateData: any = {
        totalChunks: chapters.length,
        isProcessed: 1,
      };
      
      if (input.fileName) {
        updateData.fileName = input.fileName;
      }
      
      await db.update(teacherMaterials)
        .set(updateData)
        .where(eq(teacherMaterials.id, input.id));
      
      return { 
        success: true, 
        totalChunks: chapters.length,
        message: `成功更新講義內容，共 ${chapters.length} 個章節`
      };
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

  // 查詢教材的常見問題數量
  getFAQCount: publicProcedure
    .input(z.object({
      materialId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return 0;

      const result = await db
        .select({ count: sql<number>`count(*)` })
        .from(qaCache)
        .where(
          and(
            eq(qaCache.category, 'learning_material'),
            eq(qaCache.contextType, 'material_id'),
            eq(qaCache.contextId, input.materialId.toString())
          )
        );

      return result[0]?.count || 0;
    }),

  // 手動生成常見問題
  generateFAQs: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      questionCount: z.number().optional().default(30),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以生成常見問題' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 獲取教材資訊
      const [material] = await db
        .select()
        .from(teacherMaterials)
        .where(eq(teacherMaterials.id, input.materialId))
        .limit(1);

      if (!material) {
        throw new TRPCError({ code: 'NOT_FOUND', message: '找不到教材' });
      }

      // 調用生成函數
      const result = await generateFAQsForMaterial(
        input.materialId,
        material.lectureTeacherId,
        input.questionCount
      );

      if (!result.success) {
        throw new TRPCError({ 
          code: 'INTERNAL_SERVER_ERROR', 
          message: `生成失敗：${result.error}` 
        });
      }

      return { 
        success: true, 
        count: result.count,
        message: `成功生成 ${result.count} 則常見問題` 
      };
    }),

  // 更新影片連結
  updateVideo: protectedProcedure
    .input(z.object({
      id: z.number(),
      videoUrl: z.string().nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以更新影片連結' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.update(teacherMaterials)
        .set({ videoUrl: input.videoUrl })
        .where(eq(teacherMaterials.id, input.id));
      return { success: true };
    }),

  // 取得影音資料（包含逐字稿和摘要）
  getVideoData: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const [material] = await db
        .select({
          id: teacherMaterials.id,
          title: teacherMaterials.title,
          videoUrl: teacherMaterials.videoUrl,
          transcript: teacherMaterials.transcript,
          transcriptStatus: teacherMaterials.transcriptStatus,
          transcriptProgress: teacherMaterials.transcriptProgress,
          transcriptStartedAt: teacherMaterials.transcriptStartedAt,
          videoSummary: teacherMaterials.videoSummary,
        })
        .from(teacherMaterials)
        .where(eq(teacherMaterials.id, input.id))
        .limit(1);
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '講義不存在' });
      // 進時保護：辨識超過 30 分鐘自動重置為 error
      const TIMEOUT_MS = 30 * 60 * 1000;
      if (material.transcriptStatus === 'processing' && material.transcriptStartedAt) {
        const elapsed = Date.now() - material.transcriptStartedAt;
        if (elapsed > TIMEOUT_MS) {
          await db.update(teacherMaterials)
            .set({ transcriptStatus: 'error', transcriptProgress: '辨識逾時（30 分鐘），請重新嘗試' })
            .where(eq(teacherMaterials.id, input.id));
          return { ...material, transcriptStatus: 'error' as const, transcriptProgress: '辨識逾時（30 分鐘），請重新嘗試' };
        }
      }
      return material;
    }),

  // 觸發 Whisper 辨識
  transcribeVideo: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以辨識影片' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const [material] = await db
        .select({ id: teacherMaterials.id, videoUrl: teacherMaterials.videoUrl })
        .from(teacherMaterials)
        .where(eq(teacherMaterials.id, input.id))
        .limit(1);
      
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '講義不存在' });
      if (!material.videoUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '講義尚未設定影片連結，請先儲存 YouTube URL' });
      
      // 標記為處理中
      await db.update(teacherMaterials)
        .set({ transcriptStatus: 'processing', transcriptProgress: '準備中...', transcriptStartedAt: Date.now() })
        .where(eq(teacherMaterials.id, input.id));
      
      // 異步處理：不阻塞回應
      (async () => {
        const { execSync } = await import('child_process');
        const { storagePut } = await import('../storage');
        const fs = await import('fs');
        const path = await import('path');
        const os = await import('os');
        const { transcribeAudio } = await import('../_core/voiceTranscription');
        
        const tmpDir = os.tmpdir();
        const sessionId = `${input.id}_${Date.now()}`;
        
        try {
          // Step 1: 取得音訊直接 URL（不下載整個檔案）
          await db.update(teacherMaterials)
            .set({ transcriptProgress: '取得影片資訊...' })
            .where(eq(teacherMaterials.id, input.id));
          
          const audioUrl = execSync(
            `yt-dlp -f "bestaudio" --get-url "${material.videoUrl}" 2>/dev/null`,
            { timeout: 60000, stdio: 'pipe' }
          ).toString().trim().split('\n')[0];
          
          if (!audioUrl) throw new Error('無法取得影片音訊 URL');
          
          // Step 2: 取得音訊總時長（秒）
          await db.update(teacherMaterials)
            .set({ transcriptProgress: '分析影片長度...' })
            .where(eq(teacherMaterials.id, input.id));
          
          const durationOutput = execSync(
            `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${audioUrl}"`,
            { timeout: 60000, stdio: 'pipe' }
          ).toString().trim();
          const totalDuration = parseFloat(durationOutput) || 0;
          
          // Step 3: 用串流方式切割成 10 分鐘片段（邊下載邊切割，節省記憶體）
          const SEGMENT_DURATION = 600; // 10 分鐘（秒）
          const totalSegments = Math.ceil(totalDuration / SEGMENT_DURATION) || 1;
          
          await db.update(teacherMaterials)
            .set({ transcriptProgress: `0/${totalSegments}` })
            .where(eq(teacherMaterials.id, input.id));
          
          const segmentPaths: string[] = [];
          for (let i = 0; i < totalSegments; i++) {
            const startSec = i * SEGMENT_DURATION;
            const segPath = path.join(tmpDir, `seg_${sessionId}_${i}.mp3`);
            // 直接從 URL 串流切割，不需先下載整個音訊
            execSync(
              `ffmpeg -y -ss ${startSec} -i "${audioUrl}" -t ${SEGMENT_DURATION} -acodec libmp3lame -q:a 7 -ar 16000 -ac 1 "${segPath}" 2>/dev/null`,
              { timeout: 180000, stdio: 'pipe' }
            );
            segmentPaths.push(segPath);
          }
          
          // Step 4: 逐段 Whisper 辨識
          const allLines: string[] = [];
          for (let i = 0; i < segmentPaths.length; i++) {
            const segPath = segmentPaths[i];
            const segOffset = i * SEGMENT_DURATION; // 此段的時間偏移（秒）
            
            await db.update(teacherMaterials)
              .set({ transcriptProgress: `${i + 1}/${totalSegments}` })
              .where(eq(teacherMaterials.id, input.id));
            
            // 上傳片段到 S3
            const segBuffer = fs.readFileSync(segPath);
            const { url: segS3Url } = await storagePut(
              `transcripts/seg_${sessionId}_${i}.mp3`,
              segBuffer,
              'audio/mpeg'
            );
            try { fs.unlinkSync(segPath); } catch {}
            
            // Whisper 辨識
            const result = await transcribeAudio({ audioUrl: segS3Url, language: 'zh' });
            
            if (result.segments && result.segments.length > 0) {
              for (const seg of result.segments) {
                const absStart = (seg.start || 0) + segOffset;
                const h = Math.floor(absStart / 3600);
                const m = Math.floor((absStart % 3600) / 60);
                const s = Math.floor(absStart % 60);
                const timeStr = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
                allLines.push(`[${timeStr}] ${seg.text.trim()}`);
              }
            } else if (result.text) {
              // 無 segments，用段落偏移時間
              const h = Math.floor(segOffset / 3600);
              const m = Math.floor((segOffset % 3600) / 60);
              const s = Math.floor(segOffset % 60);
              const timeStr = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
              allLines.push(`[${timeStr}] ${result.text.trim()}`);
            }
          }
          
          // Step 5: 合併並儲存
          const transcriptText = allLines.join('\n');
          await db.update(teacherMaterials)
            .set({ 
              transcript: transcriptText,
              transcriptStatus: 'done',
              transcriptProgress: `完成 ${totalSegments}/${totalSegments}`,
            })
            .where(eq(teacherMaterials.id, input.id));
            
        } catch (err: any) {
          console.error('[transcribeVideo] 辨識失敗:', err.message);
          // 清理暫存
          try { if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath); } catch {}
          await db.update(teacherMaterials)
            .set({ transcriptStatus: 'error', transcriptProgress: `失敗: ${err.message?.slice(0, 80)}` })
            .where(eq(teacherMaterials.id, input.id));
        }
      })();
      
      return { success: true, message: '已開始辨識，請稍候查看進度' };
    }),

  // 手動上傳音訊檔後送 Whisper 辨識
  transcribeFromUpload: protectedProcedure
    .input(z.object({
      id: z.number(),
      audioUrl: z.string(), // S3 上的音訊檔 URL
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以辨識音訊' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const [material] = await db
        .select({ id: teacherMaterials.id })
        .from(teacherMaterials)
        .where(eq(teacherMaterials.id, input.id))
        .limit(1);
      
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '講義不存在' });
      
      // 標記為處理中
      await db.update(teacherMaterials)
        .set({ transcriptStatus: 'processing', transcriptProgress: '準備辨識...', transcriptStartedAt: Date.now() })
        .where(eq(teacherMaterials.id, input.id));
      
      // 異步處理
      (async () => {
        const { execSync } = await import('child_process');
        const { storagePut } = await import('../storage');
        const fs = await import('fs');
        const path = await import('path');
        const os = await import('os');
        const { transcribeAudio } = await import('../_core/voiceTranscription');
        
        const tmpDir = os.tmpdir();
        const sessionId = `upload_${input.id}_${Date.now()}`;
        
        try {
          // Step 1: 先下載音檔到本地（支援 M4A、MP3、WAV 等格式）
          await db.update(teacherMaterials)
            .set({ transcriptProgress: '下載音訊中...' })
            .where(eq(teacherMaterials.id, input.id));
          
          const audioExt = (input.audioUrl.split('?')[0].split('.').pop() || 'mp3').toLowerCase();
          const localAudioPath = path.join(tmpDir, `audio_${sessionId}.${audioExt}`);
          execSync(
            `curl -sL "${input.audioUrl}" -o "${localAudioPath}"`,
            { timeout: 300000, stdio: 'pipe' }
          );
          
          // Step 2: 讀取本地音檔長度
          await db.update(teacherMaterials)
            .set({ transcriptProgress: '分析音訊長度...' })
            .where(eq(teacherMaterials.id, input.id));
          
          const durationOutput = execSync(
            `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${localAudioPath}"`,
            { timeout: 60000, stdio: 'pipe' }
          ).toString().trim();
          const totalDuration = parseFloat(durationOutput) || 0;
          
          const SEGMENT_DURATION = 600;
          const totalSegments = Math.ceil(totalDuration / SEGMENT_DURATION) || 1;
          
          await db.update(teacherMaterials)
            .set({ transcriptProgress: `0/${totalSegments}` })
            .where(eq(teacherMaterials.id, input.id));
          
          const segmentPaths: string[] = [];
          for (let i = 0; i < totalSegments; i++) {
            const startSec = i * SEGMENT_DURATION;
            const segPath = path.join(tmpDir, `seg_${sessionId}_${i}.mp3`);
            execSync(
              `ffmpeg -y -ss ${startSec} -i "${localAudioPath}" -t ${SEGMENT_DURATION} -acodec libmp3lame -q:a 7 -ar 16000 -ac 1 "${segPath}" 2>/dev/null`,
              { timeout: 180000, stdio: 'pipe' }
            );
            segmentPaths.push(segPath);
          }
          // 清理原始下載檔案
          try { fs.unlinkSync(localAudioPath); } catch {}
          
          const allLines: string[] = [];
          for (let i = 0; i < segmentPaths.length; i++) {
            const segPath = segmentPaths[i];
            const segOffset = i * SEGMENT_DURATION;
            
            await db.update(teacherMaterials)
              .set({ transcriptProgress: `${i + 1}/${totalSegments}` })
              .where(eq(teacherMaterials.id, input.id));
            
            const segBuffer = fs.readFileSync(segPath);
            const { url: segS3Url } = await storagePut(
              `transcripts/seg_${sessionId}_${i}.mp3`,
              segBuffer,
              'audio/mpeg'
            );
            try { fs.unlinkSync(segPath); } catch {}
            
            const result = await transcribeAudio({ audioUrl: segS3Url, language: 'zh' });
            
            if (result.segments && result.segments.length > 0) {
              for (const seg of result.segments) {
                const absStart = (seg.start || 0) + segOffset;
                const h = Math.floor(absStart / 3600);
                const m = Math.floor((absStart % 3600) / 60);
                const s = Math.floor(absStart % 60);
                const timeStr = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
                allLines.push(`[${timeStr}] ${seg.text.trim()}`);
              }
            } else if (result.text) {
              const h = Math.floor(segOffset / 3600);
              const m = Math.floor((segOffset % 3600) / 60);
              const s = Math.floor(segOffset % 60);
              const timeStr = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
              allLines.push(`[${timeStr}] ${result.text.trim()}`);
            }
          }
          
          const transcriptText = allLines.join('\n');
          await db.update(teacherMaterials)
            .set({ 
              transcript: transcriptText,
              transcriptStatus: 'done',
              transcriptProgress: `完成 ${totalSegments}/${totalSegments}`,
            })
            .where(eq(teacherMaterials.id, input.id));
            
        } catch (err: any) {
          console.error('[transcribeFromUpload] 辨識失敗:', err.message);
          await db.update(teacherMaterials)
            .set({ transcriptStatus: 'error', transcriptProgress: `失敗: ${err.message?.slice(0, 80)}` })
            .where(eq(teacherMaterials.id, input.id));
        }
      })();
      
      return { success: true, message: '已開始辨識，請稍候查看進度' };
    }),

  // 儲存修改後的逐字稿
  updateTranscript: protectedProcedure
    .input(z.object({
      id: z.number(),
      transcript: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以修改逐字稿' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.update(teacherMaterials)
        .set({ transcript: input.transcript, transcriptStatus: 'done' })
        .where(eq(teacherMaterials.id, input.id));
      return { success: true };
    }),

  // 解析 SRT 字幕檔並儲存為逐字稿
  parseSrt: protectedProcedure
    .input(z.object({
      id: z.number(),
      srtContent: z.string(), // SRT 檔案內容
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以上傳字幕' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 解析 SRT 格式
      // SRT 格式：
      // 1
      // 00:00:01,000 --> 00:00:04,000
      // 內容文字
      //
      // 2
      // ...
      const parseSrtContent = (srt: string): string => {
        const blocks = srt.trim().split(/\n\s*\n/);
        const lines: string[] = [];
        for (const block of blocks) {
          const blockLines = block.trim().split('\n');
          if (blockLines.length < 3) continue;
          // 第一行：序號（跳過）
          // 第二行：時間範圍
          const timeLine = blockLines[1];
          const timeMatch = timeLine.match(/(\d{2}):(\d{2}):(\d{2})[,.]\d+/);
          if (!timeMatch) continue;
          const hours = parseInt(timeMatch[1]);
          const minutes = parseInt(timeMatch[2]);
          const seconds = parseInt(timeMatch[3]);
          const totalSeconds = hours * 3600 + minutes * 60 + seconds;
          const hh = Math.floor(totalSeconds / 3600).toString().padStart(2, '0');
          const mm = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0');
          const ss = (totalSeconds % 60).toString().padStart(2, '0');
          const timestamp = `[${hh}:${mm}:${ss}]`;
          // 第三行之後：內容文字（可能多行）
          const text = blockLines.slice(2).join(' ').trim()
            .replace(/<[^>]+>/g, '') // 移除 HTML 標籤（如 <i>, <b>）
            .replace(/\{[^}]+\}/g, ''); // 移除 \{\\an8\} 等樣式標記
          if (text) {
            lines.push(`${timestamp} ${text}`);
          }
        }
        return lines.join('\n');
      };

      const transcript = parseSrtContent(input.srtContent);
      if (!transcript) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'SRT 檔案格式错誤或內容為空' });
      }

      await db.update(teacherMaterials)
        .set({ 
          transcript, 
          transcriptStatus: 'done',
          transcriptProgress: `SRT 字幕上傳（${transcript.split('\n').length} 行）`
        })
        .where(eq(teacherMaterials.id, input.id));

      return { success: true, lineCount: transcript.split('\n').length, transcript };
    }),

  // 取消辨識 / 重置辨識狀態（讓管理員可重新上傳）
  cancelTranscript: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以取消辨識' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.update(teacherMaterials)
        .set({ transcriptStatus: 'none', transcriptProgress: null })
        .where(eq(teacherMaterials.id, input.id));
      return { success: true };
    }),
  // AI 生成影片摘要
  generateVideoSummary: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以生成摘要' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const [material] = await db
        .select({ id: teacherMaterials.id, transcript: teacherMaterials.transcript, title: teacherMaterials.title })
        .from(teacherMaterials)
        .where(eq(teacherMaterials.id, input.id))
        .limit(1);
      
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '講義不存在' });
      if (!material.transcript) throw new TRPCError({ code: 'BAD_REQUEST', message: '尚未有逐字稿，請先執行 Whisper 辨識' });
      
      const { invokeLLM } = await import('./../_core/llm');
      
      // ====== 分段處理長逐字稿 ======
      // 每段最多 8000 字元，最多處理 20 段（約 2 小時影片）
      const CHUNK_SIZE = 8000;
      const MAX_CHUNKS = 20;
      const transcript = material.transcript;
      
      // 按行分割，每段盡量在時間點行的邊界切割
      const lines = transcript.split('\n');
      const chunks: string[] = [];
      let currentChunk = '';
      
      for (const line of lines) {
        if (currentChunk.length + line.length > CHUNK_SIZE && currentChunk.length > 0) {
          chunks.push(currentChunk.trim());
          currentChunk = line + '\n';
          if (chunks.length >= MAX_CHUNKS) break;
        } else {
          currentChunk += line + '\n';
        }
      }
      if (currentChunk.trim() && chunks.length < MAX_CHUNKS) {
        chunks.push(currentChunk.trim());
      }
      
      console.log(`[generateVideoSummary] 逐字稿共 ${transcript.length} 字元，分為 ${chunks.length} 段處理`);
      
      const summarySchema = {
        type: 'object' as const,
        properties: {
          summaries: {
            type: 'array' as const,
            items: {
              type: 'object' as const,
              properties: {
                timestamp: { type: 'string' as const },
                seconds: { type: 'number' as const },
                title: { type: 'string' as const },
                content: { type: 'string' as const },
              },
              required: ['timestamp', 'seconds', 'title', 'content'],
              additionalProperties: false,
            }
          }
        },
        required: ['summaries'],
        additionalProperties: false,
      };
      
      // 每段各自摘要
      const allSummaries: Array<{ timestamp: string; seconds: number; title: string; content: string }> = [];
      
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const isLastChunk = i === chunks.length - 1;
        const pointsPerChunk = chunks.length === 1 ? 10 : (isLastChunk ? 3 : 2);
        
        try {
          const response = await invokeLLM({
            messages: [
              {
                role: 'system',
                content: `你是一位專業的課程內容整理專家。請將以下影片逐字稿片段整理為 ${pointsPerChunk} 個重點摘要，每個摘要需包含對應的影片時間點。

輸出 JSON 格式，包含一個陣列 summaries，每個元素有：
- timestamp: 時間點字串（格式："00:01:23"）
- seconds: 時間點秒數（整數）
- title: 此段重點標題（中文，15字以內）
- content: 此段內容摘要（中文，50-100字）

講義標題：${material.title}（第 ${i+1}/${chunks.length} 段）`
              },
              {
                role: 'user',
                content: chunk
              }
            ],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'video_summary',
                strict: true,
                schema: summarySchema,
              }
            }
          });
          
          const parsed = JSON.parse(response.choices[0].message.content);
          if (parsed.summaries && Array.isArray(parsed.summaries)) {
            allSummaries.push(...parsed.summaries);
          }
        } catch (err: any) {
          console.error(`[generateVideoSummary] 第 ${i+1} 段摘要失敗:`, err.message);
          // 繼續處理其他段
        }
      }
      
      // 按時間點排序
      allSummaries.sort((a, b) => a.seconds - b.seconds);
      
      const summaryJson = JSON.stringify({ summaries: allSummaries });
      
      await db.update(teacherMaterials)
        .set({ videoSummary: summaryJson })
        .where(eq(teacherMaterials.id, input.id));
      
      return { success: true, summary: { summaries: allSummaries } };
    }),

  // 取得 Forge Storage 上傳憑證（讓前端直接上傳大音檔到 S3，繞過代理層 413 限制）
  getAudioUploadToken: protectedProcedure
    .input(z.object({ filename: z.string() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const { ENV } = await import('../_core/env');
      const ext = input.filename.split('.').pop() || 'mp3';
      const fileKey = `audio-uploads/${ctx.user.id}_${Date.now()}.${ext}`;
      return {
        forgeApiUrl: ENV.forgeApiUrl,
        forgeApiKey: ENV.forgeApiKey,
        fileKey,
      };
    }),
});
// ==================== 講義內容管理 =====================

export const materialContentsRouter = router({
  // 獲取常見問題列表（根據老師 ID，按教材分組）
  getFAQsByTeacher: publicProcedure
    .input(z.object({
      teacherId: z.number(),
      courseId: z.number().optional(), // 限定某課程的教材
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 1. 獲取該老師的所有教材（若有 courseId 則只取該課程的教材）
      const whereCondition = input.courseId
        ? and(eq(teacherMaterials.lectureTeacherId, input.teacherId), eq(teacherMaterials.courseId, input.courseId))
        : eq(teacherMaterials.lectureTeacherId, input.teacherId);
      const materialsRaw = await db
        .select()
        .from(teacherMaterials)
        .where(whereCondition);

      // 依 sortOrder 排序：有設定的排序編號優先，再依標題自然排序
      const chineseNums: Record<string, number> = {
        '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
        '六': 6, '七': 7, '八': 8, '九': 9, '十': 10,
        '十一': 11, '十二': 12, '十三': 13, '十四': 14, '十五': 15,
        '十六': 16, '十七': 17, '十八': 18, '十九': 19, '二十': 20,
      };
      const extractChapterNum = (title: string): number => {
        const prefixMatch = title.match(/^(\d+)[_\s]/);
        if (prefixMatch) return parseInt(prefixMatch[1], 10);
        const chapterMatch = title.match(/第([一-龥十二三四五六七八九]+)章/);
        if (chapterMatch && chineseNums[chapterMatch[1]] !== undefined) return chineseNums[chapterMatch[1]];
        return 9999;
      };
      const materials = [...materialsRaw].sort((a, b) => {
        const sortA = a.sortOrder || 0;
        const sortB = b.sortOrder || 0;
        if (sortA > 0 && sortB > 0) return sortA - sortB;
        if (sortA > 0) return -1;
        if (sortB > 0) return 1;
        return extractChapterNum(a.title || '') - extractChapterNum(b.title || '');
      });

      // 2. 獲取每個教材的常見問題
      const materialsWithFAQs = await Promise.all(
        materials.map(async (material) => {
          const faqs = await db
            .select({
              id: qaCache.id,
              question: qaCache.question,
              answer: qaCache.answer,
              hitCount: qaCache.hitCount,
            })
            .from(qaCache)
            .where(
              and(
                eq(qaCache.category, 'learning_material'),
                eq(qaCache.contextType, 'material_id'),
                eq(qaCache.contextId, String(material.id))
              )
            )
            .orderBy(desc(qaCache.hitCount));

          return {
            material: {
              id: material.id,
              title: material.title,
              fileName: material.fileName,
              videoUrl: material.videoUrl || null,
            },
            faqs,
            count: faqs.length,
          };
        })
      );

      // 3. 獲取熱門問題（該老師所有教材的 TOP 4）
      const materialIds = materials.map(m => String(m.id));
      const topFAQs = materialIds.length > 0 ? await db
        .select({
          id: qaCache.id,
          question: qaCache.question,
          answer: qaCache.answer,
          hitCount: qaCache.hitCount,
          materialId: qaCache.contextId,
        })
        .from(qaCache)
        .where(
          and(
            eq(qaCache.category, 'learning_material'),
            eq(qaCache.contextType, 'material_id'),
            inArray(qaCache.contextId, materialIds)
          )
        )
        .orderBy(desc(qaCache.hitCount))
        .limit(4) : [];
      
      return {
        materials: materialsWithFAQs,
        topFAQs,
      };
    }),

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

  // 清除對話記錄（學生自己的）
  clearConversation: protectedProcedure
    .input(z.object({
      teacherId: z.number(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      await db
        .delete(materialConversations)
        .where(
          and(
            eq(materialConversations.userId, ctx.user.id),
            eq(materialConversations.lectureTeacherId, input.teacherId)
          )
        );
      
      return { success: true };
    }),

  // AI 對話（根據教材範圍回答問題）
  chat: protectedProcedure
    .input(z.object({
      teacherId: z.number(),
      materialIds: z.array(z.number()).optional(), // 如果為空，搜尋該老師的所有教材
      message: z.string().min(1), // 修改參數名稱從 question 改為 message
      image: z.string().optional(), // base64 截圖（data URL）
      conversationHistory: z.array(z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 1. 獲取老師資訊
      const [teacher] = await db.select().from(lectureTeachers).where(eq(lectureTeachers.id, input.teacherId));
      if (!teacher) {
        throw new TRPCError({ code: 'NOT_FOUND', message: '找不到該老師' });
      }

      // 2. 獲取教材列表
      let materials;
      if (input.materialIds && input.materialIds.length > 0) {
        materials = await db
          .select()
          .from(teacherMaterials)
          .where(
            and(
              eq(teacherMaterials.lectureTeacherId, input.teacherId),
              inArray(teacherMaterials.id, input.materialIds)
            )
          );
      } else {
        materials = await db
          .select()
          .from(teacherMaterials)
          .where(eq(teacherMaterials.lectureTeacherId, input.teacherId));
      }

      if (materials.length === 0) {
        throw new TRPCError({ code: 'NOT_FOUND', message: '找不到相關教材' });
      }

      // 3. 先搜尋快取
      const cachedResult = await db
        .select()
        .from(qaCache)
        .where(
          and(
            eq(qaCache.question, input.message.trim()),
            eq(qaCache.category, 'learning_material'),
            eq(qaCache.contextId, String(input.teacherId))
          )
        )
        .limit(1);

      if (cachedResult.length > 0) {
        const cache = cachedResult[0];
        // 更新快取命中次數
        await db
          .update(qaCache)
          .set({
            hitCount: (cache.hitCount || 0) + 1,
            lastHitAt: sql`CURRENT_TIMESTAMP`,
          })
          .where(eq(qaCache.id, cache.id));

        // 返回快取結果
        return {
          answer: cache.answer,
          sources: [], // 快取中沒有储存 sources
        };
      }

      // 4. 搜尋相關章節（使用簡單字串分割實現關鍵字提取）
      const materialIds = materials.map(m => m.id);

      // ====== 快捷指令檢測：如果是「來個小測驗」、「舉個實例」等功能性指令，直接取教材內容出題 ======
      const quickActionPatterns = [
        { pattern: /來個小測驗/, type: 'quiz' },
        { pattern: /舉個實例/, type: 'example' },
        { pattern: /深入解釋/, type: 'explain' },
        { pattern: /相關概念/, type: 'related' },
      ];
      const matchedQuickAction = quickActionPatterns.find(a => a.pattern.test(input.message));

      if (matchedQuickAction) {
        // 快捷指令：隨機取教材中的內容來出題／舉例／解釋／相關概念
        const allContentsForAction = await db
          .select()
          .from(materialContents)
          .where(inArray(materialContents.materialId, materialIds));

        if (allContentsForAction.length === 0) {
          return {
            answer: `抱歉，${teacher.name} 老師的教材尚未上傳內容，無法執行此操作。`,
            sources: [],
          };
        }

        // 隨機選取最多 5 個章節作為上下文
        const shuffledContents = [...allContentsForAction].sort(() => Math.random() - 0.5);
        const sampledContents = shuffledContents.slice(0, 5);

        const actionContext = sampledContents.map((content, index) => {
          const material = materials.find(m => m.id === content.materialId);
          return `【來源 ${index + 1}】\n教材：${material?.title || '未知'}\n章節：${content.chapterTitle || '未命名章節'}\n內容：\n${content.content}\n`;
        }).join('\n---\n\n');

        const { invokeLLM: invokeLLMForAction } = await import('../_core/llm');

        // ====== 小測驗：使用 JSON 格式，只含題目與選項（不含答案），答案另外儲存 ======
        if (matchedQuickAction.type === 'quiz') {
          const quizSystemPrompt = `你是 ${teacher.name} 老師的 AI 助教，專門幫助學生學習老師的教材內容。
重要規則：
- 只能使用以下講義內容出題
- 必須以 JSON 格式回覆，格式如下：
{
  "questions": [
    {
      "id": 1,
      "question": "題目內容",
      "options": { "A": "選項A", "B": "選項B", "C": "選項C", "D": "選項D" },
      "answer": "A",
      "explanation": "詳細解析說明"
    }
  ]
}
- 出 3 道選擇題，每題必須有 A、B、C、D 四個選項
- answer 欄位填入正確答案的字母（A、B、C 或 D）
- explanation 欄位填入詳細解析
- 不要輸出 JSON 以外的任何文字

講義內容：

${actionContext}`;

          const quizResponse = await invokeLLMForAction({
            messages: [
              { role: 'system', content: quizSystemPrompt },
              { role: 'user', content: '請根據講義內容出 3 道選擇題。' },
            ],
            response_format: { type: 'json_object' },
          });

          const quizRaw = quizResponse.choices[0]?.message?.content || '{}';
          let quizData: any = { questions: [] };
          try {
            quizData = JSON.parse(quizRaw);
          } catch (e) {
            console.error('Quiz JSON parse error:', e, quizRaw);
          }

          const actionSources = sampledContents.map(content => {
            const material = materials.find(m => m.id === content.materialId);
            return {
              materialTitle: material?.title || '未知',
              chapterTitle: content.chapterTitle || '未命名章節',
              content: content.content.substring(0, 200) + '...',
            };
          });

          // 儲存對話紀錄（含完整 quiz 資料，包括答案）
          try {
            await db.insert(materialConversations).values({
              userId: ctx.user.id,
              lectureTeacherId: input.teacherId,
              materialIds: input.materialIds ? JSON.stringify(input.materialIds) : null,
              question: input.message,
              answer: quizRaw,
              sources: JSON.stringify(actionSources),
              conversationContext: null,
              isAddedToCache: 0,
            });
          } catch (e) {
            console.error('儲存對話紀錄失敗:', e);
          }

          // 回傳時隱藏答案與解析，前端收到 quizData 後渲染互動式測驗
          const questionsWithoutAnswer = (quizData.questions || []).map((q: any) => ({
            id: q.id,
            question: q.question,
            options: q.options,
            // 不回傳 answer 和 explanation，等學生作答後再揭曉
          }));

          return {
            answer: `__QUIZ__${JSON.stringify({ questions: questionsWithoutAnswer, fullData: quizData.questions || [] })}`,
            sources: actionSources,
          };
        }

        // ====== 其他快捷指令（舉例、解釋、相關概念）======
        const actionPromptMap: Record<string, string> = {
          example: `請根據上面的講義內容，舉出一個具體的實際案例說明其中的重要概念。案例要生動、容易理解，並說明與講義內容的關聯。`,
          explain: `請根據上面的講義內容，詳細解釋其中最重要的概念、原則或知識點的內涵與重要性。用引導式教學，鼓勵學生思考。`,
          related: `請根據上面的講義內容，列出其中相互關聯的重要概念，並說明它們之間的關聯性與區別。`,
        };

        const actionUserPrompt = actionPromptMap[matchedQuickAction.type] || '';

        const actionMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
          {
            role: 'system',
            content: `你是 ${teacher.name} 老師的 AI 助教，專門幫助學生學習老師的教材內容。\n重要規則：\n- 只能使用以下講義內容來回答\n- 不要使用 Markdown 格式符號，使用純文字回答\n\n講義內容：\n\n${actionContext}`,
          },
          { role: 'user', content: actionUserPrompt },
        ];

        const actionResponse = await invokeLLMForAction({ messages: actionMessages });
        const actionAnswer = actionResponse.choices[0]?.message?.content || '抱歉，發生錯誤。';

        const actionSources = sampledContents.map(content => {
          const material = materials.find(m => m.id === content.materialId);
          return {
            materialTitle: material?.title || '未知',
            chapterTitle: content.chapterTitle || '未命名章節',
            content: content.content.substring(0, 200) + '...',
          };
        });

        // 儲存對話紀錄
        try {
          await db.insert(materialConversations).values({
            userId: ctx.user.id,
            lectureTeacherId: input.teacherId,
            materialIds: input.materialIds ? JSON.stringify(input.materialIds) : null,
            question: input.message,
            answer: actionAnswer,
            sources: JSON.stringify(actionSources),
            conversationContext: null,
            isAddedToCache: 0,
          });
        } catch (e) {
          console.error('儲存對話紀錄失敗:', e);
        }

        return { answer: actionAnswer, sources: actionSources };
      }

      // ====== 一般問題：繼續關鍵字搜尋 ======
      
      // 停用詞列表（擴充版）
      const stopWords = new Set([
        '有', '哪些', '是什麼', '什麼', '如何', '怎麼', '為什麼', '單', '呢', '的', '了', '在', '與', '和', '或', '及', '是', '有哪些',
        '吧', '吗', '啊', '呢', '請', '問', '我', '你', '他', '她', '就', '都', '也', '不', '了', '呢', '就', '要', '能', '會',
        '可', '以', '對', '從', '到', '被', '讓', '一個', '這個', '那個', '對於', '關於', '根據'
      ]);
      
      // 改良的中文關鍵字提取：只保留純中文字組成的 2-4 字詞語
      const message = input.message.trim();
      const keywordSet = new Set<string>();
      
      // 提取 2-4 字的純中文子串作為關鍵字
      for (let len = 2; len <= 4; len++) {
        for (let i = 0; i <= message.length - len; i++) {
          const chunk = message.substring(i, i + len);
          // 只保留全部是中文字的片段（不含標點、英文、數字）
          if (/^[\u4e00-\u9fa5]{2,4}$/.test(chunk) && !stopWords.has(chunk)) {
            keywordSet.add(chunk);
          }
        }
      }
      
      const keywords = Array.from(keywordSet);
      
      // 保留完整問題（移除停用詞後）
      let questionWithoutStopWords = input.message;
      stopWords.forEach(word => {
        questionWithoutStopWords = questionWithoutStopWords.replace(new RegExp(word, 'g'), '');
      });
      questionWithoutStopWords = questionWithoutStopWords.trim();
      // 如果沒有有效關鍵字，直接返回提示
      if (keywords.length === 0 && questionWithoutStopWords.length < 2) {
        return {
          answer: `抱歉，無法理解您的問題「${input.message}」。請使用更具體的關鍵字提問。`,
          sources: [],
        };
      }

      const allContents = await db
        .select()
        .from(materialContents)
        .where(inArray(materialContents.materialId, materialIds));

      // 優化的關鍵字匹配邏輯
      const matchedContents = allContents.filter(content => {
        const contentLower = content.content.toLowerCase();
        const titleLower = (content.chapterTitle || '').toLowerCase();
        
        // 優先匹配完整問題（去除停用詞後）
        const questionWithoutStopWords = keywords.join('');
        if (contentLower.includes(questionWithoutStopWords) || titleLower.includes(questionWithoutStopWords)) {
          return true;
        }
        
        // 要求至少匹配 50% 的關鍵字（至少 2 個，或全部如果只有 1-2 個）
        const minMatches = keywords.length <= 2 ? keywords.length : Math.ceil(keywords.length * 0.5);
        const matchCount = keywords.filter(keyword => 
          contentLower.includes(keyword) || titleLower.includes(keyword)
        ).length;
        
        return matchCount >= minMatches;
      });

      // 計算相關性分數（考慮章節標題和完整詞組匹配）
      const scored = matchedContents.map(content => {
        const contentLower = content.content.toLowerCase();
        const titleLower = (content.chapterTitle || '').toLowerCase();
        const questionWithoutStopWords = keywords.join('');
        
        let score = 0;
        
        // 完整詞組匹配（最高權重）
        if (contentLower.includes(questionWithoutStopWords)) {
          score += 100;
        }
        if (titleLower.includes(questionWithoutStopWords)) {
          score += 200; // 章節標題匹配權重更高
        }
        
        // 個別關鍵字匹配
        keywords.forEach(keyword => {
          const contentMatches = (contentLower.match(new RegExp(keyword, 'g')) || []).length;
          const titleMatches = (titleLower.match(new RegExp(keyword, 'g')) || []).length;
          
          score += contentMatches * 1; // 內容匹配：1 分
          score += titleMatches * 5;   // 標題匹配：5 分
        });
        
        return { ...content, score };
      });

      // 排序並限制數量（取前 5 個最相關的章節）
      const topContents = scored.sort((a, b) => b.score - a.score).slice(0, 5);

      // 如果搜尋不到相關內容，改用一般知識回答，並告知用戶教材中沒有相關內容
      const noMaterialContext = topContents.length === 0;
      
      if (noMaterialContext) {
        // 沒有找到教材內容，先嘗試查詢六法資料庫，再使用一般知識回答
        const { invokeLLM: invokeLLMFallback } = await import('../_core/llm');
        
        // 自動查詢六法資料庫（若問題涉及法條）
        const lawKeywordPatternFallback = /法條|第[\d一二三四五六七八九十百]+條|民法|刑法|商法|憲法|行政法|公司法|票據法|海商法|保險法|土地法|著作權法|專利法|商標法|消費者保護法|勞動基準法|刑事訴訟法|民事訴訟法|行政訴訟法|法規|條文|立法/;
        let fallbackLawContext = '';
        if (lawKeywordPatternFallback.test(input.message)) {
          try {
            const lawNameMatch = input.message.match(/(民法|刑法|商法|憲法|行政法|公司法|票據法|海商法|保險法|土地法|著作權法|專利法|商標法|消費者保護法|勞動基準法|刑事訴訟法|民事訴訟法|行政訴訟法)/);
            const articleNoMatch = input.message.match(/第([\d一二三四五六七八九十百]+)條/);
            const searchLawName = lawNameMatch ? lawNameMatch[1] : '全部法規';
            const searchKeyword = articleNoMatch ? articleNoMatch[1] : input.message.substring(0, 30);
            const lawResults = await searchLawArticles(searchLawName, searchKeyword, 5);
            if (lawResults.length > 0) {
              fallbackLawContext = `\n\n【六法全書資料庫查詢結果】\n` + 
                lawResults.map(a => `${a.lawName} ${a.articleNo}：${a.content}`).join('\n\n');
            }
          } catch (e) {
            console.error('查詢六法資料庫失敗:', e);
          }
        }
        
        const fallbackMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
          {
            role: 'system',
            content: `你是 ${teacher.name} 老師的 AI 助教，專門輔助學生學習老師的教材內容。

重要規則：
0. 如果學生說「你好」、「謝謝」、「你是誰」等基本招呼，請自然回應並鼓勵學生提問教材問題。
1. 先判斷學生的問題是否與老師的教材科目有關（包括該科目的相關知識、學術問題、考試問題等）。
2. 如果問題涉及法條，請使用以下六法全書資料庫內容來回答，不要拒絕。${fallbackLawContext}
3. 如果問題與教材科目完全無關（例如：問天氣、娛樂八卦等），回覆：「這個問題超出我的學習輔助範圍，我只能協助您解決與${teacher.name}老師教材相關的學習問題。請問我教材中的內容吧！」
4. 如果問題與教材科目相關（但教材中沒有提到），回覆：「教材中沒有提到這部分，我可以試著為您解答」，再用一般知識回答。
5. 使用純文字，不要使用 Markdown 格式符號。`,
          },
        ];
        
        if (input.conversationHistory) {
          fallbackMessages.push(...input.conversationHistory.map(msg => ({
            role: msg.role === 'user' ? 'user' as const : 'assistant' as const,
            content: msg.content,
          })));
        }
        if (input.image) {
          fallbackMessages.push({
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: input.image, detail: 'high' } },
              { type: 'text', text: input.message },
            ] as any,
          });
        } else {
          fallbackMessages.push({ role: 'user', content: input.message });
        }
        
        const fallbackResponse = await invokeLLMFallback({ messages: fallbackMessages });
        const fallbackAnswer = fallbackResponse.choices[0]?.message?.content || '教材中沒有提到這部分，請直接詢問老師。';
        
        // 儲存對話紀錄
        try {
          await db.insert(materialConversations).values({
            userId: ctx.user.id,
            lectureTeacherId: input.teacherId,
            materialIds: input.materialIds ? JSON.stringify(input.materialIds) : null,
            question: input.message,
            answer: fallbackAnswer,
            sources: JSON.stringify([]),
            conversationContext: input.conversationHistory ? JSON.stringify(input.conversationHistory) : null,
            isAddedToCache: 0,
          });
        } catch (e) {
          console.error('儲存對話紀錄失敗:', e);
        }
        
        return {
          answer: fallbackAnswer,
          sources: [],
        };
      }

      // 5. 構建上下文
      const context = topContents.map((content, index) => {
        const material = materials.find(m => m.id === content.materialId);
        return `【來源 ${index + 1}】
教材：${material?.title || '未知'}
章節：${content.chapterTitle || '未命名章節'}
內容：
${content.content}
`;
      }).join('\n---\n\n');

      // 6. 自動查詢六法資料庫（若問題涉及法條）
      const lawKeywordPattern = /法條|第[\d一二三四五六七八九十百]+條|民法|刑法|商法|憲法|行政法|公司法|票據法|海商法|保險法|土地法|著作權法|專利法|商標法|消費者保護法|勞動基準法|刑事訴訟法|民事訴訟法|行政訴訟法|法規|條文|立法/;
      let lawArticleContext = '';
      if (lawKeywordPattern.test(input.message)) {
        try {
          // 提取關鍵字：法規名稱和條號
          const lawNameMatch = input.message.match(/(民法|刑法|商法|憲法|行政法|公司法|票據法|海商法|保險法|土地法|著作權法|專利法|商標法|消費者保護法|勞動基準法|刑事訴訟法|民事訴訟法|行政訴訟法)/);
          const articleNoMatch = input.message.match(/第([\d一二三四五六七八九十百]+)條/);
          const searchLawName = lawNameMatch ? lawNameMatch[1] : '全部法規';
          const searchKeyword = articleNoMatch ? articleNoMatch[1] : input.message.substring(0, 30);
          
          const lawResults = await searchLawArticles(searchLawName, searchKeyword, 5);
          if (lawResults.length > 0) {
            lawArticleContext = `\n\n【六法全書資料庫查詢結果】\n` + 
              lawResults.map(a => `${a.lawName} ${a.articleNo}：${a.content}`).join('\n\n');
          }
        } catch (e) {
          console.error('查詢六法資料庫失敗:', e);
        }
      }

      // 7. 調用 LLM
      const { invokeLLM } = await import('../_core/llm');
      
      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        {
          role: 'system',
          content: `你是 ${teacher.name} 老師的 AI 助教，專門幫助學生學習老師的教材內容。
**重要規則**：
- 如果學生說「你好」、「謝謝」、「謝謝你」、「你是誰」、「我可以問你問題嗎」等基本招呼或自我介紹，請自然回應並鼓勵學生提問教材問題
- 優先使用以下講義內容來回答問題
- 如果問題涉及法條，可以使用下方的六法全書資料庫內容來補充說明
- 回答時直接說「根據講義內容」或「根據民法第X條」，不要說「你提供的」
- **絕對禁止**使用 Markdown 格式符號, 使用純文字回答
- 只拒絕真正與教材完全無關的閒聊（如問天氣、娛樂八卦等）

講義內容：

${context}${lawArticleContext}

回答格式要求：
1. 優先根據講義內容回答，法條可補充引用
2. 回答後標註來源（講義章節或法條條號）
3. 使用引導式教學，鼓勵學生思考
4. 如果講義和法條資料庫都沒有相關內容，才說明無法回答
5. **使用純文字**，不要使用任何 Markdown 格式符號`,
        },
      ];

      // 添加對話歷史
      if (input.conversationHistory) {
        messages.push(...input.conversationHistory.map(msg => ({
          role: msg.role === 'user' ? 'user' as const : 'assistant' as const,
          content: msg.content,
        })));
      }

      // 添加當前問題（如果有截圖，使用多模態內容）
      if (input.image) {
        messages.push({
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: input.image, detail: 'high' } },
            { type: 'text', text: input.message },
          ] as any,
        });
      } else {
        messages.push({
          role: 'user',
          content: input.message,
        });
      }

      const response = await invokeLLM({ messages });
      const answer = response.choices[0]?.message?.content || '抱歉，我無法回答這個問題。';

      // 7. 準備來源資訊
      const sources = topContents.map(content => {
        const material = materials.find(m => m.id === content.materialId);
        return {
          materialTitle: material?.title || '未知',
          chapterTitle: content.chapterTitle || '未命名章節',
          content: content.content.substring(0, 200) + '...', // 只返回前 200 字
        };
      });

      // 8. 儲存對話紀錄到資料庫
      let conversationId: number | null = null;
      try {
        console.log('[DEBUG] Inserting conversation record...');
        const result = await db.insert(materialConversations).values({
          userId: ctx.user.id,
          lectureTeacherId: input.teacherId,
          materialIds: input.materialIds ? JSON.stringify(input.materialIds) : null,
          question: input.message,
          answer,
          sources: JSON.stringify(sources),
          conversationContext: input.conversationHistory ? JSON.stringify(input.conversationHistory) : null,
          isAddedToCache: 0,
        });
        console.log('[DEBUG] Insert result:', result);
        // Drizzle ORM 返回格式：[{ insertId: number, affectedRows: number }]
        if (Array.isArray(result) && result.length > 0) {
          conversationId = result[0].insertId;
        } else if ((result as any).insertId) {
          conversationId = (result as any).insertId;
        }
        console.log('[DEBUG] Conversation ID:', conversationId);
      } catch (error) {
        console.error('儲存對話紀錄失敗:', error);
        // 不影響主流程，繼續返回結果
      }

      // 9. 自動加入快取（滿足條件）
      const shouldCache = 
        input.message.trim().length <= 100 && // 問題不太長
        answer.length > 0 && // 有有效回答
        !answer.includes('抱歉') && // 不是錯誤訊息
        !answer.includes('找不到'); // 不是找不到內容

      if (shouldCache) {
        try {
          await db.insert(qaCache).values({
            question: input.message.trim(),
            answer,
            category: 'learning_material',
            contextType: 'teacher_id',
            contextId: String(input.teacherId),
            qualityScore: 3, // 預設品質評分
            hitCount: 0,
            tokensSaved: 0,
            conversationId,
            createdBy: ctx.user.id,
          });

          // 更新對話紀錄的快取狀態
          if (conversationId) {
            await db
              .update(materialConversations)
              .set({ isAddedToCache: 1 })
              .where(eq(materialConversations.id, conversationId));
          }
        } catch (error) {
          console.error('加入快取失敗:', error);
          // 不影響主流程
        }
      }

            // 10. 扣點（智能書本問問題扣 1 點）
      try {
        const { deductUserCredits } = await import('../db');
        await deductUserCredits(ctx.user.id, 1, 'tutor_chat_book', '智能書本問問題 -1 點');
      } catch { /* 扣點失敗不影響回答 */ }

      // 11. 返回結果（包含來源章節）
      return {
        answer,
        sources,
      };
    }),
});
// ==================== 對話紀錄管理 ====================

export const materialConversationRouter = router({
  // 獲取近期學習的老師（用戶自己的近期對話記錄）
  getRecentTeachers: protectedProcedure
    .input(z.object({ limit: z.number().optional().default(3) }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const limit = input?.limit ?? 3;

      // 查詢該用戶最近使用過的老師（去重，取最新的）
      const recentConvs = await db
        .select({
          lectureTeacherId: materialConversations.lectureTeacherId,
          lastUsedAt: sql<string>`MAX(${materialConversations.createdAt})`,
        })
        .from(materialConversations)
        .where(eq(materialConversations.userId, ctx.user.id))
        .groupBy(materialConversations.lectureTeacherId)
        .orderBy(desc(sql`MAX(${materialConversations.createdAt})`))
        .limit(limit);

      if (recentConvs.length === 0) return [];

      // 取得老師詳細資訊
      const teacherIds = recentConvs.map(r => r.lectureTeacherId);
      const teacherList = await db
        .select()
        .from(lectureTeachers)
        .where(inArray(lectureTeachers.id, teacherIds));

      // 合併資料，保持最近使用順序
      return recentConvs.map(conv => {
        const teacher = teacherList.find(t => t.id === conv.lectureTeacherId);
        return {
          teacherId: conv.lectureTeacherId,
          lastUsedAt: conv.lastUsedAt,
          teacherName: teacher?.name || '未知老師',
          teacherDescription: teacher?.description || '',
          teacherAvatar: teacher?.avatarUrl || null,
        };
      });
    }),

  // 獲取對話紀錄列表（管理員）
  list: protectedProcedure
    .input(z.object({
      lectureTeacherId: z.number().optional(), // 篩選老師
      userId: z.number().optional(), // 篩選學生
      startDate: z.string().optional(), // 開始日期
      endDate: z.string().optional(), // 結束日期
      page: z.number().default(1), // 頁碼
      pageSize: z.number().default(20), // 每頁筆數
    }).optional())
    .query(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以查看對話紀錄' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 構建篩選條件
      const conditions = [];
      if (input?.lectureTeacherId) {
        conditions.push(eq(materialConversations.lectureTeacherId, input.lectureTeacherId));
      }
      if (input?.userId) {
        conditions.push(eq(materialConversations.userId, input.userId));
      }
      if (input?.startDate) {
        conditions.push(sql`${materialConversations.createdAt} >= ${input.startDate}`);
      }
      if (input?.endDate) {
        conditions.push(sql`${materialConversations.createdAt} <= ${input.endDate}`);
      }

      // 獲取總數
      const totalQuery = conditions.length > 0 
        ? db.select({ count: sql<number>`count(*)` }).from(materialConversations).where(and(...conditions))
        : db.select({ count: sql<number>`count(*)` }).from(materialConversations);
      const [{ count: total }] = await totalQuery;

      // 獲取分頁資料
      const page = input?.page || 1;
      const pageSize = input?.pageSize || 20;
      const offset = (page - 1) * pageSize;

      let query = db
        .select({
          id: materialConversations.id,
          userId: materialConversations.userId,
          lectureTeacherId: materialConversations.lectureTeacherId,
          materialIds: materialConversations.materialIds,
          question: materialConversations.question,
          answer: materialConversations.answer,
          sources: materialConversations.sources,
          conversationContext: materialConversations.conversationContext,
          isAddedToCache: materialConversations.isAddedToCache,
          createdAt: materialConversations.createdAt,
        })
        .from(materialConversations)
        .orderBy(desc(materialConversations.createdAt))
        .limit(pageSize)
        .offset(offset);

      if (conditions.length > 0) {
        query = query.where(and(...conditions)) as any;
      }

      const rawConversations = await query;

      // Parse sources from JSON string to array for each conversation
      const conversations = rawConversations.map(conv => ({
        ...conv,
        sources: (() => {
          if (!conv.sources) return [];
          if (Array.isArray(conv.sources)) return conv.sources;
          try { return JSON.parse(conv.sources as string); } catch { return []; }
        })(),
      }));

      return {
        conversations,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      };
    }),

  // 獲取單個對話詳情
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以查看對話紀錄' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const [conversation] = await db
        .select()
        .from(materialConversations)
        .where(eq(materialConversations.id, input.id))
        .limit(1);

      if (!conversation) {
        throw new TRPCError({ code: 'NOT_FOUND', message: '對話紀錄不存在' });
      }

      // Parse sources from JSON string to array
      return {
        ...conversation,
        sources: (() => {
          if (!conversation.sources) return [];
          if (Array.isArray(conversation.sources)) return conversation.sources;
          try { return JSON.parse(conversation.sources as string); } catch { return []; }
        })(),
      };
    }),

  // 獲取統計資訊
  getStats: protectedProcedure
    .input(z.object({
      lectureTeacherId: z.number().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }).optional())
    .query(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以查看統計資訊' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 構建篩選條件
      const conditions = [];
      if (input?.lectureTeacherId) {
        conditions.push(eq(materialConversations.lectureTeacherId, input.lectureTeacherId));
      }
      if (input?.startDate) {
        conditions.push(sql`${materialConversations.createdAt} >= ${input.startDate}`);
      }
      if (input?.endDate) {
        conditions.push(sql`${materialConversations.createdAt} <= ${input.endDate}`);
      }

      // 總對話數
      const totalQuery = conditions.length > 0 
        ? db.select({ count: sql<number>`count(*)` }).from(materialConversations).where(and(...conditions))
        : db.select({ count: sql<number>`count(*)` }).from(materialConversations);
      const [{ count: totalConversations }] = await totalQuery;

      // 獨立學生數
      const uniqueUsersQuery = conditions.length > 0
        ? db.select({ count: sql<number>`count(distinct ${materialConversations.userId})` }).from(materialConversations).where(and(...conditions))
        : db.select({ count: sql<number>`count(distinct ${materialConversations.userId})` }).from(materialConversations);
      const [{ count: uniqueUsers }] = await uniqueUsersQuery;

      // 常見問題（前 10 個）
      const frequentQuestionsQuery = conditions.length > 0
        ? db.select({ 
            question: materialConversations.question, 
            count: sql<number>`count(*)` 
          })
          .from(materialConversations)
          .where(and(...conditions))
          .groupBy(materialConversations.question)
          .orderBy(desc(sql`count(*)`))
          .limit(10)
        : db.select({ 
            question: materialConversations.question, 
            count: sql<number>`count(*)` 
          })
          .from(materialConversations)
          .groupBy(materialConversations.question)
          .orderBy(desc(sql`count(*)`))
          .limit(10);
      const frequentQuestions = await frequentQuestionsQuery;

      return {
        totalConversations,
        uniqueUsers,
        frequentQuestions,
      };
    }),

  // 刪除對話紀錄
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以刪除對話紀錄' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      await db.delete(materialConversations).where(eq(materialConversations.id, input.id));
      
      return { success: true };
    }),

  // 加入快取：將對話 Q&A 寫入 qa_cache
  addToCache: protectedProcedure
    .input(z.object({
      id: z.number(),              // materialConversation ID
      qualityScore: z.number().min(1).max(5).optional().default(4),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以加入快取' });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 取得對話紀錄
      const [conv] = await db
        .select()
        .from(materialConversations)
        .where(eq(materialConversations.id, input.id))
        .limit(1);

      if (!conv) {
        throw new TRPCError({ code: 'NOT_FOUND', message: '對話紀錄不存在' });
      }

      if (conv.isAddedToCache) {
        throw new TRPCError({ code: 'CONFLICT', message: '此對話已加入快取' });
      }

      // 寫入 qa_cache
      await db.insert(qaCache).values({
        question: conv.question,
        answer: conv.answer,
        category: 'learning_material',
        contextType: 'teacher_id',
        contextId: String(conv.lectureTeacherId),
        qualityScore: input.qualityScore,
        hitCount: 0,
        tokensSaved: 0,
        source: 'teacher',
      });

      // 更新對話紀錄的 isAddedToCache 標誌
      await db
        .update(materialConversations)
        .set({ isAddedToCache: 1 })
        .where(eq(materialConversations.id, input.id));

      return { success: true };
    }),

  // 批次加入快取
  batchAddToCache: protectedProcedure
    .input(z.object({
      ids: z.array(z.number()).min(1).max(100),
      qualityScore: z.number().min(1).max(5).optional().default(4),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以批次加入快取' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 取得所有未加入快取的對話
      const convs = await db
        .select()
        .from(materialConversations)
        .where(and(
          inArray(materialConversations.id, input.ids),
          eq(materialConversations.isAddedToCache, 0)
        ));

      if (convs.length === 0) {
        return { success: true, added: 0, skipped: input.ids.length };
      }

      // 批次寫入 qa_cache
      await db.insert(qaCache).values(
        convs.map(conv => ({
          question: conv.question,
          answer: conv.answer,
          category: 'learning_material' as const,
          contextType: 'teacher_id',
          contextId: String(conv.lectureTeacherId),
          qualityScore: input.qualityScore,
          hitCount: 0,
          tokensSaved: 0,
          source: 'teacher',
        }))
      );

      // 批次更新 isAddedToCache 標誌
      await db
        .update(materialConversations)
        .set({ isAddedToCache: 1 })
        .where(inArray(materialConversations.id, convs.map(c => c.id)));

      return { success: true, added: convs.length, skipped: input.ids.length - convs.length };
    }),

  // 批次移除快取（將 isAddedToCache 重設為 0，不刪除 qa_cache 中的資料）
  batchRemoveFromCache: protectedProcedure
    .input(z.object({
      ids: z.array(z.number()).min(1).max(100),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員可以批次移除快取標記' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      await db
        .update(materialConversations)
        .set({ isAddedToCache: 0 })
        .where(inArray(materialConversations.id, input.ids));

      return { success: true, removed: input.ids.length };
    }),
});

// ==================== 收藏回答管理 ====================

export const savedAnswersRouter = router({
  // 收藏回答
  save: protectedProcedure
    .input(z.object({
      lectureTeacherId: z.number(),
      materialId: z.number().optional(),
      question: z.string(),
      answer: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 自動偵測科目標籤（用關鍵字比對）
      const subjectKeywords: Record<string, string[]> = {
        '民法': ['民法', '民事', '債權', '物權', '繼承', '親屬', '侵權', '契約', '買賣', '賟價'],
        '刑法': ['刑法', '刑事', '犯罪', '刑罰', '故意', '過失', '共犯', '強盜', '詐欺', '貢禜'],
        '行政法': ['行政法', '行政法概要', '行政處分', '行政訴訟', '公法', '行政機關', '行政程序', '行政救濟', '行政罰', '行政命令', '行政契約', '公務員'],
        '憲法': ['憲法', '基本權', '大法官', '違憲', '人民權利', '基本人權'],
        '商法': ['商法', '公司法', '票據法', '保險法', '海商法', '商業登記'],
        '民事訴訟法': ['民事訴訟', '民訴', '起訴', '判決', '上訴', '強制執行'],
        '刑事訴訟法': ['刑事訴訟', '刑訴', '偵查', '起訴', '辯護', '搜索'],
        '管理學': ['管理學', '管理', 'SWOT', 'PDCA', '組織', '領導', '決策', '策略管理'],
        '行銷學': ['行銷', '市場', '消費者', '品牌', '定價', '通路', '促銷', 'STP', '4P'],
        '財務管理': ['財務', '財管', '資本', '股票', '債券', '投資', '報酬率', 'NPV', 'IRR'],
        '會計學': ['會計', '財報', '資產負債', '損益', '現金流量', '分錄', '帳戶', '折舊'],
        '經濟學': ['經濟', '供需', '市場均衡', '彈性', 'GDP', '通膨', '貨幣政策', '財政政策'],
        '統計學': ['統計', '機率', '抽樣', '假設檢定', '迴歸', '變異數', '標準差'],
        '護理學': ['護理', '護士', '病患', '醫療', '臨床', '護理評估', '護理計畫'],
        '藥學': ['藥學', '藥物', '藥理', '藥劑', '處方', '副作用'],
        '記帳士': ['記帳士', '記帳', '稅務', '營業稅', '所得稅', '稅法'],
        '地政': ['地政', '土地', '地籍', '地價', '土地登記', '不動產'],
        '國文': ['國文', '作文', '文言文', '白話文', '修辭', '文學'],
        '英文': ['英文', '英語', '文法', '閱讀', '寫作', 'grammar', 'vocabulary'],
        '數學': ['數學', '微積分', '線性代數', '微分', '積分', '矩陣', '向量'],
        '物理': ['物理', '力學', '電磁學', '量子', '熱力學', '光學'],
        '化學': ['化學', '有機化學', '無機化學', '分子式', '化學反應'],
        '生物學': ['生物學', '細胞', '遗傳', 'DNA', '演化', '生態'],
        '計算機科學': ['程式', '演算法', '資料結構', '資料庫', 'SQL', '網路', '操作系統'],
      };
      
      const text = `${input.question} ${input.answer}`;
      // 計分制：找出關鍵字命中最多的科目，避免因迭代順序造成誤判
      let detectedSubject: string | null = null;
      let maxScore = 0;
      for (const [subject, keywords] of Object.entries(subjectKeywords)) {
        // 優先完整科目名稱命中（加權 3 分）
        const exactMatch = text.includes(subject) ? 3 : 0;
        // 關鍵字命中數量（每個 1 分）
        const kwScore = keywords.filter(kw => text.includes(kw)).length;
        const totalScore = exactMatch + kwScore;
        if (totalScore > maxScore) {
          maxScore = totalScore;
          detectedSubject = subject;
        }
      }
      // 分數太低（只有 1 分）時不確定，不標記
      if (maxScore < 2) detectedSubject = null;
      
      const [result] = await db.insert(savedAnswers).values({
        userId: ctx.user.id,
        lectureTeacherId: input.lectureTeacherId,
        materialId: input.materialId || null,
        question: input.question,
        answer: input.answer,
        subject: detectedSubject,
      });
      
      return { success: true, id: result.insertId, subject: detectedSubject };
    }),

  // 取消收藏
  unsave: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // 確認是本人的收藏
      const [existing] = await db
        .select()
        .from(savedAnswers)
        .where(and(eq(savedAnswers.id, input.id), eq(savedAnswers.userId, ctx.user.id)))
        .limit(1);
      
      if (!existing) {
        throw new TRPCError({ code: 'NOT_FOUND', message: '找不到該收藏' });
      }
      
      await db.delete(savedAnswers).where(eq(savedAnswers.id, input.id));
      return { success: true };
    }),

  // 批次刪除收藏
  unsaveMany: protectedProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      if (input.ids.length === 0) return { success: true, deleted: 0 };
      await db.delete(savedAnswers).where(
        and(
          inArray(savedAnswers.id, input.ids),
          eq(savedAnswers.userId, ctx.user.id)
        )
      );
      return { success: true, deleted: input.ids.length };
    }),
  // 查詢收藏清單
  list: protectedProcedure
    .input(z.object({
      lectureTeacherId: z.number().optional(),
      page: z.number().default(1),
      pageSize: z.number().default(50),
      search: z.string().optional(),
      subject: z.string().optional(),
    }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const conditions: any[] = [eq(savedAnswers.userId, ctx.user.id)];
      if (input?.lectureTeacherId) {
        conditions.push(eq(savedAnswers.lectureTeacherId, input.lectureTeacherId));
      }
      if (input?.subject) {
        conditions.push(eq(savedAnswers.subject, input.subject));
      }
      if (input?.search) {
        const searchTerm = `%${input.search}%`;
        conditions.push(or(
          like(savedAnswers.question, searchTerm),
          like(savedAnswers.answer, searchTerm)
        )!);
      }
      
      const page = input?.page || 1;
      const pageSize = input?.pageSize || 50;
      const offset = (page - 1) * pageSize;
      
      const [{ count: total }] = await db
        .select({ count: sql<number>`count(*)` })
        .from(savedAnswers)
        .where(and(...conditions));
      
      const items = await db
        .select()
        .from(savedAnswers)
        .where(and(...conditions))
        .orderBy(desc(savedAnswers.createdAt))
        .limit(pageSize)
        .offset(offset);
      
      // 取得所有科目標籤（不受搜尋和科目篩選影響）
      const allSubjectRows = await db
        .select({ subject: savedAnswers.subject })
        .from(savedAnswers)
        .where(eq(savedAnswers.userId, ctx.user.id));
      const allSubjects = Array.from(new Set(allSubjectRows.map(i => i.subject).filter(Boolean))) as string[];
      
      return { items, total: Number(total), page, pageSize, totalPages: Math.ceil(Number(total) / pageSize), allSubjects };
    }),

  // 檢查某個問題是否已收藏
  checkSaved: protectedProcedure
    .input(z.object({
      lectureTeacherId: z.number(),
      question: z.string(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      
      const [existing] = await db
        .select({ id: savedAnswers.id })
        .from(savedAnswers)
        .where(
          and(
            eq(savedAnswers.userId, ctx.user.id),
            eq(savedAnswers.lectureTeacherId, input.lectureTeacherId),
            sql`${savedAnswers.question} = ${input.question}`
          )
        )
        .limit(1);
      
      return { isSaved: !!existing, savedId: existing?.id || null };
    }),
});

// ==================== 清除對話 ====================
// 清除對話功能整合到 materialContentsRouter 中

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

// ==================== 字幕協作校對系統 ====================
export const transcriptCorrectionRouter = router({
  // 學生：儲存個人字幕校正（只有自己看得到）
  savePersonalEdit: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      lineIndex: z.number(),
      timestamp: z.string(),
      originalText: z.string(),
      correctedText: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const userId = ctx.user.id;
      // 檢查是否已有此行的校正
      const existing = await db.execute(
        sql`SELECT id FROM student_transcript_edits WHERE user_id=${userId} AND material_id=${input.materialId} AND line_index=${input.lineIndex} LIMIT 1`
      );
      const existingRow = (existing[0] as any[])?.[0];
      if (existingRow) {
        await db.execute(
          sql`UPDATE student_transcript_edits SET corrected_text=${input.correctedText}, updated_at=NOW() WHERE id=${existingRow.id}`
        );
      } else {
        await db.execute(
          sql`INSERT INTO student_transcript_edits (user_id, material_id, line_index, original_text, corrected_text, timestamp) VALUES (${userId}, ${input.materialId}, ${input.lineIndex}, ${input.originalText}, ${input.correctedText}, ${input.timestamp})`
        );
      }
      return { success: true };
    }),

  // 學生：取得自己對某教材的所有個人校正
  getMyEdits: protectedProcedure
    .input(z.object({ materialId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const userId = ctx.user.id;
      const rows = await db.execute(
        sql`SELECT * FROM student_transcript_edits WHERE user_id=${userId} AND material_id=${input.materialId}`
      );
      return (rows[0] as any[]) || [];
    }),

  // 學生：提交字幕校正申請給管理者審核
  submitCorrectionRequest: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      lineIndex: z.number(),
      timestamp: z.string(),
      originalText: z.string(),
      correctedText: z.string(),
      reason: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const userId = ctx.user.id;

      // 檢查同一行字幕是否已有 pending 記錄（任何人送審皆鎖定）
      const existing = await db.execute(
        sql`SELECT id FROM transcript_correction_requests WHERE material_id = ${input.materialId} AND line_index = ${input.lineIndex} AND status = 'pending' LIMIT 1`
      );
      // db.execute 回傳 [rows, fields]，existing[0] 才是資料陣列
      if ((existing[0] as any[]).length > 0) {
        throw new TRPCError({ code: 'CONFLICT', message: '此行字幕已有待審核的校正申請，請等待審核完成後再送審' });
      }

      await db.execute(
        sql`INSERT INTO transcript_correction_requests (user_id, material_id, line_index, timestamp, original_text, corrected_text, reason) VALUES (${userId}, ${input.materialId}, ${input.lineIndex}, ${input.timestamp}, ${input.originalText}, ${input.correctedText}, ${input.reason || null})`
      );
      return { success: true };
    }),

  // 管理者：取得審核清單
  adminGetRequests: protectedProcedure
    .input(z.object({
      status: z.enum(['pending', 'approved', 'rejected']).optional().default('pending'),
      page: z.number().optional().default(1),
      pageSize: z.number().optional().default(20),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const offset = (input.page - 1) * input.pageSize;
      const rows = await db.execute(
        sql`SELECT r.*, u.name as student_name, m.title as material_title
            FROM transcript_correction_requests r
            LEFT JOIN users u ON r.user_id = u.id
            LEFT JOIN teacher_materials m ON r.material_id = m.id
            WHERE r.status = ${input.status}
            ORDER BY r.created_at DESC
            LIMIT ${input.pageSize} OFFSET ${offset}`
      );
      const countRows = await db.execute(
        sql`SELECT COUNT(*) as total FROM transcript_correction_requests WHERE status = ${input.status}`
      );
      return {
        items: (rows[0] as any[]) || [],
        total: Number((countRows[0] as any[])?.[0]?.total || 0),
      };
    }),

  // 管理者：審核通過（正式覆蓋字幕）
  adminApprove: protectedProcedure
    .input(z.object({
      requestId: z.number(),
      reviewNote: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 取得申請資料
      const reqRows = await db.execute(
        sql`SELECT * FROM transcript_correction_requests WHERE id = ${input.requestId}`
      );
      const req = (reqRows[0] as any[])?.[0];
      if (!req) throw new TRPCError({ code: 'NOT_FOUND' });

      // 取得教材逐字稿
      const matRows = await db.execute(
        sql`SELECT transcript FROM teacher_materials WHERE id = ${req.material_id}`
      );
      const mat = (matRows[0] as any[])?.[0];
      if (mat?.transcript) {
        // 替換對應行
        const lines = mat.transcript.split('\n');
        if (lines[req.line_index] !== undefined) {
          const tsMatch = lines[req.line_index].match(/^(\[\d{2}:\d{2}:\d{2}\])\s*/);
          if (tsMatch) {
            lines[req.line_index] = `${tsMatch[1]} ${req.corrected_text}`;
          } else {
            lines[req.line_index] = req.corrected_text;
          }
          const newTranscript = lines.join('\n');
          await db.execute(
            sql`UPDATE teacher_materials SET transcript = ${newTranscript} WHERE id = ${req.material_id}`
          );
        }
      }

      // 若管理員有提供校正後文字，使用管理員的版本
      const finalText = input.correctedText || req.corrected_text;
      if (mat?.transcript) {
        const lines2 = mat.transcript.split('\n');
        if (lines2[req.line_index] !== undefined) {
          const tsMatch2 = lines2[req.line_index].match(/^(\[\d{2}:\d{2}:\d{2}\])\s*/);
          if (tsMatch2) {
            lines2[req.line_index] = `${tsMatch2[1]} ${finalText}`;
          } else {
            lines2[req.line_index] = finalText;
          }
          const newTranscript2 = lines2.join('\n');
          await db.execute(
            sql`UPDATE teacher_materials SET transcript = ${newTranscript2} WHERE id = ${req.material_id}`
          );
        }
      }
      // 更新審核狀態
      await db.execute(
        sql`UPDATE transcript_correction_requests SET status='approved', reviewed_by=${ctx.user.id}, reviewed_at=NOW(), review_note=${input.reviewNote || null} WHERE id = ${input.requestId}`
      );
      // 審核通過後贈送送審學生 1 點積分
      await grantPointForCorrection(db, req.user_id, '教材字幕校正審核通過贈點', 'subtitle_correction', input.requestId);
      return { success: true };
    }),

  // 管理者：批次審核通過
  adminBatchApprove: protectedProcedure
    .input(z.object({
      requestIds: z.array(z.number()).min(1),
      reviewNote: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      let successCount = 0;
      for (const requestId of input.requestIds) {
        try {
          // 取得申請資料
          const reqRows = await db.execute(
            sql`SELECT * FROM transcript_correction_requests WHERE id = ${requestId}`
          );
          const req = (reqRows[0] as any[])?.[0];
          if (!req) continue;
          // 更新逐字稿
          const matRows = await db.execute(
            sql`SELECT transcript FROM teacher_materials WHERE id = ${req.material_id}`
          );
          const mat = (matRows[0] as any[])?.[0];
          if (mat?.transcript) {
            const lines = mat.transcript.split('\n');
            if (lines[req.line_index] !== undefined) {
              const tsMatch = lines[req.line_index].match(/^(\[\d{2}:\d{2}:\d{2}\])\s*/);
              if (tsMatch) {
                lines[req.line_index] = `${tsMatch[1]} ${req.corrected_text}`;
              } else {
                lines[req.line_index] = req.corrected_text;
              }
              const newTranscript = lines.join('\n');
              await db.execute(
                sql`UPDATE teacher_materials SET transcript = ${newTranscript} WHERE id = ${req.material_id}`
              );
            }
          }
          await db.execute(
            sql`UPDATE transcript_correction_requests SET status='approved', reviewed_by=${ctx.user.id}, reviewed_at=NOW(), review_note=${input.reviewNote || null} WHERE id = ${requestId}`
          );
          // 批次審核通過後贈送送審學生 1 點
          await grantPointForCorrection(db, req.user_id, '教材字幕校正審核通過贈點', 'subtitle_correction', requestId);
          successCount++;
        } catch (e) {
          console.error(`批次審核通過失敗 requestId=${requestId}`, e);
        }
      }
      return { success: true, count: successCount };
    }),

  // 查詢字幕校正請求狀態（學生端輪詢用）
  getCorrectionStatus: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      lineIndexes: z.array(z.number()),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { statuses: {} };
      const rows = await db.execute(
        sql`SELECT line_index, status FROM transcript_correction_requests WHERE material_id = ${input.materialId} AND user_id = ${ctx.user.id} AND line_index IN (${sql.raw(input.lineIndexes.join(','))}) ORDER BY created_at DESC`
      );
      const statuses: Record<number, string> = {};
      for (const row of (rows[0] as any[])) {
        if (!statuses[row.line_index]) {
          statuses[row.line_index] = row.status;
        }
      }
      return { statuses };
    }),

  // 公開：查詢指定教材所有 pending 送審行（字幕鎖定用）
  getPendingLines: publicProcedure
    .input(z.object({
      materialId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { lines: [] };
      const rows = await db.execute(
        sql`SELECT line_index, corrected_text, original_text, timestamp FROM transcript_correction_requests WHERE material_id=${input.materialId} AND status='pending' ORDER BY line_index ASC`
      );
      const lines = (rows[0] as any[]).map((r: any) => ({
        lineIndex: r.line_index,
        correctedText: r.corrected_text,
        originalText: r.original_text,
        timestamp: r.timestamp,
      }));
      return { lines };
    }),

  // 公開：查詢指定教材所有已審核通過的行（顯示「已訂正」標籤）
  getApprovedLines: publicProcedure
    .input(z.object({
      materialId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { lines: [] };
      const rows = await db.execute(
        sql`SELECT line_index, corrected_text, timestamp FROM transcript_correction_requests WHERE material_id=${input.materialId} AND status='approved' ORDER BY reviewed_at DESC`
      );
      // 同一行可能有多筆審核記錄，取最新的
      const lineMap: Record<number, string> = {};
      for (const r of (rows[0] as any[])) {
        if (lineMap[r.line_index] === undefined) {
          lineMap[r.line_index] = r.corrected_text;
        }
      }
      const lines = Object.entries(lineMap).map(([lineIndex, correctedText]) => ({
        lineIndex: Number(lineIndex),
        correctedText,
      }));
      return { lines };
    }),

  // 管理者直接覆蓋教材字幕（不走送審流程）
  adminOverwriteLine: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      lineIndex: z.number(),
      newText: z.string().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以直接覆蓋字幕' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 取得目前字幕（正確欄位名為 transcript）
      const rows = await db.execute(
        sql`SELECT transcript FROM teacher_materials WHERE id=${input.materialId}`
      );
      const material = (rows[0] as any[])[0];
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到教材' });
      const lines: string[] = (material.transcript || '').split('\n');
      if (input.lineIndex < 0 || input.lineIndex >= lines.length) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '字幕行索引超出範圍' });
      }
      // 保留時間戳，只替換文字部分
      const originalLine = lines[input.lineIndex];
      const timestampMatch = originalLine.match(/^(\[\d{2}:\d{2}:\d{2}\]\s*)/);
      const prefix = timestampMatch ? timestampMatch[1] : '';
      lines[input.lineIndex] = prefix + input.newText;
      const newTranscript = lines.join('\n');
      await db.execute(
        sql`UPDATE teacher_materials SET transcript=${newTranscript} WHERE id=${input.materialId}`
      );
      // 回傳更新後的行文字，讓前端可以即時更新顯示
      return { success: true, updatedLine: lines[input.lineIndex], lineIndex: input.lineIndex };
    }),
});

// 輔助函數：審核通過後贈送送審學生 1 點積分（並寫入 log）
async function grantPointForCorrection(
  db: any,
  userId: number,
  reason: string = '字幕校正審核通過贈點',
  refType: string = 'subtitle_correction',
  refId?: number
): Promise<void> {
  try {
    // UPSERT user_points
    await db.execute(
      sql`INSERT INTO user_points (user_id, points, created_at, updated_at) VALUES (${userId}, 1, NOW(), NOW())
          ON DUPLICATE KEY UPDATE points = points + 1, updated_at = NOW()`
    );
    // 取得更新後的餘額
    const balRows = await db.execute(
      sql`SELECT points FROM user_points WHERE user_id = ${userId} LIMIT 1`
    );
    const balance = (balRows[0] as any[])?.[0]?.points ?? 1;
    // 寫入明細 log
    if (refId !== undefined) {
      await db.execute(
        sql`INSERT INTO user_points_log (user_id, delta, balance, reason, ref_type, ref_id, created_at)
            VALUES (${userId}, 1, ${balance}, ${reason}, ${refType}, ${refId}, NOW())`
      );
    } else {
      await db.execute(
        sql`INSERT INTO user_points_log (user_id, delta, balance, reason, ref_type, created_at)
            VALUES (${userId}, 1, ${balance}, ${reason}, ${refType}, NOW())`
      );
    }
  } catch (e) {
    console.error('[grantPointForCorrection] 贈點失敗', e);
  }
}
