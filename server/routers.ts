import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import {
  createQuestion,
  getQuestionById,
  getQuestionsByUserId,
  updateQuestion,
  createSolution,
  getSolutionsByQuestionId,
  createTag,
  getAllTags,
  getTagByName,
  addTagToQuestion,
  getTagsByQuestionId,
  getQuestionsByTagId,
} from "./db";
import { storagePut } from "./storage";
import { processUploadedFile } from "./fileProcessor";
import { splitMultiQuestions, solveQuestion, checkOllamaHealth } from "./ollama";
import { nanoid } from "nanoid";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // Ollama health check
  ollama: router({
    health: publicProcedure.query(async () => {
      const isHealthy = await checkOllamaHealth();
      return { healthy: isHealthy };
    }),
  }),

  // Question management
  question: router({
    // Upload and create question
    upload: protectedProcedure
      .input(
        z.object({
          fileData: z.string(), // base64 encoded file
          fileName: z.string(),
          mimeType: z.string(),
          subject: z.string().optional(),
          difficulty: z.enum(["easy", "medium", "hard"]).optional(),
          questionType: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          // Decode base64 file data
          const buffer = Buffer.from(input.fileData, 'base64');

          // Process file to extract text
          const { text, fileType } = await processUploadedFile(buffer, input.mimeType);

          // Upload file to S3
          const fileKey = `${ctx.user.id}/questions/${nanoid()}-${input.fileName}`;
          const { url: fileUrl } = await storagePut(fileKey, buffer, input.mimeType);

          // Try to split multi-questions
          const subQuestions = await splitMultiQuestions(text);
          const isMultiQuestion = subQuestions.length > 1 ? 1 : 0;

          // Create question record
          const questionId = await createQuestion({
            userId: ctx.user.id,
            title: input.fileName,
            content: text,
            fileUrl,
            fileKey,
            fileType,
            fileName: input.fileName,
            subject: input.subject,
            difficulty: input.difficulty,
            questionType: input.questionType,
            isMultiQuestion,
            subQuestions: subQuestions.length > 1 ? subQuestions : undefined,
          });

          return {
            questionId,
            content: text,
            isMultiQuestion,
            subQuestions: subQuestions.length > 1 ? subQuestions : undefined,
          };
        } catch (error) {
          console.error('[Question Upload] Error:', error);
          throw new Error('Failed to upload and process question');
        }
      }),

    // Get question by ID
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const question = await getQuestionById(input.id);
        if (!question) {
          throw new Error('Question not found');
        }
        return question;
      }),

    // Get user's questions
    list: protectedProcedure
      .input(z.object({ limit: z.number().optional() }))
      .query(async ({ ctx, input }) => {
        return await getQuestionsByUserId(ctx.user.id, input.limit);
      }),

    // Update question metadata
    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          subject: z.string().optional(),
          difficulty: z.enum(["easy", "medium", "hard"]).optional(),
          questionType: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        await updateQuestion(input.id, {
          subject: input.subject,
          difficulty: input.difficulty,
          questionType: input.questionType,
        });
        return { success: true };
      }),

    // Get questions by tag
    getByTag: protectedProcedure
      .input(z.object({ tagId: z.number() }))
      .query(async ({ ctx, input }) => {
        return await getQuestionsByTagId(input.tagId, ctx.user.id);
      }),
  }),

  // Solution management
  solution: router({
    // Solve a question
    solve: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
          questionContent: z.string(),
          subject: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          const startTime = Date.now();

          // Generate solution using Ollama
          const { content, steps } = await solveQuestion(
            input.questionContent,
            input.subject
          );

          const responseTime = Date.now() - startTime;

          // Save solution to database
          const solutionId = await createSolution({
            questionId: input.questionId,
            userId: ctx.user.id,
            content,
            steps,
            model: 'qwen2.5:14b',
            responseTime,
          });

          return {
            solutionId,
            content,
            steps,
            responseTime,
          };
        } catch (error) {
          console.error('[Solution] Solve error:', error);
          throw new Error('Failed to generate solution');
        }
      }),

    // Get solutions for a question
    getByQuestionId: protectedProcedure
      .input(z.object({ questionId: z.number() }))
      .query(async ({ input }) => {
        return await getSolutionsByQuestionId(input.questionId);
      }),
  }),

  // Tag management
  tag: router({
    // Create a new tag
    create: protectedProcedure
      .input(
        z.object({
          name: z.string(),
          category: z.string().optional(),
          color: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        // Check if tag already exists
        const existing = await getTagByName(input.name);
        if (existing) {
          return { tagId: existing.id, existed: true };
        }

        const tagId = await createTag({
          name: input.name,
          category: input.category,
          color: input.color,
        });

        return { tagId, existed: false };
      }),

    // Get all tags
    list: protectedProcedure.query(async () => {
      return await getAllTags();
    }),

    // Add tag to question
    addToQuestion: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
          tagId: z.number(),
        })
      )
      .mutation(async ({ input }) => {
        await addTagToQuestion(input.questionId, input.tagId);
        return { success: true };
      }),

    // Get tags for a question
    getByQuestionId: protectedProcedure
      .input(z.object({ questionId: z.number() }))
      .query(async ({ input }) => {
        return await getTagsByQuestionId(input.questionId);
      }),
  }),
});

export type AppRouter = typeof appRouter;
