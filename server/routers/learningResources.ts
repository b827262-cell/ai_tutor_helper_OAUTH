import { z } from "zod";
import { router, publicProcedure, protectedProcedure } from "../_core/trpc";
import * as db from "../db";
import { teachers, books, courses, teacherBooks, teacherCourses } from "../../drizzle/schema";
import { eq, like, or, and, desc, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

/**
 * 學習資源管理 Router
 * 包含師資、書籍、課程的 CRUD 操作
 */
export const learningResourcesRouter = router({
  // ==================== 師資管理 ====================
  teachers: router({
    // 列出所有師資
    list: publicProcedure
      .input(
        z.object({
          search: z.string().optional(),
          category: z.string().optional(),
          limit: z.number().min(1).max(100).default(20),
          offset: z.number().min(0).default(0),
        }).optional().default({})
      )
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Database connection failed',
          });
        }
        const conditions = [];
        
        if (input.search) {
          conditions.push(
            or(
              like(teachers.name, `%${input.search}%`),
              like(teachers.aliases, `%${input.search}%`),
              like(teachers.specialties, `%${input.search}%`)
            )
          );
        }
        
        if (input.category) {
          conditions.push(like(teachers.categories, `%${input.category}%`));
        }

        const results = await dbInstance
          .select()
          .from(teachers)
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(teachers.createdAt))
          .limit(input.limit)
          .offset(input.offset);

        // 添加書籍和課程統計
        const itemsWithCounts = await Promise.all(
          results.map(async (teacher) => {
            // 統計書籍數量（使用 author 欄位匹配）
            const booksCount = await dbInstance
              .select({ count: sql<number>`count(*)` })
              .from(books)
              .where(eq(books.author, teacher.name));
            
            // 統計課程數量（使用 instructor 欄位匹配）
            const coursesCount = await dbInstance
              .select({ count: sql<number>`count(*)` })
              .from(courses)
              .where(eq(courses.instructor, teacher.name));
            
            return {
              ...teacher,
              booksCount: booksCount[0]?.count || 0,
              coursesCount: coursesCount[0]?.count || 0,
            };
          })
        );

        const total = await dbInstance
          .select({ count: sql<number>`count(*)` })
          .from(teachers)
          .where(conditions.length > 0 ? and(...conditions) : undefined);

        return {
          items: itemsWithCounts,
          total: total[0]?.count || 0,
        };
      }),

    // 獲取單個師資詳情
    getById: publicProcedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Database connection failed',
          });
        }
        const result = await dbInstance
          .select()
          .from(teachers)
          .where(eq(teachers.id, input.id))
          .limit(1);

        if (result.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "師資不存在",
          });
        }

        // 獲取相關書籍
        const relatedBooks = await dbInstance
          .select({
            id: books.id,
            title: books.title,
            coverImage: books.coverImage,
            productUrl: books.productUrl,
          })
          .from(teacherBooks)
          .innerJoin(books, eq(teacherBooks.bookId, books.id))
          .where(eq(teacherBooks.teacherId, input.id));

        // 獲取相關課程
        const relatedCourses = await dbInstance
          .select({
            id: courses.id,
            title: courses.title,
            courseType: courses.courseType,
            productUrl: courses.productUrl,
          })
          .from(teacherCourses)
          .innerJoin(courses, eq(teacherCourses.courseId, courses.id))
          .where(eq(teacherCourses.teacherId, input.id));

        return {
          ...result[0],
          relatedBooks,
          relatedCourses,
        };
      }),

    // 新增師資（管理員）
    create: protectedProcedure
      .input(
        z.object({
          name: z.string().min(1),
          aliases: z.string().optional(),
          education: z.string().optional(),
          experience: z.string().optional(),
          specialties: z.string().optional(),
          categories: z.string().optional(),
          introduction: z.string().optional(),
          photoUrl: z.string().optional(),
          sourceUrl: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以新增師資",
          });
        }

        const result = await db.createTeacher(input);
        return result;
      }),

    // 更新師資（管理員）
    update: protectedProcedure
      .input(
        z.object({
          id: z.string(),
          name: z.string().min(1).optional(),
          aliases: z.string().optional(),
          education: z.string().optional(),
          experience: z.string().optional(),
          specialties: z.string().optional(),
          categories: z.string().optional(),
          introduction: z.string().optional(),
          photoUrl: z.string().optional(),
          sourceUrl: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以更新師資",
          });
        }

        const { id, ...updateData } = input;
        const result = await db.updateTeacher(id, updateData);
        return result;
      }),

    // 刪除師資（管理員）
    delete: protectedProcedure
      .input(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以刪除師資",
          });
        }

        await db.deleteTeacher(input.id);
        return { success: true };
      }),
  }),

  // ==================== 書籍管理 ====================
  books: router({
    // 列出所有書籍
    list: publicProcedure
      .input(
        z.object({
          search: z.string().optional(),
          category: z.string().optional(),
          examType: z.string().optional(),
          limit: z.number().min(1).max(100).default(20),
          offset: z.number().min(0).default(0),
        })
      )
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Database connection failed',
          });
        }
        const conditions = [];
        
        if (input.search) {
          conditions.push(
            or(
              like(books.title, `%${input.search}%`),
              like(books.author, `%${input.search}%`)
            )
          );
        }
        
        if (input.category) {
          conditions.push(like(books.category, `%${input.category}%`));
        }

        if (input.examType) {
          conditions.push(like(books.examType, `%${input.examType}%`));
        }

        const results = await dbInstance
          .select()
          .from(books)
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(books.createdAt))
          .limit(input.limit)
          .offset(input.offset);

        const total = await dbInstance
          .select({ count: sql<number>`count(*)` })
          .from(books)
          .where(conditions.length > 0 ? and(...conditions) : undefined);

        return {
          items: results,
          total: total[0]?.count || 0,
        };
      }),

    // 獲取單本書籍詳情
    getById: publicProcedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Database connection failed',
          });
        }
        const result = await dbInstance
          .select()
          .from(books)
          .where(eq(books.id, input.id))
          .limit(1);

        if (result.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "書籍不存在",
          });
        }

        // 獲取相關師資
        const relatedTeachers = await dbInstance
          .select({
            id: teachers.id,
            name: teachers.name,
            photoUrl: teachers.photoUrl,
          })
          .from(teacherBooks)
          .innerJoin(teachers, eq(teacherBooks.teacherId, teachers.id))
          .where(eq(teacherBooks.bookId, input.id));

        return {
          ...result[0],
          relatedTeachers,
        };
      }),

    // 新增書籍（管理員）
    create: protectedProcedure
      .input(
        z.object({
          title: z.string().min(1),
          author: z.string().optional(),
          category: z.string().optional(),
          examType: z.string().optional(),
          description: z.string().optional(),
          tableOfContents: z.string().optional(),
          coverImage: z.string().optional(),
          productUrl: z.string().optional(),
          sourceWebsite: z.string().optional(),
          teacherIds: z.array(z.string()).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以新增書籍",
          });
        }

        const { teacherIds, ...bookData } = input;
        const result = await db.createBook(bookData, teacherIds);
        return result;
      }),

    // 更新書籍（管理員）
    update: protectedProcedure
      .input(
        z.object({
          id: z.string(),
          title: z.string().min(1).optional(),
          author: z.string().optional(),
          category: z.string().optional(),
          examType: z.string().optional(),
          description: z.string().optional(),
          tableOfContents: z.string().optional(),
          coverImage: z.string().optional(),
          productUrl: z.string().optional(),
          sourceWebsite: z.string().optional(),
          teacherIds: z.array(z.string()).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以更新書籍",
          });
        }

        const { id, teacherIds, ...updateData } = input;
        const result = await db.updateBook(id, updateData, teacherIds);
        return result;
      }),

    // 刪除書籍（管理員）
    delete: protectedProcedure
      .input(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以刪除書籍",
          });
        }

        await db.deleteBook(input.id);
        return { success: true };
      }),
  }),

  // ==================== 課程管理 ====================
  courses: router({
    // 列出所有課程
    list: publicProcedure
      .input(
        z.object({
          search: z.string().optional(),
          category: z.string().optional(),
          courseType: z.string().optional(),
          examType: z.string().optional(),
          limit: z.number().min(1).max(100).default(20),
          offset: z.number().min(0).default(0),
        })
      )
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Database connection failed',
          });
        }
        const conditions = [];
        
        if (input.search) {
          conditions.push(
            or(
              like(courses.title, `%${input.search}%`),
              like(courses.instructor, `%${input.search}%`)
            )
          );
        }
        
        if (input.category) {
          conditions.push(like(courses.category, `%${input.category}%`));
        }

        if (input.courseType) {
          conditions.push(eq(courses.courseType, input.courseType));
        }

        if (input.examType) {
          conditions.push(like(courses.examType, `%${input.examType}%`));
        }

        const results = await dbInstance
          .select()
          .from(courses)
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(courses.createdAt))
          .limit(input.limit)
          .offset(input.offset);

        const total = await dbInstance
          .select({ count: sql<number>`count(*)` })
          .from(courses)
          .where(conditions.length > 0 ? and(...conditions) : undefined);

        return {
          items: results,
          total: total[0]?.count || 0,
        };
      }),

    // 獲取單個課程詳情
    getById: publicProcedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Database connection failed',
          });
        }
        const result = await dbInstance
          .select()
          .from(courses)
          .where(eq(courses.id, input.id))
          .limit(1);

        if (result.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "課程不存在",
          });
        }

        // 獲取相關師資
        const relatedTeachers = await dbInstance
          .select({
            id: teachers.id,
            name: teachers.name,
            photoUrl: teachers.photoUrl,
          })
          .from(teacherCourses)
          .innerJoin(teachers, eq(teacherCourses.teacherId, teachers.id))
          .where(eq(teacherCourses.courseId, input.id));

        return {
          ...result[0],
          relatedTeachers,
        };
      }),

    // 新增課程（管理員）
    create: protectedProcedure
      .input(
        z.object({
          title: z.string().min(1),
          instructor: z.string().optional(),
          courseType: z.enum(["video", "audio", "live", "recording"]).optional(),
          category: z.string().optional(),
          examType: z.string().optional(),
          targetAudience: z.string().optional(),
          syllabus: z.string().optional(),
          duration: z.string().optional(),
          previewUrl: z.string().optional(),
          productUrl: z.string().optional(),
          sourceWebsite: z.string().optional(),
          teacherIds: z.array(z.string()).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以新增課程",
          });
        }

        const { teacherIds, ...courseData } = input;
        const result = await db.createCourse(courseData, teacherIds);
        return result;
      }),

    // 更新課程（管理員）
    update: protectedProcedure
      .input(
        z.object({
          id: z.string(),
          title: z.string().min(1).optional(),
          instructor: z.string().optional(),
          courseType: z.enum(["video", "audio", "live", "recording"]).optional(),
          category: z.string().optional(),
          examType: z.string().optional(),
          targetAudience: z.string().optional(),
          syllabus: z.string().optional(),
          duration: z.string().optional(),
          previewUrl: z.string().optional(),
          productUrl: z.string().optional(),
          sourceWebsite: z.string().optional(),
          teacherIds: z.array(z.string()).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以更新課程",
          });
        }

        const { id, teacherIds, ...updateData } = input;
        const result = await db.updateCourse(id, updateData, teacherIds);
        return result;
      }),

    // 刪除課程（管理員）
    delete: protectedProcedure
      .input(z.object({ id: z.string() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員可以刪除課程",
          });
        }

        await db.deleteCourse(input.id);
        return { success: true };
      }),
  }),

  // ==================== 推薦功能 ====================
  recommend: router({
    // 根據關鍵字推薦書籍和課程
    byKeywords: publicProcedure
      .input(
        z.object({
          keywords: z.array(z.string()),
          limit: z.number().min(1).max(20).default(5),
        })
      )
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Database connection failed',
          });
        }
        const searchPattern = input.keywords.join("|");
        
        // 推薦書籍
        const recommendedBooks = await dbInstance
          .select()
          .from(books)
          .where(
            or(
              like(books.title, `%${searchPattern}%`),
              like(books.category, `%${searchPattern}%`),
              like(books.examType, `%${searchPattern}%`)
            )
          )
          .limit(input.limit);

        // 推薦課程
        const recommendedCourses = await dbInstance
          .select()
          .from(courses)
          .where(
            or(
              like(courses.title, `%${searchPattern}%`),
              like(courses.category, `%${searchPattern}%`),
              like(courses.examType, `%${searchPattern}%`)
            )
          )
          .limit(input.limit);

        return {
          books: recommendedBooks,
          courses: recommendedCourses,
        };
      }),
  }),
});
