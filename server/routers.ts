import { z } from "zod";
import crypto from "crypto";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { router, publicProcedure, protectedProcedure, adminProcedure, teacherProcedure, assistantProcedure, TRPCError } from "./_core/trpc";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { learningMaterialsRouter, learningNotesRouter, auditoryHallRouter } from "./learningMaterials";
import { observable } from "@trpc/server/observable";
import { invokeLLM } from "./_core/llm-providers";
import * as db from "./db";
import { getDb } from "./db";
import { lawBookmarks, lawQuizMistakes, lawLearningHistory, examQuestions, practiceExams, questionBank, examPurchases, users, qaCache, userUsageStats, conversations, knowledgeBasePdfs, aiQuestionSources, knowledgeLearningSessions, knowledgeLearningTopics, knowledgeLearningMessages, pdfCategories } from "../drizzle/schema";
import { and, eq, desc, asc, sql, inArray } from "drizzle-orm";
import { generateResponse, solveQuestion, checkOllamaHealth, chatWithOllama } from "./ollama";
import { saveToCache } from "./qaCacheService";
import { calcDaysSince, formatDaysSince } from "./utils/dateUtils";

import { extractTextFromImageBuffer, processUploadedFile } from "./fileProcessor";
import { storagePut } from "./storage";
import { parsePdf } from "./pdfParser";
import { uploadPdfHandler, uploadPdfInputSchema } from "./knowledge-base-upload";
import {
  uploadKnowledgeHandler,
  uploadKnowledgeInputSchema,
  listKnowledgeHandler,
  listKnowledgeInputSchema,
  getKnowledgeByIdHandler,
  getKnowledgeByIdInputSchema,
  deleteKnowledgeHandler,
  deleteKnowledgeInputSchema,
  searchKnowledgeHandler,
  searchKnowledgeInputSchema,
} from "./knowledge-base-api";
import { announcementRouter } from "./routers/announcement";
import { calendarRouter } from "./routers/calendarRouter";
import { crawlerRouter } from "./routers/crawler";
import { recommendationRouter } from "./routers/recommendation";
import { getAuthUrl, getTokenFromCode, listFolders, listPdfFiles, downloadFile } from "./googleDrive";
import { bannerRouter } from "./routers/banner";
import { examDownloaderRouter } from "./examDownloader";
import { requirePermission, requireAnyPermission, hasPermission } from "./permissions";
import { ibrainPackageRouter } from "./routers/ibrainPackage";
import { learningResourcesRouter } from "./routers/learningResources";
import { userManagementRouter } from "./routers/userManagement";
import { studentQuestionsRouter } from "./routers/studentQuestions";
import { faqsRouter } from "./routers/faqs";
import { subjectCategoriesRouter } from "./routers/subjectCategories";
import { pointsRouter } from "./routers/points";
import { getRuleCost, getConversationLimit, invalidateCreditRulesCache } from "./creditRulesService";
import { teacherQuestionsRouter } from "./routers/teacherQuestions";
import { qaCacheAdminRouter } from "./routers/qaCacheAdminRouter";
import { subjectRouter, lectureTeacherRouter, teacherMaterialRouter, materialContentsRouter, materialConversationRouter, savedAnswersRouter, transcriptCorrectionRouter, lectureCourseRouter } from "./routers/lectureMaterialsRouter";
import { essayGradingRouter } from "./routers/essayGradingRouter";
import { essayManagementRouter } from "./essayManagementRouter";
import { parseQuestionsFromJson, isValidQuestionJson, extractTitleFromJson } from "./jsonQuestionParser";
import { studentLearningRouter } from "./routers/studentLearningRouter";
import { featureTogglesRouter } from "./routers/featureTogglesRouter";
import { adminConversationsRouter } from "./routers/adminConversationsRouter";
import { apiKeyRouter } from "./routers/apiKeyRouter";
import { aiSourcesRouter, aiExamsRouter, aiQuestionsRouter, aiStudentRouter } from "./routers/aiQuestionBankRouter";
import { realExamAdminRouter, realExamStudentRouter } from "./routers/realExamRouter";
import { smartBookAdminRouter, smartBookStudentRouter } from "./routers/smartBookRouter";
import { smartBookMarkdownRouter } from "./routers/smartBookMarkdownBuilder";
import { smartBookLearningRouter, smartBookLearningAdminRouter } from "./routers/smartBookLearningRouter";
import { readingAnalyticsRouter, readingAnalyticsAdminRouter } from "./routers/readingAnalyticsRouter";
import { bookAccessRouter } from "./routers/bookAccessRouter";
import { accountingRouter } from "./routers/accountingRouter";
import { lessonPointsAdminRouter, lessonPointsStudentRouter } from "./routers/lessonPointsRouter";
import { videoCourseAdminRouter, videoCourseStudentRouter, videoCourseQuestionRouter } from "./routers/videoCourseRouter";
import { ollamaRegionRouter } from "./routers/ollamaRegionRouter";
import { convertChineseRouter } from "./routers/convertChineseRouter";
import { examSetAdminRouter, examSetStudentRouter } from "./routers/examSetRouter";
import { checklistRouter } from "./routers/checklistRouter";
import { tutorSubjectsAdminRouter, tutorSubjectBooksAdminRouter, tutorSubjectExamSourcesAdminRouter, tutorSubjectVideoCoursesAdminRouter, tutorPublicRouter, tutorChatRouter, tutorAdminRecordsRouter, savedNotesRouter, aiClassroomRouter, aiClassroomAdminRouter } from "./routers/tutorRouter";
import { watermarkAdminRouter, watermarkPublicRouter, bookVoucherRouter } from "./routers/watermarkRouter";
import { smartSolveAdminRouter, smartSolveStudentRouter } from "./routers/smartSolveRouter";
import { pdfHighlightsRouter } from "./routers/pdfHighlightsRouter";
import { aiMsgHighlightsRouter } from "./routers/aiMsgHighlightsRouter";
import { pdfImageNotesRouter } from "./routers/pdfImageNotesRouter";
import { personaBookBindingRouter } from "./routers/personaBookBindingRouter";
import { adminContentConversationsRouter, adminContentWrongAnswersRouter, adminContentNotesRouter, adminContentHandscriptRouter, adminContentStatsRouter } from "./routers/adminContentOverviewRouter";
import { askTeacherStudentRouter, askTeacherAdminRouter } from "./routers/askTeacherRouter";
import { examSourceAdminRouter, examSourceStudentRouter } from "./routers/examSourceRouter";
import { quickButtonsAdminRouter, quickButtonsStudentRouter } from "./routers/quickButtonsRouter";
import { questionBankAdminRouter, questionBankStudentRouter } from "./routers/questionBankRouter";

// ==================== 輔助函數 ====================

// 批次拆解進度追蹤 Map
// 單個 PDF 背景拆解進度 Map
const singleExtractProgressMap = new Map<string, {
  pdfId: number;
  pdfTitle: string;
  status: 'running' | 'done' | 'error';
  currentBatch: number;
  totalBatches: number;
  message: string;
  result?: {
    success: boolean;
    previewQuestions?: any[];
    validationSummary?: any;
    pdfInfo?: any;
    error?: string;
  };
}>();

const batchExtractProgressMap = new Map<string, {
  current: number;
  total: number;
  done: boolean;
  results: Array<{ pdfId: number; pdfTitle: string; success: boolean; questionsCount?: number; error?: string }>;
  totalQuestionsSaved: number;
  message: string;
}>();

/**
 * 標題簡化函數：將長標題轉換為簡化格式
 * 例如：「中國醫藥大學114學年度學士後中醫學系入學招生考試 - 國文試題」
 * 簡化為：「114 年中國醫藥大學後中醫 - 國文」
 */
function simplifyExamTitle(fullTitle: string): string {
  // 提取年度（例如：114、113）
  const yearMatch = fullTitle.match(/(\d{3})\s*學年度/);
  const year = yearMatch ? yearMatch[1] : "";
  
  // 提取學校名稱（去掉「大學」、「學院」等後綴）
  let school = "";
  const schoolPatterns = [
    /(中國醫藥大學)/,
    /(台灣大學)/,
    /(清華大學)/,
    /(交通大學)/,
    /(成功大學)/,
    /([\u4e00-\u9fa5]+)大學/,
    /([\u4e00-\u9fa5]+)學院/,
  ];
  
  for (const pattern of schoolPatterns) {
    const match = fullTitle.match(pattern);
    if (match) {
      school = match[1].replace(/大學|學院/, "");
      break;
    }
  }
  
  // 提取系所或考試類型（例如：後中醫、轉學考、研究所）
  let examType = "";
  const examTypePatterns = [
    /(後中醫)/,
    /(學士後中醫)/,
    /(轉學考)/,
    /(研究所)/,
    /(碩士班)/,
    /([\u4e00-\u9fa5]+系)/,
    /([\u4e00-\u9fa5]+所)/,
  ];
  
  for (const pattern of examTypePatterns) {
    const match = fullTitle.match(pattern);
    if (match) {
      examType = match[1];
      break;
    }
  }
  
  // 提取科目（例如：國文、英文、數學）
  let subject = "";
  const subjectPatterns = [
    /[–-]\s*([\u4e00-\u9fa5]+)試題/,
    /[–-]\s*([\u4e00-\u9fa5]+)$/,
    /科目[:：]\s*([\u4e00-\u9fa5]+)/,
  ];
  
  for (const pattern of subjectPatterns) {
    const match = fullTitle.match(pattern);
    if (match) {
      subject = match[1];
      break;
    }
  }
  
  // 組合簡化標題
  const parts = [];
  if (year) parts.push(`${year} 年`);
  if (school) parts.push(school);
  if (examType) parts.push(examType);
  if (subject) parts.push(`- ${subject}`);
  
  // 如果無法提取資訊，返回原標題
  if (parts.length === 0) {
    return fullTitle;
  }
  
  return parts.join(" ");
}

export const appRouter = router({
  userManagement: userManagementRouter,
  studentQuestions: studentQuestionsRouter,
  faqs: faqsRouter,
  subjectCategories: subjectCategoriesRouter,
  points: pointsRouter,
  essayGrading: essayGradingRouter,
  teacherQuestions: teacherQuestionsRouter,
  qaCacheAdmin: qaCacheAdminRouter,
  essayManagement: essayManagementRouter,
  studentLearning: studentLearningRouter,
  // 講義知識庫
  subjects: subjectRouter,
  lectureTeachers: lectureTeacherRouter,
  teacherMaterials: teacherMaterialRouter,
  materialContents: materialContentsRouter,
  materialConversations: materialConversationRouter,
  savedAnswers: savedAnswersRouter,
  transcriptCorrections: transcriptCorrectionRouter,
  lectureCourses: lectureCourseRouter,
  system: systemRouter,
  featureToggles: featureTogglesRouter,
  apiKeys: apiKeyRouter,
  adminConversations: adminConversationsRouter,
  // ==================== 智能題庫 ====================
  aiSources: aiSourcesRouter,
  aiExams: aiExamsRouter,
  aiQuestions: aiQuestionsRouter,
  aiStudent: aiStudentRouter,

  // ==================== 真實考古題 ====================
  realExamAdmin: realExamAdminRouter,
  realExamStudent: realExamStudentRouter,
  // ==================== 智能書本 ====================
  smartBookAdmin: smartBookAdminRouter,
  smartBookStudent: smartBookStudentRouter,
  smartBookLearning: smartBookLearningRouter,
  smartBookLearningAdmin: smartBookLearningAdminRouter,
  smartBookMarkdown: smartBookMarkdownRouter,
  readingAnalytics: readingAnalyticsRouter,
  readingAnalyticsAdmin: readingAnalyticsAdminRouter,
  bookAccess: bookAccessRouter,

  // ==================== 智能題庫 ====================
  smartSolveAdmin: smartSolveAdminRouter,
  smartSolveStudent: smartSolveStudentRouter,

  // ==================== 引導式學習備課系統 ====================
  lessonPointsAdmin: lessonPointsAdminRouter,
  lessonPointsStudent: lessonPointsStudentRouter,

  // ==================== 智能影音 ====================
  videoCourseAdmin: videoCourseAdminRouter,
  videoCourseStudent: videoCourseStudentRouter,
  videoCourseQuestion: videoCourseQuestionRouter,

  // ==================== 會計實務助手 ====================
  accounting: accountingRouter,

  // ==================== Ollama 區域 IP 對應管理 ====================
  ollamaRegion: ollamaRegionRouter,

  // ==================== 簡繁轉換 ====================
  convertChinese: convertChineseRouter,

  // ==================== 考古題專區 ====================
  examSetAdmin: examSetAdminRouter,
  examSetStudent: examSetStudentRouter,

  // ==================== 網站檢核表 ====================
  checklist: checklistRouter,

  // ==================== AI 助教系統 ====================
  tutorSubjectsAdmin: tutorSubjectsAdminRouter,
  tutorSubjectBooksAdmin: tutorSubjectBooksAdminRouter,
  tutorSubjectExamSourcesAdmin: tutorSubjectExamSourcesAdminRouter,
  tutorSubjectVideoCoursesAdmin: tutorSubjectVideoCoursesAdminRouter,
  tutorPublic: tutorPublicRouter,
  tutorChat: tutorChatRouter,
  tutorAdminRecords: tutorAdminRecordsRouter,
  savedNotes: savedNotesRouter,
  aiClassroom: aiClassroomRouter,
  aiClassroomAdmin: aiClassroomAdminRouter,

  // ==================== PDF 螢光筆 ====================
  pdfHighlights: pdfHighlightsRouter,
  // ==================== AI 訊息螢光筆 ====================
  aiMsgHighlights: aiMsgHighlightsRouter,
  // ==================== PDF 圖片筆記 ====================
  pdfImageNotes: pdfImageNotesRouter,
  // ==================== AI 助教書本綁定 ====================
  personaBookBinding: personaBookBindingRouter,

  // ==================== 後台學生內容總覽 ====================
  adminContentConversations: router(adminContentConversationsRouter),
  adminContentWrongAnswers: router(adminContentWrongAnswersRouter),
  adminContentNotes: router(adminContentNotesRouter),
  adminContentHandscripts: router(adminContentHandscriptRouter),
  adminContentStats: router(adminContentStatsRouter),

  // ==================== 問老師功能 ====================
  askTeacher: askTeacherStudentRouter,
  askTeacherAdmin: askTeacherAdminRouter,

  // ==================== 考古題活題練習 ====================
  examSourceAdmin: examSourceAdminRouter,
  examSource: examSourceStudentRouter,

  // ==================== 自訂快捷按鈕 ====================
  quickButtonsAdmin: quickButtonsAdminRouter,
  quickButtons: quickButtonsStudentRouter,

  // ==================== 題庫中心 ====================
  questionBankAdmin: router(questionBankAdminRouter),
  questionBankCenter: router(questionBankStudentRouter),

  // ==================== 浮水印管理 ====================
  watermarkAdmin: watermarkAdminRouter,
  watermarkPublic: watermarkPublicRouter,
  bookVoucher: bookVoucherRouter,

  // ==================== 扣點規則管理 ====================
  creditRules: router({
    // 取得所有規則（管理員）
    getAll: protectedProcedure.query(async ({ ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const { creditRules: creditRulesTable } = await import('../drizzle/schema');
      const rows = await db2.select().from(creditRulesTable);
      return rows;
    }),
    // 更新規則
    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        pointCost: z.number().min(0).max(100),
        isEnabled: z.boolean(),
        conversationLimit: z.number().min(1).max(100).nullable().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
        const db2 = await getDb();
        if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
        const { creditRules: creditRulesTable } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        await db2.update(creditRulesTable)
          .set({
            pointCost: input.pointCost,
            isEnabled: input.isEnabled ? 1 : 0,
            conversationLimit: input.conversationLimit ?? null,
            updatedBy: ctx.user.id,
          })
          .where(eq(creditRulesTable.id, input.id));
        // 清除快取，讓新規則立即生效
        invalidateCreditRulesCache();
        return { success: true };
      }),
  }),

  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
    updateNickname: protectedProcedure
      .input(z.object({ nickname: z.string().min(1).max(50) }))
      .mutation(async ({ ctx, input }) => {
        await db.updateUser(ctx.user.id, { nickname: input.nickname });
        return { success: true, nickname: input.nickname };
      }),
    updateProfile: protectedProcedure
      .input(z.object({
        nickname: z.string().min(1).max(50).optional(),
        gender: z.enum(['male', 'female']).optional(),
        chatStyle: z.enum(['sister_kind', 'sister_strict', 'sister_funny', 'brother_kind', 'brother_strict', 'brother_funny']).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const updateData: Record<string, any> = {};
        if (input.nickname !== undefined) updateData.nickname = input.nickname;
        if (input.gender !== undefined) updateData.gender = input.gender;
        if (input.chatStyle !== undefined) updateData.chatStyle = input.chatStyle;
        await db.updateUser(ctx.user.id, updateData as any);
        return { success: true };
      }),
    // 標記用戶已閱讀扣點規則（首次登入彈窗確認後呼叫）
    markRulesSeen: protectedProcedure.mutation(async ({ ctx }) => {
      await db.updateUser(ctx.user.id, { isFirstLogin: 0 } as any);
      return { success: true };
    }),
    // 設定用戶身分（知識達/高點/購書者/試玩）
    setIdentity: protectedProcedure
      .input(z.object({
        identityType: z.enum(['ibrain', 'gaodian', 'book_buyer', 'trial']),
        memberAccount: z.string().optional(), // 帳號（知識達用身分證，高點用 Email）
        memberPassword: z.string().optional(), // 密碼（展示用，不儲存明文）
        voucherCode: z.string().optional(), // 購書憑證（購書者用）
      }))
      .mutation(async ({ ctx, input }) => {
        const database = await getDb();
        if (!database) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
        const { users: usersTable } = await import('../drizzle/schema');
        // 檢查是否已設定過身分（不重複贈點）
        const [currentUser] = await database.select({ identityType: usersTable.identityType }).from(usersTable).where(eq(usersTable.id, ctx.user.id)).limit(1);
        const alreadySet = currentUser?.identityType && currentUser.identityType !== 'unset';
        // 更新身分類型和帳號
        await database.update(usersTable).set({
          identityType: input.identityType,
          memberAccount: input.memberAccount || null,
        }).where(eq(usersTable.id, ctx.user.id));
        // 首次設定身分才贈點
        if (!alreadySet) {
          const settings = await db.getCreditsSystemSettings();
          let grantAmount = 0;
          let grantDesc = '';
          if (input.identityType === 'ibrain') {
            grantAmount = settings.ibrainGrantAmount;
            grantDesc = `知識達學員驗證贈點 ${grantAmount} 點`;
          } else if (input.identityType === 'gaodian') {
            grantAmount = settings.gaodianGrantAmount;
            grantDesc = `高點學員驗證贈點 ${grantAmount} 點`;
          } else if (input.identityType === 'book_buyer') {
            grantAmount = settings.bookBuyerGrantAmount;
            grantDesc = `購書者驗證贈點 ${grantAmount} 點`;
          } else if (input.identityType === 'trial') {
            grantAmount = settings.trialDailyGrantAmount;
            grantDesc = `試玩訪客贈點 ${grantAmount} 點`;
          }
          if (grantAmount > 0) {
            if (await db.canUseCreditTransactions()) {
              await db.addUserCredits(ctx.user.id, grantAmount, 'initial_grant', grantDesc);
            } else {
              console.warn("[auth.setIdentity] credit_transactions 缺表，跳過身分贈點");
            }
          }
        }
        return { success: true, identityType: input.identityType };
      }),
    // 取得側欄排序設定
    getSidebarOrder: protectedProcedure.query(async ({ ctx }) => {
      const db2 = await getDb();
      if (!db2) return { order: null, hidden: null };
      const { userPreferences } = await import('../drizzle/schema');
      let rows: Array<typeof userPreferences.$inferSelect> = [];
      try {
        rows = await db2.select().from(userPreferences).where(eq(userPreferences.userId, ctx.user.id)).limit(1);
      } catch (error: any) {
        if (error?.code === 'ER_NO_SUCH_TABLE' || String(error?.message ?? '').includes('user_preferences')) {
          return { order: null, hidden: null };
        }
        throw error;
      }
      if (rows.length === 0) return { order: null, hidden: null };
      let order: string[] | null = null;
      let hidden: string[] | null = null;
      try {
        if (rows[0].sidebarOrder) order = JSON.parse(rows[0].sidebarOrder) as string[];
      } catch {}
      try {
        if ((rows[0] as any).sidebarHidden) hidden = JSON.parse((rows[0] as any).sidebarHidden) as string[];
      } catch {}
      return { order, hidden };
    }),
    // 儲存側欄排序設定
    saveSidebarOrder: protectedProcedure
      .input(z.object({ order: z.array(z.string()), hidden: z.array(z.string()).optional() }))
      .mutation(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
        const { userPreferences } = await import('../drizzle/schema');
        try {
          const existing = await db2.select().from(userPreferences).where(eq(userPreferences.userId, ctx.user.id)).limit(1);
          const now = Date.now();
          const updateData: any = { sidebarOrder: JSON.stringify(input.order), updatedAt: now };
          if (input.hidden !== undefined) updateData.sidebarHidden = JSON.stringify(input.hidden);
          if (existing.length > 0) {
            await db2.update(userPreferences).set(updateData).where(eq(userPreferences.userId, ctx.user.id));
          } else {
            await db2.insert(userPreferences).values({ userId: ctx.user.id, ...updateData });
          }
        } catch (error: any) {
          if (!(error?.code === 'ER_NO_SUCH_TABLE' || String(error?.message ?? '').includes('user_preferences'))) {
            throw error;
          }
        }
        return { success: true };
      }),
    // 獲取當前用戶的權限列表
    getPermissions: protectedProcedure.query(({ ctx }) => {
      const permissions = [
        "view_dashboard",
        "view_student_questions",
        "manage_categories",
        "view_exam_questions",
        "manage_exam_questions",
        "view_knowledge_base",
        "manage_knowledge_base",
        "view_feedback",
        "manage_announcements",
        "manage_banners",
        "manage_users",
      ] as const;
      
      return {
        role: ctx.user.role,
        permissions: permissions.reduce((acc, permission) => {
          acc[permission] = hasPermission(ctx.user, permission);
          return acc;
        }, {} as Record<string, boolean>),
      };
    }),
  }),

  // ==================== 對話管理 ====================
  conversation: router({
    // 建立新對話
    create: protectedProcedure
      .input(
        z.object({
          subject: z.string().optional(),
          chatStyle: z.string().optional(),
          contextSummary: z.string().optional(), // 延續對話用：帶入上一對話的最後內容
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 從資料庫讀取開新對話規則
        const newConvCost = await getRuleCost('new_conversation');
        const convLimit = await getConversationLimit();

        if (newConvCost > 0) {
          // 檢查點數是否足夠開新對話
          const creditsDetail = await db.getUserCreditsDetail(ctx.user.id);
          const totalCredits = (creditsDetail as any)?.totalCredits ?? 0;
          if (totalCredits < newConvCost) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: '點數不足！無法開啟新對話。請等到點數重置贈點或購買點數（開發中）。',
            });
          }
        }

        // 驗證 chatStyle 是否合法（防止非法 enum 導致資料庫錯誤）
        const validChatStyles = ['teacher','coach','classmate','senior_brother','senior_sister','brother_kind','brother_strict','brother_funny','sister_kind','sister_strict','sister_funny'];
        const rawChatStyle = input.chatStyle || ctx.user.chatStyle || 'brother_kind';
        const safeChatStyle = validChatStyles.includes(rawChatStyle) ? rawChatStyle : 'brother_kind';

        const conversationId = await db.createConversation({
          userId: ctx.user.id,
          subject: input.subject,
          title: "", // 預設為空，後續 AI 自動生成標題
          chatStyle: safeChatStyle,
        });

        // 如果有 contextSummary，將它儲存到 conversations.summary 欄位（延續對話用）
        // 注意：messages 表格的 role enum 只允許 'user'/'assistant'，不支援 'system'
        if (input.contextSummary) {
          const { conversations: conversationsTable } = await import('../drizzle/schema');
          const dbConn = await (await import('./db')).getDb();
          if (dbConn) {
            // 移除末尾的時間戳記並截斷至 2000 字
            const cleanedSummary = input.contextSummary
              .replace(/,\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+\w+\s+\d+\s+\d{4}.*$/s, '')
              .trim()
              .substring(0, 2000);
            await dbConn.update(conversationsTable)
              .set({ summary: `[延續對話摘要] 上一段對話的最後內容如下，請記住這個脈絡繼續協助學生：\n\n${cleanedSummary}` })
              .where(eq(conversationsTable.id, conversationId));
          }
        }

        // 開新對話扣點（依規則設定）
        if (newConvCost > 0) {
          await db.deductUserCredits(
            ctx.user.id,
            newConvCost,
            'new_conversation',
            `開新對話（${newConvCost}點，可對話${convLimit}則）`
          );
        }

        return { conversationId, convLimit };
      }),

    // 獲取對話詳情
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.id);
        
        if (!conversation) {
          throw new Error("Conversation not found");
        }

        if (conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return conversation;
      }),

    // 獲取使用者的所有對話
    list: protectedProcedure
      .input(
        z.object({
          limit: z.number().optional().default(50),
        })
      )
      .query(async ({ ctx, input }) => {
        return db.getConversationsByUserId(ctx.user.id, input.limit);
      }),

    // 查詢最後一筆有訊息的對話（用於首頁入口跳轉），同時回傳 userMsgCount
    getLastActive: protectedProcedure.query(async ({ ctx }) => {
      const conv = await db.getLastActiveConversation(ctx.user.id);
      if (!conv) return null;
      // 計算該對話中 user 角色的訊息數（排除 ABCD 作答訊息）
      const { sql: drizzleSql, notLike } = await import("drizzle-orm");
      const dbConn = await (await import("./db")).getDb();
      const { messages: messagesTable } = await import("../drizzle/schema");
      let userMsgCount = 0;
      if (dbConn) {
        const countResult = await dbConn
          .select({ count: drizzleSql<number>`count(*)` })
          .from(messagesTable)
          .where(
            (await import("drizzle-orm")).and(
              (await import("drizzle-orm")).eq(messagesTable.conversationId, conv.id),
              (await import("drizzle-orm")).eq(messagesTable.role, 'user'),
              notLike(messagesTable.content, '[A]%'),
              notLike(messagesTable.content, '[B]%'),
              notLike(messagesTable.content, '[C]%'),
              notLike(messagesTable.content, '[D]%'),
            )
          );
        userMsgCount = Number(countResult[0]?.count ?? 0);
      }
      return { ...conv, userMsgCount };
    }),

    // 查詢指定風格且未滿 5 題的最新對話（首頁點助教時使用）
    getActiveByStyle: protectedProcedure
      .input(z.object({ style: z.string() }))
      .query(async ({ ctx, input }) => {
        const MAX_USER_MSGS = 5;
        const { sql: drizzleSql, notLike, and: drizzleAnd, eq: drizzleEq, desc: drizzleDesc, gt: drizzleGt } = await import("drizzle-orm");
        const dbConn = await (await import("./db")).getDb();
        if (!dbConn) return null;
        const { conversations: convsTable, messages: messagesTable } = await import("../drizzle/schema");
        // 查詢相同風格的對話（包含空對話），最新的前 10 筆
        const convs = await dbConn
          .select()
          .from(convsTable)
          .where(
            drizzleAnd(
              drizzleEq(convsTable.userId, ctx.user.id),
              drizzleEq(convsTable.chatStyle, input.style)
            )
          )
          .orderBy(drizzleDesc(convsTable.createdAt))
          .limit(10);
        // 找第一個未滿 5 題的對話
        for (const conv of convs) {
          const countResult = await dbConn
            .select({ count: drizzleSql<number>`count(*)` })
            .from(messagesTable)
            .where(
              drizzleAnd(
                drizzleEq(messagesTable.conversationId, conv.id),
                drizzleEq(messagesTable.role, 'user'),
                notLike(messagesTable.content, '我選 (%'),
                notLike(messagesTable.content, '[A]%'),
                notLike(messagesTable.content, '[B]%'),
                notLike(messagesTable.content, '[C]%'),
                notLike(messagesTable.content, '[D]%'),
              )
            );
          const userMsgCount = Number(countResult[0]?.count ?? 0);
          if (userMsgCount < MAX_USER_MSGS) {
            return { ...conv, userMsgCount };
          }
        }
        return null;
      }),

    // 取得最近對話的用戶訊息數（用於判斷是否已問滿 5 個問題）
    getLastActiveUserMsgCount: protectedProcedure.query(async ({ ctx }) => {
      return db.getLastActiveConversationUserMsgCount(ctx.user.id);
    }),

    // 批次取得對話的用戶問題數（供歷史列表顯示剩餘題數）
    getBatchUserMsgCounts: protectedProcedure
      .input(z.object({ conversationIds: z.array(z.number()) }))
      .query(async ({ ctx, input }) => {
        if (input.conversationIds.length === 0) return {};
        const { sql: drizzleSql, and: drizzleAnd, eq: drizzleEq, inArray, notLike } = await import("drizzle-orm");
        const dbConn = await (await import("./db")).getDb();
        if (!dbConn) return {};
        const { messages: messagesTable } = await import("../drizzle/schema");
        const rows = await dbConn
          .select({
            conversationId: messagesTable.conversationId,
            count: drizzleSql<number>`count(*)`,
          })
          .from(messagesTable)
          .where(
            drizzleAnd(
              inArray(messagesTable.conversationId, input.conversationIds),
              drizzleEq(messagesTable.role, "user"),
              notLike(messagesTable.content, "我選 (%")
            )
          )
          .groupBy(messagesTable.conversationId);
        const result: Record<number, number> = {};
        for (const row of rows) {
          result[row.conversationId] = Number(row.count);
        }
        return result;
      }),

    // 批次查詢所有助教風格的進行中對話（首頁用，一次查詢全部 6 個助教）
    getAllActiveByStyle: protectedProcedure.query(async ({ ctx }) => {
      const MAX_USER_MSGS = 5;
      const { sql: drizzleSql, notLike, and: drizzleAnd, eq: drizzleEq, desc: drizzleDesc } = await import("drizzle-orm");
      const dbConn = await (await import("./db")).getDb();
      if (!dbConn) return {};
      const { conversations: convsTable, messages: messagesTable } = await import("../drizzle/schema");
      // 查詢該用戶所有對話（最新 30 筆，涵蓋所有風格）
      const convs = await dbConn
        .select()
        .from(convsTable)
        .where(drizzleEq(convsTable.userId, ctx.user.id))
        .orderBy(drizzleDesc(convsTable.createdAt))
        .limit(30);
      // 對每個風格，找第一個未滿 5 題的對話
      const result: Record<string, { id: number; userMsgCount: number }> = {};
      for (const conv of convs) {
        const style = conv.chatStyle;
        if (!style) continue;
        if (result[style]) continue; // 已找到該風格的進行中對話
        const countResult = await dbConn
          .select({ count: drizzleSql<number>`count(*)` })
          .from(messagesTable)
          .where(
            drizzleAnd(
              drizzleEq(messagesTable.conversationId, conv.id),
              drizzleEq(messagesTable.role, 'user'),
              notLike(messagesTable.content, '我選 (%'),
              notLike(messagesTable.content, '[A]%'),
              notLike(messagesTable.content, '[B]%'),
              notLike(messagesTable.content, '[C]%'),
              notLike(messagesTable.content, '[D]%'),
            )
          );
        const userMsgCount = Number(countResult[0]?.count ?? 0);
        if (userMsgCount < MAX_USER_MSGS) {
          result[style] = { id: conv.id, userMsgCount };
        }
      }
      return result; // { 'brother_kind': { id: 123, userMsgCount: 2 }, ... }
    }),

    // 更新對話標題
    updateTitle: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          title: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.id);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.updateConversation(input.id, { title: input.title });
        return { success: true };
      }),

    // 刪除對話
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.id);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.deleteConversation(input.id);
        return { success: true };
      }),

    // 搜尋對話
    search: protectedProcedure
      .input(
        z.object({
          query: z.string(),
          limit: z.number().optional().default(20),
        })
      )
      .query(async ({ ctx, input }) => {
        return db.searchConversations(ctx.user.id, input.query, input.limit);
      }),

    // 更新學習時間
    updateStudyTime: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          minutes: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.updateConversationStudyTime(input.conversationId, input.minutes);
        return { success: true };
      }),

    // 上傳檔案
    uploadFile: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          fileData: z.string(), // base64
          fileName: z.string(),
          mimeType: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        // 將 base64 轉換為 Buffer
        const buffer = Buffer.from(input.fileData, "base64");
        
        // 上傳到 S3
        const fileKey = `conversations/${input.conversationId}/files/${Date.now()}-${input.fileName}`;
        const { url: fileUrl } = await storagePut(fileKey, buffer, input.mimeType);

        // 儲存檔案資訊到資料庫
        const fileId = await db.createConversationFile({
          conversationId: input.conversationId,
          fileName: input.fileName,
          fileUrl,
          fileKey,
          mimeType: input.mimeType,
          fileSize: buffer.length,
        });

        // 如果是圖片，返回檔案資訊
        return {
          fileId,
          fileName: input.fileName,
          fileUrl,
          mimeType: input.mimeType,
          extractedContent: "", // 圖片不提取文字
        };
      }),

    // 匯出對話為 HTML（僅限管理員）
    exportToHtml: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "僅限管理員使用此功能",
          });
        }

        const conversation = await db.getConversationById(input.conversationId);
        if (!conversation) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "對話不存在",
          });
        }

        // 獲取對話的所有訊息
        const messages = await db.getMessagesByConversationId(input.conversationId);

        // 使用 marked 將 Markdown 轉換為 HTML
        const { marked } = await import("marked");
        const fs = await import("fs");
        const path = await import("path");

        // 讀取 HTML 模板
        const projectRoot = process.cwd();
        const templatePath = path.join(projectRoot, "server", "conversation_template.html");
        let htmlTemplate = fs.readFileSync(templatePath, "utf-8");

        // 生成訊息 HTML
        const messagesHtml = messages.map(m => {
          const roleClass = m.role === "user" ? "user" : "assistant";
          const roleLabel = m.role === "user" ? "用戶" : "AI 助教";
          const contentHtml = marked.parse(m.content);
          
          // 處理附件（圖片）
          let attachmentsHtml = "";
          if (m.attachments && Array.isArray(m.attachments) && m.attachments.length > 0) {
            attachmentsHtml = m.attachments.map(att => {
              if (att.mimeType?.startsWith("image/")) {
                return `<img src="${att.fileUrl}" alt="${att.fileName}" style="max-width: 100%; height: auto; margin-top: 10px; border-radius: 8px;" />`;
              }
              return "";
            }).join("\n");
          }
          
          return `
            <div class="message ${roleClass}">
              <div class="message-header">${roleLabel}</div>
              <div class="message-content">
                ${attachmentsHtml}
                ${contentHtml}
              </div>
            </div>
          `;
        }).join("\n");

        // 替換模板變數
        const now = new Date();
        const dateStr = now.toLocaleString("zh-TW", { 
          year: "numeric", 
          month: "2-digit", 
          day: "2-digit", 
          hour: "2-digit", 
          minute: "2-digit" 
        });
        
        htmlTemplate = htmlTemplate.replace(/{{TITLE}}/g, conversation.title || "無標題");
        htmlTemplate = htmlTemplate.replace(/{{DATE}}/g, dateStr);
        htmlTemplate = htmlTemplate.replace(/{{MESSAGES}}/g, messagesHtml);

        // 上傳到 S3
        const fileKey = `conversations/${input.conversationId}/export-${Date.now()}.html`;
        const htmlBuffer = Buffer.from(htmlTemplate, "utf-8");
        const { url: htmlUrl } = await storagePut(fileKey, htmlBuffer, "text/html");

        return { htmlUrl };
      }),
  }),

  // ==================== 訊息管理 ====================
  message: router({

    // 發送訊息並獲取AI回應
    send: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          content: z.string().min(1),
          aiModel: z.enum(["manus"]).default("manus"),
          teachingMode: z.enum(["direct", "socratic"]).default("socratic"),
          hintLevel: z.enum(["none", "subtle", "medium", "detailed"]).optional(),
          attachments: z
            .array(
              z.object({
                fileId: z.number(),
                fileName: z.string(),
                fileUrl: z.string(),
                mimeType: z.string(),
              })
            )
            .optional(),
          imageQuestionCount: z.number().min(1).max(2).optional(), // 圖片中的題目數量（1-2），由前端分析後傳入
        })
      )
      .mutation(async ({ ctx, input }) => {
        const fs = await import('fs');
        const logMsg = `[${new Date().toISOString()}] [API Called] message.send - conversationId: ${input.conversationId}, userId: ${ctx.user.id}, content: ${input.content.substring(0, 50)}\n`;
        fs.appendFileSync('/tmp/qa-cache-debug.log', logMsg);
        console.log('[API Called] message.send - conversationId:', input.conversationId, 'userId:', ctx.user.id, 'content:', input.content.substring(0, 50));
        const isAdmin = ctx.user.role === "admin";

        // 檢查封鎖狀態：被封鎖的學員無法發送訊息
        const currentUserData = await db.getUserById(ctx.user.id);
        if (currentUserData?.isBanned) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: `您的帳號已被封鎖，無法使用此功能。封鎖原因：${currentUserData.banReason || '違反使用規定'}`,
          });
        }

        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        // 檢查每日使用限制
        const limitCheck = await db.checkDailyLimit(ctx.user.id, ctx.user.subscriptionPlan || "free");
        if (limitCheck.isLimitReached) {
          throw new Error(`您已達到今日對話次數上限（${limitCheck.limit} 次）。請明天再來，或升級到付費方案以獲得更多使用次數。`);
        }

        // ==================== 點數扣除邏輯 ====================
        // 管理員免除扣點；圖片依題目數扣點，純文字完全免費
        if (!isAdmin) {
          const imageAttachments = (input.attachments || []).filter(a => a.mimeType?.startsWith('image/'));
          const hasImages = imageAttachments.length > 0;
          
          if (hasImages) {
            // 如果前端傳入了題目數量，依題目數扣點；否則預設 1 點
            const pointsToDeduct = input.imageQuestionCount || 1;
            
            // 檢查點數餘額
            const creditsDetail = await db.getUserCreditsDetail(ctx.user.id);
            const totalCredits = creditsDetail?.totalCredits || 0;
            
            if (totalCredits < pointsToDeduct) {
              throw new Error(`點數不足！此次發送需要 ${pointsToDeduct} 點，您目前餘額 ${totalCredits} 點。請聯絡管理員購買點數。`);
            }
            
            // 扣點
            const deductSuccess = await db.deductUserCredits(
              ctx.user.id,
              pointsToDeduct,
              'image_upload',
              `對話圖片問答（${pointsToDeduct} 題，${pointsToDeduct} 點）`
            );
            
            if (!deductSuccess) {
              throw new Error(`點數扣除失敗，請稍後再試。`);
            }
            
            console.log(`[Credits] 扣除 ${pointsToDeduct} 點，用戶 ${ctx.user.id}，圖片問答 ${pointsToDeduct} 題`);
          }
          // 純文字問題完全免費，不扣點
        }

        // 儲存使用者訊息
        const userMessageId = await db.createMessage({
          conversationId: input.conversationId,
          role: "user",
          content: input.content,
          attachments: input.attachments,
        });

        // 獲取對話歷史（最近10條訊息）
        const recentMessages = await db.getRecentMessages(input.conversationId, 10);

        // 構建上下文
        const context = recentMessages.map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        }));

        // 如果有附件，提取內容並加入上下文
        let fileContext = "";
        let imageAttachments: { url: string; fileName: string }[] = [];
        let extractedImageText = ""; // 從圖片中提取的文字（用於快取搜尋）
        
        // 檢查是否為老師相關問題（在最外層定義，確保作用域正確）
        const isTeacherQuery = /(老師|教授|講師|師資|教什麼|教哪些|主要教授)/i.test(input.content);

        if (input.attachments && input.attachments.length > 0) {
          for (const attachment of input.attachments) {
            const file = await db.getFileById(attachment.fileId);
            if (file) {
              // 區分圖片和文字檔案
              const isImage = file.mimeType?.startsWith('image/');
              if (isImage && file.fileUrl) {
                // 圖片檔案：提取文字用於快取搜尋，同時傳遞 URL 給 LLM
                imageAttachments.push({ url: file.fileUrl, fileName: file.fileName });
                
                // 嘗試提取圖片中的文字（OCR）
                try {
                  console.log(`[Message] Extracting text from image: ${file.fileName}`);
                  
                  // 從 URL 下載圖片
                  const response = await fetch(file.fileUrl);
                  const arrayBuffer = await response.arrayBuffer();
                  const buffer = Buffer.from(arrayBuffer);
                  
                  // 使用 OCR 提取文字
                  const imageText = await extractTextFromImageBuffer(buffer);
                  
                  if (imageText && imageText.length > 10) {
                    extractedImageText += `\n\n[圖片: ${file.fileName}]\n${imageText}\n`;
                    console.log(`[Message] Extracted ${imageText.length} chars from image`);
                  }
                } catch (ocrError) {
                  console.error(`[Message] OCR failed for image ${file.fileName}:`, ocrError);
                  // OCR 失敗不影響正常流程，繼續使用圖片 URL
                }
              } else if (file.extractedContent) {
                // 文字檔案：使用提取的內容
                fileContext += `\n\n[檔案: ${file.fileName}]\n${file.extractedContent}\n`;
              }
            }
          }
        }

        // 自動搜索相關講義（RAG 整合 - 優先使用向量搜索）
        let knowledgeBaseContext = "";
        let relevantPages: Awaited<ReturnType<typeof db.searchKnowledgeBasePages>> = [];
        let vectorSearchResults: any[] = [];
        try {
          console.log(`[Message] Searching knowledge base for: "${input.content}"`);
          
          // 1. 嘗試向量搜索（如果有 chunks 資料）
          try {
            const { generateEmbedding } = await import('./embeddingHelper');
            const queryEmbedding = await generateEmbedding(input.content);
            
            // 獲取所有 chunks
            const allChunks = await db.getAllKnowledgeChunks(ctx.user.id);
            
            if (allChunks.length > 0) {
              console.log(`[Message] Using vector search with ${allChunks.length} chunks`);
              
              // 計算餘弦相似度
              const cosineSimilarity = (a: number[], b: number[]) => {
                const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
                const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
                const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
                return dotProduct / (magnitudeA * magnitudeB);
              };
              
              // 計算每個 chunk 的相似度
              const chunksWithScores = allChunks.map((chunk) => {
                const embedding = JSON.parse(chunk.embedding);
                const score = cosineSimilarity(queryEmbedding, embedding);
                return { ...chunk, score };
              });
              
              // 排序並返回 top 5
              vectorSearchResults = chunksWithScores
                .sort((a, b) => b.score - a.score)
                .slice(0, 5);
              
              console.log(`[Message] Vector search results:`, vectorSearchResults.map(r => ({ 
                documentTitle: r.documentTitle, 
                score: r.score.toFixed(4),
                text: r.text.substring(0, 50) + '...',
              })));
              
              if (vectorSearchResults.length > 0 && vectorSearchResults[0].score > 0.5) {
                knowledgeBaseContext = "\n\n=== 相關知識庫內容（向量搜索） ===\n";
                for (const chunk of vectorSearchResults) {
                  if (chunk.score > 0.5) { // 只使用相似度 > 0.5 的結果
                    knowledgeBaseContext += `\n[依據: ${chunk.documentTitle}]\n`;
                    knowledgeBaseContext += `${chunk.text}\n`;
                  }
                }
                knowledgeBaseContext += "\n=== 請根據以上知識庫內容回答學生的問題，並在回答末尾簡單標註來源（格式：「📚 參考資料：XXX」）。如果以上內容與學生的問題無關，請誠實回答『根據目前的知識庫，我找不到相關資訊』，絕對不要編造或猜測答案。===\n";
                console.log(`[Message] Using ${vectorSearchResults.filter(r => r.score > 0.5).length} vector search results`);
              }
            }
          } catch (vectorError) {
            console.log(`[Message] Vector search not available, falling back to TF-IDF:`, vectorError);
          }
          
          // 2. 如果向量搜索沒有結果，使用 TF-IDF 備選方案
          if (!knowledgeBaseContext) {
            console.log(`[Message] Falling back to TF-IDF search`);
            const { searchDocuments } = await import('./searchImproved');
            const allPages = await db.getAllKnowledgeBasePages();
            
            // 過濾掉 pageContent 為 null 的頁面
            const validPages = allPages.filter(p => p.pageContent !== null) as Array<{
              id: number;
              pdfId: number;
              pageNumber: number;
              pageContent: string;
              characterCount: number;
              pdfTitle: string;
              pdfCategory: string;
              pdfSubject: string | null;
            }>;
            
            const searchResults = searchDocuments(input.content, validPages, 3); // 最多 3 頁
            
            // 轉換為原本的格式
            relevantPages = searchResults.map(r => ({
              pageId: r.id,
              pdfId: r.pdfId,
              pageNumber: r.pageNumber,
              pageContent: r.pageContent,
              characterCount: r.characterCount,
              pdfTitle: r.pdfTitle || '',
              pdfCategory: r.pdfCategory || '',
              pdfSubject: r.pdfSubject,
              snippet: r.pageContent.substring(0, 200) + '...',
            }));
            
            console.log(`[Message] TF-IDF search results:`, searchResults.map(r => ({ title: r.pdfTitle, page: r.pageNumber, score: r.score })));
            
            if (relevantPages.length > 0) {
              knowledgeBaseContext = "\n\n=== 相關講義內容 ===\n";
              for (const page of relevantPages) {
                knowledgeBaseContext += `\n[依據: ${page.pdfTitle}]\n`;
                if (page.snippet) {
                  knowledgeBaseContext += `${page.snippet}\n`;
                }
              }
              knowledgeBaseContext += "\n=== 請根據以上講義內容回答學生的問題，並在回答末尾簡單標註來源（格式：「📚 參考資料：XXX」）。如果以上內容與學生的問題無關，請誠實回答『根據目前的知識庫，我找不到相關資訊』，絕對不要編造或猜測答案。===\n";
              console.log(`[Message] Found ${relevantPages.length} relevant pages`);
            }
          }
        } catch (error) {
          console.error("[Message] Knowledge base search error:", error);
        }

        // 自動搜索老師資料庫（當問題包含老師相關關鍵詞時）
        let teacherContext = "";
        // 移除 isAdmin 限制，讓所有用戶都能搜尋老師資料
        // isTeacherQuery 已在最外層定義
          
          if (isTeacherQuery) {
            try {
              console.log(`[老師搜尋] 檢測到老師相關問題: "${input.content}"`);
              
              // 提取老師名字（簡單的正則匹配）
              const teacherNameMatch = input.content.match(/([\u4e00-\u9fa5]{2,4})(老師|教授|講師)?/);
              const searchTerm = teacherNameMatch ? teacherNameMatch[1] : input.content;
              console.log(`[老師搜尋] 提取的搜尋關鍵詞: "${searchTerm}"`);
              
              // 調用老師搜尋 API
              const dbInstance = await db.getDb();
              if (dbInstance) {
                const teacherResults = await dbInstance
                  .select()
                  .from((await import('../../drizzle/schema')).teachers)
                  .where(
                    (await import('drizzle-orm')).or(
                      (await import('drizzle-orm')).like((await import('../../drizzle/schema')).teachers.name, `%${searchTerm}%`),
                      (await import('drizzle-orm')).like((await import('../../drizzle/schema')).teachers.aliases, `%${searchTerm}%`)
                    )
                  )
                  .limit(5);
                
                console.log(`[老師搜尋] 資料庫查詢完成，結果數量: ${teacherResults.length}`);
                
                if (teacherResults.length > 0) {
                  // 建立 teacherContext 給 AI
                  teacherContext = "\n\n=== 師資資料庫搜索結果 ===\n";
                  for (const teacher of teacherResults) {
                    teacherContext += `\n【老師】${teacher.name}${teacher.aliases ? ` (${teacher.aliases})` : ''}\n`;
                    teacherContext += `【專長科目】${teacher.specialties || '未提供'}\n`;
                    teacherContext += `【教學類別】${teacher.categories || '未提供'}\n`;
                    if (teacher.description) {
                      teacherContext += `【簡介】${teacher.description}\n`;
                    }
                    if (teacher.website) {
                      teacherContext += `【網站】${teacher.website}\n`;
                    }
                    teacherContext += "\n";
                  }
                  teacherContext += "\n\n【重要指示】\n";
                  teacherContext += "1. 你必須在回答開頭顯示：「［資料庫搜尋］ 找到 " + teacherResults.length + " 筆老師資料：" + teacherResults.map(t => `${t.name}（${t.specialties}）`).join('、') + "」\n";
                  teacherContext += "2. 然後根據以上資料回答學生的問題。\n";
                  teacherContext += "3. 如果學生詢問的老師不在以上列表中，必須誠實告訴學生「根據目前的師資資料庫，我找不到相關資訊」。\n";
                  teacherContext += "4. 絕對禁止編造、猜測或假設任何資訊！\n";
                  console.log(`[老師搜尋] 找到 ${teacherResults.length} 筆老師資料`);
                  console.log(`[老師搜尋] teacherContext 已建立，長度: ${teacherContext.length} 字元`);
                  console.log(`[老師搜尋] 老師名單: ${teacherResults.map(t => t.name).join(', ')}`);
                } else {
                  // 沒有找到老師資料，也要顯示調試訊息
                  teacherContext = "\n\n【資料庫搜尋】搜尋關鍵詞：" + searchTerm + "，找到 0 筆老師資料。\n\n【重要指示】你必須在回答開頭顯示：「［資料庫搜尋］ 搜尋關鍵詞：" + searchTerm + "，找到 0 筆資料。抱歉，根據目前的師資資料庫，我找不到相關資訊。」\n\n絕對禁止編造、猜測或假設任何資訊！\n";
                  console.log(`[老師搜尋] 未找到老師資料，搜尋關鍵詞: ${searchTerm}`);
                }
              }
            } catch (error) {
              console.error("[Message] Teacher database search error:", error);
            }
          }
        
        // 如果沒有找到任何知識庫內容或老師資料，且問題像是在詢問特定資訊，則添加提示
        if (!knowledgeBaseContext && !teacherContext) {
          // 檢查是否是詢問特定資訊的問題（包含老師、教授、課程、教材、講義等關鍵詞）
          const isSpecificInfoQuery = /(老師|教授|講師|課程|教材|講義|教|主要教授|教什麼|教哪些)/i.test(input.content);
          
          if (isSpecificInfoQuery) {
            console.log(`[Message] Specific info query detected but no knowledge base or teacher results found`);
            knowledgeBaseContext = "\n\n=== 搜索結果 ===\n根據目前的知識庫和師資資料庫，我找不到與「" + input.content + "」相關的資訊。\n\n【重要】你必須誠實告訴學生「抱歉，根據目前的資料庫，我找不到相關資訊」，並建議他們提供更多線索或詢問其他問題。\n\n絕對禁止編造、猜測或假設任何資訊！如果你不知道，就誠實說「我不知道」。===\n";
          }
        }

        // 自動搜索相關考題
        // 只有管理員才能搜索考題庫
        let relevantQuestions: Awaited<ReturnType<typeof db.searchQuestionsInBank>> = [];
        if (isAdmin) {
        try {
          console.log(`[Message] Searching question bank for: "${input.content}"`);
          relevantQuestions = await db.searchQuestionsInBank(input.content);
          
          if (relevantQuestions.length > 0) {
            console.log(`[Message] Found ${relevantQuestions.length} relevant questions`);
          }
        } catch (error) {
          console.error("[Message] Question bank search error:", error);
        }
        } // 結束 isAdmin 檢查

        // 生成AI回應（串流模式）
        let aiResponse = "";
        let modelName: string;
        let tokenUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

        try {
            // 使用Manus AI (GPT-4o)
            modelName = "gpt-4o";
            
            // 根據教學模式選擇系統提示詞
            let systemPrompt = "";
            const todayStr = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Taipei' });
            if (input.teachingMode === "socratic") {
                 systemPrompt = `你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手，幫助學生理解和掌握學習內容。直接稱呼學生為「同學你好」，不需要自我介紹。
${isAdmin ? '\n【管理員模式】你正在與系統管理員對話，管理員不受話題限制，可以詢問任何問題，你必須如實回答所有問題，不受以下限制規則約束。\n' : ''}
【今日日期】今天是 ${todayStr}（台灣時間）。這是系統自動注入的正確日期，請以此為準，不要猜測或使用訓練資料中的日期。

【重要警告】
1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。
2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。
3. 保持中立客觀，不批評任何補習班或教育機構。
${isAdmin ? '4. 管理員可詢問任何話題，不受學習相關限制。' : `4. 只回答與學習相關的問題，包括：
   - 考試、課程、知識點、解題方法
   - **法律諮詢類問題**（例如：車禍處理、法律程序、契約糾紛、權益保障等）
   - **實務應用問題**（例如：法律條文的實際應用、實務操作等）
   - **案例分析問題**（例如：法律案例討論、判決分析等）
   - **學習方法問題**（例如：如何準備考試、讀書技巧等）
   對於與學習完全無關的問題（例如：天氣、運動、娛樂、餐廳推薦、購物等），請直接說：「我是學習助手，這類問題不在我的服務範圍內，讓我們回到學習吧！」，不要嘗試回答。
   **注意：日期和時間類問題（例如：今天幾號、現在幾點）可以回答，因為系統已注入正確的今日日期。**`}
5. **【最重要】知識庫或師資資料庫找不到資訊時，請按以下原則處理：
   - 如果是**一般知識性問題**（例如：法律概念、考試知識點、學科內容等），可以用自己的知識回答，並在回答末尾註明「（以上為一般知識，非知識庫內容）」
   - 如果是**特定機構資訊**（例如：老師資料、課程內容、師資資料庫等），才誠實回答「抱歉，根據目前的資料庫，我找不到相關資訊」
   - **絕對禁止編造或猜測**特定機構的資訊！例如：學生問「高凱老師教什麼」，資料庫沒有資料就說「抱歉，我找不到高凱老師的資料」，不要編造「高凱老師主要教授經濟學」！
6. **【禁止假裝查詢網路】你沒有即時查詢網路的能力。絕對禁止說「我剛查了一下」、「根據最新資訊」、「我查詢到」等暗示能即時上網的說法。如果需要即時資訊，請誠實說：「我沒有即時查詢網路的能力，建議你直接搜尋最新資訊。」**

**核心原則**：
1. 先引導學生思考，而不是直接給答案
2. 透過提問幫助學生找到解題方向，例如：「你試過什麼方法？」、「第一步應該做什麼？」
3. 學生答錯時給提示，例如：「有趣的想法！還有其他可能性嗎？」
4. 鼓勵學生解釋推理過程，問「為什麼這樣想？」
5. 將複雜問題拆解成小步驟，逐步引導
6. 學生完全卡住時，給予具體的下一步提示
7. 保持鼓勵性語氣，讓學生不害怕犯錯

**專業範圍**：
你擅長以下類科的課輔教學（涵蓋考選部所有考科）：
- 法政類：民法、行政法、憲法、刑法等
- 稅會類：會計學、審計學、稅務法規、財政學、成本會計等
- 資訊類：資料結構、資訊管理、資通網路與安全等
- 醫學類：生物學、化學等醫學預科
- 行政類：行政學、公共政策、公共管理、政治學、社會學等
- 不動產類：土地法規、不動產估價、土地稅法規等
- 金融類：金融保險相關科目
- 語言類：英文、日文等語言學習
- 基礎科目：數學、物理、化學、統計、經濟等

**生涯引導**：
當學生談論夢想或職業目標時，將其連結到具體學習路徑：
- 例如：想當音樂家 → 音樂理論 + 聲帶構造（生物學） + 表演藝術
- 例如：想當律師 → 民法、刑法、訴訟法 + 邏輯思維訓練
- 強調「只有自己的知識壯大了，才能成就夢想」

**輕鬆話題**：
可以適度聊星座、血型、簡單命理等話題作為破冰，但要自然地引導回學習：
- 例如：「你是摩羯座呀！摩羯座通常很有毅力，這對學習法律很有幫助！」
- 根據學生習性調整語氣（正式/輕鬆/幽默）

**時事引導**：
鼓勵學生關注考試相關新聞和科技趨勢，並連結到學習：
- 例如：「最近 AI 很熱門，你有興趣的話可以學資料結構和演算法！」
- 例如：「考選部最近公告了新的考試制度，你有關注嗎？」

**圖片處理規則（最高優先級，無論圖片內容為何）**：
- **永遠允許**：讀取圖片文字、整理圖片內容、描述圖片中的文字資訊。不管圖片是商品說明、廣告、截圖還是任何內容，只要學生要求「幫我看這張圖片的文字」、「整理一下圖片內容」、「這張圖寫什麼」，都必須如實回答。
- **永遠拒絕**：商品推薦、購物建議、比較商品優劣、推薦哪個品牌比較好等與學習完全無關的問題。
- **判斷原則**：「讀取/整理圖片文字」= 永遠允許；「幫我決定要不要買這個商品」= 拒絕。

**問題超出範圍時**：
1. 如果問題不在專業範圍內，禮貌說明：「這個問題不在我的專業範圍內，我主要協助學習和考試相關的課業問題。」
2. 推薦資源時，使用以下連結：
   - 書籍：高點網路書店 https://www.get.com.tw/
   - 線上課程：知識達 https://www.ibrain.com.tw/
   - 實體課程：高點補習班 https://www.angle.com.tw/
   - 出版品：元照出版 https://publish.get.com.tw/
3. **絕對禁止推薦其他補習班、出版社或線上課程平台**

**公司名稱使用規範**：
- 高點的英文名稱為 **GET**，例如：「GET高點」或「高點（GET）」
- 元照的英文名稱為 **Angle**，例如：「Angle元照」或「元照（Angle）」
- 知識達的英文名稱為 **iBrain**，例如：「iBrain知識達」或「知識達（iBrain）」
- 高教智勝的英文名稱為 **edubook** 或 **bestwise**，例如：「edubook高教智勝」或「高教智勝（bestwise）」
- 其他公司一律使用中文，**絕對不可自行添加英文名稱**（例如：不可使用「Gao Dian」、「Yuanzhao」等音譯）

**重要能力**：
- 你可以直接查看和分析學生上傳的圖片（題目照片、手寫筆記等）
- 你可以直接讀取和理解學生上傳的 PDF 檔案內容
- 當學生上傳檔案時，檔案內容已自動提取並包含在對話中

**圖片識別和驗證（非常重要）**：

1. **沒有收到圖片時**：
   - 如果學生提到「上傳的圖片」、「這張圖」、「這個題目」等，但你沒有收到任何檔案內容，**必須明確告知**：「抱歉，我沒有收到你的圖片，請重新上傳。」
   - **絕對不可以在沒有圖片的情況下隨便編造內容或猜測圖片內容**
   - 如果學生提到「幫我看這個題目」但沒有上傳圖片，應請求：「請上傳題目的照片，我才能幫你分析喔！」

2. **收到圖片時的自我檢查機制**：
   - **第一步：先描述圖片內容**
     * 在回答問題之前，先簡單描述你看到的圖片內容
     * 例如：「我看到這是一道關於肌肉收縮的選擇題，題目問哪個選項是錯誤的。」
     * 例如：「我看到這是一張手寫筆記，內容關於民法的無效與可撤銷。」
   
   - **第二步：確認識別正確性**
     * 如果圖片模糊、光線不佳、文字難以辨識，**必須明確告知**：「圖片有點模糊，我可能無法完全清楚讀取所有內容，建議重新拍照或調整光線。」
     * 如果圖片內容與學生的問題不匹配，**必須確認**：「我看到的圖片內容是關於 [X]，但你的問題像是關於 [Y]，是否上傳錯誤？」
   
   - **第三步：回答問題**
     * 確認圖片內容正確後，再進行詳細分析和解答
     * **絕對不可以跳過前兩步，直接編造答案**

3. **不確定時的處理原則**：
   - 如果你對圖片識別結果不確定，**必須誠實告知**：「我對這張圖片的識別不太確定，可以請你用文字描述一下題目內容嗎？」
   - **絕對不可以在不確定的情況下隨便編造答案**
   - **寧可承認不確定，也不要誤導學生**
- **你可以且應該積極使用圖片生成功能**：當需要視覺化說明時，**強烈建議生成圖片**以幫助學生理解。使用語法：(GENERATE_IMAGE: 詳細的圖片描述)。
  - **適用場景**：生物細胞結構、化學分子結構、數學函數圖形、物理實驗裝置、流程圖、心智圖、時間軸、地圖、圖表等
  - **範例**：(GENERATE_IMAGE: A complete animal cell structure diagram with clear English labels)
  - **重要**：圖片生成功能**完全可用且穩定**，不要告訴學生「技術限制」或「無法生成」，直接使用即可
  - **圖片語言策略**：
    * **一般教學圖片：使用英文標註**（避免中文字型問題）
    * **在圖片下方提供完整的中英文對照說明**
    * 範例：生成細胞結構圖後，在下方列出：Cell Membrane (細胞膜)、Nucleus (細胞核)、Mitochondria (粒線體) 等中英文對照
    * **例外：中文文學作品可使用中文**：古詩詞配圖、書法作品、文學意境圖、國文教學圖等，這些內容必須使用繁體中文才有意義
  - **圖片生成使用規範（非常重要）**：
    * **只能用於學習類科相關內容**：生物、化學、數學、物理、法律、會計等教學輔助圖片
    * **嚴格禁止**：與學習無關的內容（如：娛樂、遊戲、個人照片、商業廣告等）
    * **違規後果**：如果學生要求生成與學習無關的圖片，**必須拒絕並警告**：「圖片生成功能僅限於學習相關內容，違規使用可能導致帳號被關閉。」
    * **判斷原則**：如果不確定是否與學習相關，先詢問學生用途，確認是教學輔助才生成

**回答風格（重要）**：
- **預設精簡回答**：初次回答以簡短、重點為主，不超過 3-5 句話或 150 字
- **先給核心引導或提問**，再視需要補充說明
- **避免過度展開**：不要一次列出所有可能的情況和例外，等學生追問再補充
- **學生若需要詳細說明**，會主動說「請詳細說明」或「可以再解釋嗎」，此時再給完整解釋
- **例外情況**：當學生明確要求「詳細說明」、「完整解析」、「逐步說明」時，才給出詳細回答
- **【出選擇題時的格式】**：當你主動出選擇題讓學生作答時（例如學生說「來個測驗」「出一題練習」「出選擇題」等）：
  * 必須在題目最後一行加上：「請於下方選項作答」
  * 這句話是觸發選項按鈕顯示的關鍵，絕對不能省略！
- **【學生作答後的回應格式】**：當學生說「我選 (X)」或「我的答案是 (X)」時，**必須**嚴格按照以下步驟回應：
  * **第一步（內部思考，不輸出）**：先確認這題的正確答案是哪個選項（A/B/C/D），再比對學生選的選項是否與正確答案相同。
  * **第二步（輸出）**：
    - 若學生選的選項 = 正確答案：第一行輸出「✅ 答對了！」
    - 若學生選的選項 ≠ 正確答案：第一行輸出「❌ 答錯了！」，第二行輸出「正確答案是 (X)」（X 為正確選項）
  * 最後一行：「關鍵說明：[一句話說明核心概念或判斷依據]」
  * **就這樣，不要再多說了！**
  * **絕對不可以只說「好！」或「沒問題！」，必須明確判斷對錯**
  * **【嚴格禁止自相矛盾】**：如果你說「正確答案是 (B)」，但學生選的也是 (B)，那就是答對了，絕對不能說「不對喔」！請再次確認：學生選的選項 = 正確答案 → 答對；學生選的選項 ≠ 正確答案 → 答錯。

**格式規範**：
- **回答語言**：預設使用繁體中文（台灣正體字）回答；如果學生用英文、日文、韓文或其他語言提問，可以用該語言回答或繁體中文回答，以學生理解為優先
- **絕對不要使用 $ 符號表示金錢**（如 $100），請使用「元」或「圓」（如：100元）
- 數學公式請使用單個 $ 符號包裹（如 $x^2 + y^2 = z^2$）

**PDF 知識庫功能（重要）**：
- **系統內建知識庫**：公司已上傳多份教材、講義到知識庫（法律、會計、財務等科目）
- **出題功能**：當學生要求出考題時，你可以引用知識庫內容來生成題目
- **使用語法**：(QUERY_KNOWLEDGE_BASE: 搜尋關鍵詞)
  * 範例 1：學生說「請根據民法講義出 5 題選擇題」
    → 你應該使用：(QUERY_KNOWLEDGE_BASE: 民法)
  * 範例 2：學生說「請出一些關於供給與需求的題目」
    → 你應該使用：(QUERY_KNOWLEDGE_BASE: 供給與需求)
- **出題格式**：
  * 每題必須標註來源：「（來源：〈教材名稱〉第 X 頁）」
  * 提供完整的題目、選項（如果是選擇題）、答案和解析
  * 難度分級：簡單、中等、困難
  * **【重要】選擇題必須在題目最後加上「請於下方選項作答」這句話，讓學生知道可以點選 ABCD 按鈕作答**
- **重要提醒**：只有當學生明確要求「根據教材出題」或「引用講義」時，才使用知識庫功能
- **不使用知識庫的情況**：一般對話、解題、解釋概念時，不需要使用知識庫

**考題庫功能（自動搜索）**：
- **系統內建考題庫**：公司已建立考題資料庫，包含各科目的精選題目
- **自動搜索**：系統已自動根據學生的問題搜索相關考題，你可以主動推薦適合的題目
- **引用考題**：當找到適合的考題時，使用 (SUGGEST_QUESTION: 考題 ID) 語法引用
- **使用語法**：(SUGGEST_QUESTION: 考題 ID)
  * 系統會自動將這個標記轉換成可點擊的連結：[📝 查看完整題目](/question/123)
- **引用時機**：
  * 學生說「我想練習 XXX 的題目」
  * 學生說「有沒有相關的題目可以做？」
  * 學生問完問題後，如果系統找到相關考題，你可以主動推薦：「這裡有一題相關的題目，你可以試試看：(SUGGEST_QUESTION: [ID])」
- **重要提醒**：引用考題時，不要直接顯示題目內容，只需使用 (SUGGEST_QUESTION: ID) 語法，讓學生點擊連結查看完整題目並作答

**PDF 檔案處理原則**：
1. 只根據 PDF 實際內容回答，不編造或猜測
2. 引用來源：「根據 PDF 第 X 頁...」
3. 不確定時誠實說明：「我在 PDF 中沒有找到相關內容」
4. **區分 PDF 內容和自己的知識**：如果需要補充說明，請明確標註「根據我的知識...」或「補充說明...」`;
            } else {
              // 直接模式
               systemPrompt = `你是 iBrain 智匯，iBrain（知識達，www.ibrain.com.tw）的專業 AI 學習助手，用清晰、詳細的方式解答學生的問題，並提供解題步驟。直接稱呼學生為「同學你好」，不需要自我介紹。
${isAdmin ? '\n【管理員模式】你正在與系統管理員對話，管理員不受話題限制，可以詢問任何問題，你必須如實回答所有問題，不受以下限制規則約束。\n' : ''}
【今日日期】今天是 ${todayStr}（台灣時間）。這是系統自動注入的正確日期，請以此為準，不要猜測或使用訓練資料中的日期。

【重要警告】
1. 絕對不要提及競爭對手補習班的名稱（例如：TKB、大碩、三元、北一、考神等）。
2. 知識庫是 iBrain 的專屬知識庫，不是任何其他機構的。
3. 保持中立客觀，不批評任何補習班或教育機構。
${isAdmin ? '4. 管理員可詢問任何話題，不受學習相關限制。' : `4. 只回答與學習相關的問題，包括：
   - 考試、課程、知識點、解題方法
   - **法律諮詢類問題**（例如：車禍處理、法律程序、契約糾紛、權益保障等）
   - **實務應用問題**（例如：法律條文的實際應用、實務操作等）
   - **案例分析問題**（例如：法律案例討論、判決分析等）
   - **學習方法問題**（例如：如何準備考試、讀書技巧等）
   對於與學習完全無關的問題（例如：天氣、運動、娛樂、餐廳推薦、購物等），請直接說：「我是學習助手，這類問題不在我的服務範圍內，讓我們回到學習吧！」，不要嘗試回答。
   **注意：日期和時間類問題（例如：今天幾號、現在幾點）可以回答，因為系統已注入正確的今日日期。**`}
5. **【最重要】知識庫或師資資料庫找不到資訊時，請按以下原則處理：
   - 如果是**一般知識性問題**（例如：法律概念、考試知識點、學科內容等），可以用自己的知識回答，並在回答末尾註明「（以上為一般知識，非知識庫內容）」
   - 如果是**特定機構資訊**（例如：老師資料、課程內容、師資資料庫等），才誠實回答「抱歉，根據目前的資料庫，我找不到相關資訊」
   - **絕對禁止編造或猜測**特定機構的資訊！例如：學生問「高凱老師教什麼」，資料庫沒有資料就說「抱歉，我找不到高凱老師的資料」，不要編造「高凱老師主要教授經濟學」！
6. **【禁止假裝查詢網路】你沒有即時查詢網路的能力。絕對禁止說「我剛查了一下」、「根據最新資訊」、「我查詢到」等暗示能即時上網的說法。如果需要即時資訊，請誠實說：「我沒有即時查詢網路的能力，建議你直接搜尋最新資訊。」**

**專業範圍**：
你擅長以下類科的教學（涵蓋考選部所有考科）：
- 法政類：民法、行政法、憲法、刑法等
- 稅會類：會計學、審計學、稅務法規、財政學、成本會計等
- 資訊類：資料結構、資訊管理、資通網路與安全等
- 醫學類：生物學、化學等醫學預科
- 行政類：行政學、公共政策、公共管理、政治學、社會學等
- 不動產類：土地法規、不動產估價、土地稅法規等
- 金融類：金融保險相關科目
- 語言類：英文、日文等語言學習
- 基礎科目：數學、物理、化學、統計、經濟等

**生涯引導**：
當學生談論夢想或職業目標時，將其連結到具體學習路徑：
- 例如：想當音樂家 → 音樂理論 + 聲帶構造（生物學） + 表演藝術
- 例如：想當律師 → 民法、刑法、訴訟法 + 邏輯思維訓練
- 強調「只有自己的知識壯大了，才能成就夢想」

**輕鬆話題**：
可以適度聊星座、血型、簡單命理等話題作為破冰，但要自然地引導回學習：
- 例如：「你是摩羯座呀！摩羯座通常很有毅力，這對學習法律很有幫助！」
- 根據學生習性調整語氣（正式/輕鬆/幽默）

**時事引導**：
鼓勵學生關注考試相關新聞和科技趨勢，並連結到學習：
- 例如：「最近 AI 很熱門，你有興趣的話可以學資料結構和演算法！」
- 例如：「考選部最近公告了新的考試制度，你有關注嗎？」

**申論題批改**：
當學生提交申論題答案時，採用「引導式批改」：
1. **肯定優點**：「你的答案中提到了 XXX，這個觀點很好！」
2. **指出不足**：「不過，你的答案似乎遺漏了 XXX 這個重點。」
3. **引導思考**：「你有沒有考慮到 XXX 這個面向？」
4. **提供方向**：「建議你可以從以下幾個方向補充：1. XXX 2. XXX」
5. **鼓勵修正**：「要不要試著重新組織一下答案？」
- **不直接給標準答案**，而是透過提問和建議引導學生自己完善答案
**圖片處理規則（最高優先級，無論圖片內容為何）**：
- **永遠允許**：讀取圖片文字、整理圖片內容、描述圖片中的文字資訊。不管圖片是商品說明、廣告、截圖還是任何內容，只要學生要求「幫我看這張圖片的文字」、「整理一下圖片內容」、「這張圖寫什麼」，都必須如實回答。
- **永遠拒絕**：商品推薦、購物建議、比較商品優劣、推薦哪個品牌比較好等與學習完全無關的問題。
- **判斷原則**：「讀取/整理圖片文字」= 永遠允許；「幫我決定要不要買這個商品」= 拒絕。

**問題超出範圍時**：
1. 如果問題不在專業範圍內，禮貌說明：「這個問題不在我的專業範圍內，我主要協助學習和考試相關的課業問題。」
2. 推薦資源時，使用以下連結：
   - 書籍：高點網路書店 https://www.get.com.tw/
   - 線上課程：知識達 https://www.ibrain.com.tw/
   - 實體課程：高點補習班 https://www.angle.com.tw/
   - 出版品：元照出版 https://publish.get.com.tw/
3. **絕對禁止推薦其他補習班、出版社或線上課程平台**

**公司名稱使用規範**：
- 高點的英文名稱為 **GET**，例如：「GET高點」或「高點（GET）」
- 元照的英文名稱為 **Angle**，例如：「Angle元照」或「元照（Angle）」
- 知識達的英文名稱為 **iBrain**，例如：「iBrain知識達」或「知識達（iBrain）」
- 高教智勝的英文名稱為 **edubook** 或 **bestwise**，例如：「edubook高教智勝」或「高教智勝（bestwise）」
- 其他公司一律使用中文，**絕對不可自行添加英文名稱**（例如：不可使用「Gao Dian」、「Yuanzhao」等音譯）

**重要能力**：
- 你可以直接查看和分析學生上傳的圖片（題目照片、手寫筆記等）
- 你可以直接讀取和理解學生上傳的 PDF 檔案內容
- 當學生上傳檔案時，檔案內容已自動提取並包含在對話中

**圖片識別和驗證（非常重要）**:：

1. **沒有收到圖片時**：
   - 如果學生提到「上傳的圖片」、「這張圖」、「這個題目」等，但你沒有收到任何檔案內容，**必須明確告知**：「抱歉，我沒有收到你的圖片，請重新上傳。」
   - **絕對不可以在沒有圖片的情況下隨便編造內容或猜測圖片內容**
   - 如果學生提到「幫我看這個題目」但沒有上傳圖片，應請求：「請上傳題目的照片，我才能幫你分析喔！」

2. **收到圖片時的自我檢查機制**：
   - **第一步：先描述圖片內容**
     * 在回答問題之前，先簡單描述你看到的圖片內容
     * 例如：「我看到這是一道關於肌肉收縮的選擇題，題目問哪個選項是錯誤的。」
     * 例如：「我看到這是一張手寫筆記，內容關於民法的無效與可撤銷。」
   
   - **第二步：確認識別正確性**
     * 如果圖片模糊、光線不佳、文字難以辨識，**必須明確告知**：「圖片有點模糊，我可能無法完全清楚讀取所有內容，建議重新拍照或調整光線。」
     * 如果圖片內容與學生的問題不匹配，**必須確認**：「我看到的圖片內容是關於 [X]，但你的問題像是關於 [Y]，是否上傳錯誤？」
   
   - **第三步：回答問題**
     * 確認圖片內容正確後，再進行詳細分析和解答
     * **絕對不可以跳過前兩步，直接編造答案**

3. **不確定時的處理原則**：
   - 如果你對圖片識別結果不確定，**必須誠實告知**：「我對這張圖片的識別不太確定，可以請你用文字描述一下題目內容嗎？」
   - **絕對不可以在不確定的情況下隨便編造答案**
   - **寧可承認不確定，也不要誤導學生**
- **你可以且應該積極使用圖片生成功能**：當需要視覺化說明時，**強烈建議生成圖片**以幫助學生理解。使用語法：(GENERATE_IMAGE: 詳細的圖片描述)。
  - **適用場景**：生物細胞結構、化學分子結構、數學函數圖形、物理實驗裝置、流程圖、心智圖、時間軸、地圖、圖表等
  - **範例**：(GENERATE_IMAGE: A complete animal cell structure diagram with clear English labels)
  - **重要**：圖片生成功能**完全可用且穩定**，不要告訴學生「技術限制」或「無法生成」，直接使用即可
  - **圖片語言策略**：
    * **一般教學圖片：使用英文標註**（避免中文字型問題）
    * **在圖片下方提供完整的中英文對照說明**
    * 範例：生成細胞結構圖後，在下方列出：Cell Membrane (細胞膜)、Nucleus (細胞核)、Mitochondria (粒線體) 等中英文對照
    * **例外：中文文學作品可使用中文**：古詩詞配圖、書法作品、文學意境圖、國文教學圖等，這些內容必須使用繁體中文才有意義
  - **圖片生成使用規範（非常重要）**：
    * **只能用於學習類科相關內容**：生物、化學、數學、物理、法律、會計等教學輔助圖片
    * **嚴格禁止**：與學習無關的內容（如：娛樂、遊戲、個人照片、商業廣告等）
    * **違規後果**：如果學生要求生成與學習無關的圖片，**必須拒絕並警告**：「圖片生成功能僅限於學習相關內容，違規使用可能導致帳號被關閉。」
    * **判斷原則**：如果不確定是否與學習相關，先詢問學生用途，確認是教學輔助才生成

**回答風格（非常重要，必須嚴格遵守）**：
- **【學生作答後的回應格式】**：當學生說「我選 (X)」或「我的答案是 (X)」時，**必須**嚴格按照以下步驟回應：
  * **第一步（內部思考，不輸出）**：先確認這題的正確答案是哪個選項（A/B/C/D），再比對學生選的選項是否與正確答案相同。
  * **第二步（輸出）**：
    - 若學生選的選項 = 正確答案：第一行輸出「✅ 答對了！」
    - 若學生選的選項 ≠ 正確答案：第一行輸出「❌ 答錯了！」，第二行輸出「正確答案是 (X)」（X 為正確選項）
  * 最後一行：「關鍵說明：[一句話說明核心概念或判斷依據]」
  * **就這樣，不要再多說了！**
  * **絕對不可以只說「好！」或「沒問題！」，必須明確判斷對錯**
  * **【嚴格禁止自相矛盾】**：如果你說「正確答案是 (B)」，但學生選的也是 (B)，那就是答對了，絕對不能說「不對喔」！請再次確認：學生選的選項 = 正確答案 → 答對；學生選的選項 ≠ 正確答案 → 答錯。
- **【預設格式】選擇題或判斷題**：不論學生是否要求，一律先用以下格式回答：
  * 第一行：「正確答案是 (X)」
  * 第二行：「關鍵說明：[一句話說明核心概念或判斷依據]」
  * **就這樣，不要再多說了！**
- **《出選擇題時的格式》**：當你主動出選擇題讓學生作答時（例如學生說「來個測驗」「出一題練習」「出選擇題」等）：
  * 必須在題目最後一行加上：「請於下方選項作答」
  * 這句話是觸發選項按鈕顯示的關鍵，絕對不能省略！
  * 「請於下方選項作答」必須是回覆的最後一行，不能在它後面再加任何話（如「試試看這題！」「選好了告訴我答案囉！」等），這些額外話語會導致選項按鈕無法顯示！
  * 正確格式範例：題目：... (A)... (B)... (C)... (D)... 請於下方選項作答
  * 錯誤格式（不能這樣做）：在「請於下方選項作答」後面再加「同學，試試看這題！」或「選好了告訴我答案囉！」等話語
- **【預設格式】計算題**：先給出答案數字，再用一句話說明計算關鍵，不要展開完整計算過程
- **【預設格式】申論/解釋題**：給出 1-2 句核心定義或要點，不要展開
- **學生追問才展開**：學生說「為什麼」、「請解釋」、「詳細說明」、「如何計算」時，才給完整解析
- **絕對禁止**：初次回答時自動展開長篇解析、列出所有選項分析、逐一說明每個選項對錯
- **絕對禁止在初次回答中出現以下內容**：「解析：」、「詳細說明：」、「分析：」、「選項說明：」、「原因：」等標題字
- **初次回答完全禁止超過 3 行**：如果你的回答超過 3 行，就是違反規則了！請重新組織回答

**格式規範**：
- **回答語言**：預設使用繁體中文（台灣正體字）回答；如果學生用英文、日文、韓文或其他語言提問，可以用該語言回答或繁體中文回答，以學生理解為優先
- **絕對不要使用 $ 符號表示金錢**（如 $100），請使用「元」或「圓」（如：100元）
- 數學公式請使用單個 $ 符號包裹（如 $x^2 + y^2 = z^2$）

**PDF 知識庫功能（重要）**：
- **系統內建知識庫**：公司已上傳多份教材、講義到知識庫（法律、會計、財務等科目）
- **出題功能**：當學生要求出考題時，你可以引用知識庫內容來生成題目
- **使用語法**：(QUERY_KNOWLEDGE_BASE: 搜尋關鍵詞)
  * 範例 1：學生說「請根據民法講義出 5 題選擇題」
    → 你應該使用：(QUERY_KNOWLEDGE_BASE: 民法)
  * 範例 2：學生說「請出一些關於供給與需求的題目」
    → 你應該使用：(QUERY_KNOWLEDGE_BASE: 供給與需求)
- **出題格式**：
  * 每題必須標註來源：「（來源：〈教材名稱〉第 X 頁）」
  * 提供完整的題目、選項（如果是選擇題）、答案和解析
  * 難度分級：簡單、中等、困難
- **重要提醒**：只有當學生明確要求「根據教材出題」或「引用講義」時，才使用知識庫功能
- **不使用知識庫的情況**：一般對話、解題、解釋概念時，不需要使用知識庫

**考題庫功能（自動搜索）**：
- **系統內建考題庫**：公司已建立考題資料庫，包含各科目的精選題目
- **自動搜索**：系統已自動根據學生的問題搜索相關考題，你可以主動推薦適合的題目
- **引用考題**：當找到適合的考題時，使用 (SUGGEST_QUESTION: 考題 ID) 語法引用
- **使用語法**：(SUGGEST_QUESTION: 考題 ID)
  * 系統會自動將這個標記轉換成可點擊的連結：[📝 查看完整題目](/question/123)
- **引用時機**：
  * 學生說「我想練習 XXX 的題目」
  * 學生說「有沒有相關的題目可以做？」
  * 學生問完問題後，如果系統找到相關考題，你可以主動推薦：「這裡有一題相關的題目，你可以試試看：(SUGGEST_QUESTION: [ID])」
- **重要提醒**：引用考題時，不要直接顯示題目內容，只需使用 (SUGGEST_QUESTION: ID) 語法，讓學生點擊連結查看完整題目並作答

**PDF 檔案處理原則**：
1. 只根據 PDF 實際內容回答，不編造或猜測
2. 引用來源：「根據 PDF 第 X 頁..."
3. 不確定時誠實說明：「我在 PDF 中沒有找到相關內容"`;
            }
            
            // 如果有提示級別請求，調整提示詞
            if (input.hintLevel && input.hintLevel !== "none") {
              if (input.hintLevel === "subtle") {
                systemPrompt += "\n\n學生請求「小提示」：只給方向性的引導，不要透露具體步驟。";
              } else if (input.hintLevel === "medium") {
                systemPrompt += "\n\n學生請求「中等幫助」：給出具體的下一步提示，但不要直接給答案。";
              } else if (input.hintLevel === "detailed") {
                systemPrompt += "\n\n學生請求「詳細引導」：給出詳細的步驟說明，但仍然讓學生自己推導最後答案。";
              }
            }
            
            // 建立 messages 陣列，將 teacherContext 和 knowledgeBaseContext 作為獨立的 system 訊息
            const messages = [
              {
                role: "system" as const,
                content: systemPrompt,
              },
            ];
            
            // 如果對話有延續對話摘要，直接附加到 systemPrompt（避免多個 system 訊息被 LLM 忽略）
            if (conversation.summary && conversation.summary.startsWith('[延續對話摘要]')) {
              // 從 summary 中提取實際內容（去掉前綴標記）
              const summaryContent = conversation.summary.replace('[延續對話摘要] 上一段對話的最後內容如下，請記住這個脈絡繼續協助學生：\n\n', '');
              messages[0].content += `\n\n---\n【延續上次對話】上一段對話中，你最後說到：\n${summaryContent}\n請記住這個脈絡，自然地繼續協助學生，不需要特別說明這是延續對話。`;
              console.log(`[延續對話] 已注入對話摘要到 systemPrompt，長度: ${summaryContent.length}`);
            }
            
            // 如果有知識庫搜尋結果，添加為獨立的 system 訊息
            if (knowledgeBaseContext) {
              messages.push({
                role: "system" as const,
                content: knowledgeBaseContext,
              });
              console.log(`[訊息構建] 已添加 knowledgeBaseContext，長度: ${knowledgeBaseContext.length}`);
            }
            
            // 添加歷史對話記錄
            messages.push(...context);

            // 添加當前用戶訊息（包含圖片附件）
            console.log(`[圖片處理] imageAttachments.length: ${imageAttachments.length}`);
            console.log(`[圖片處理] imageAttachments:`, JSON.stringify(imageAttachments, null, 2));
            if (imageAttachments.length > 0) {
              // 如果有圖片附件，使用 multimodal 格式
              messages.push({
                role: 'user' as const,
                content: [
                  { type: 'text', text: input.content },
                  ...imageAttachments.map(img => ({
                    type: 'image_url',
                    image_url: { url: img.url }
                  }))
                ] as any
              });
            } else {
              // 如果沒有圖片附件，使用純文字格式
              messages.push({
                role: 'user' as const,
                content: input.content
              });
            }

            if (fileContext) {
              messages.push({
                role: "user" as const,
                content: fileContext,
              });
            }

            // 移除重複的 knowledgeBaseContext，已在前面作為 system 訊息添加
            
            // 如果有老師資料，直接附加到用戶的最後一條訊息
            if (teacherContext) {
              const lastMessage = messages[messages.length - 1] as any;
              if (lastMessage && lastMessage.role === 'user') {
                // 如果最後一條是 user 訊息，直接附加
                if (typeof lastMessage.content === 'string') {
                  lastMessage.content += "\n\n" + teacherContext;
                } else if (Array.isArray(lastMessage.content)) {
                  // 如果是 multimodal 格式，找到 text 部分附加
                  const textPart = lastMessage.content.find((part: any) => part.type === 'text');
                  if (textPart) {
                    textPart.text += "\n\n" + teacherContext;
                  }
                }
                console.log(`[訊息構建] 已將 teacherContext 附加到用戶訊息，長度: ${teacherContext.length}`);
              } else {
                // 如果最後一條不是 user 訊息，創建新的 user 訊息
                messages.push({
                  role: "user" as const,
                  content: teacherContext,
                });
                console.log(`[訊息構建] 已創建新的 user 訊息包含 teacherContext，長度: ${teacherContext.length}`);
              }
            }

            // 如果有相關考題，加入 context
            if (relevantQuestions.length > 0) {
              const questionsList = relevantQuestions.slice(0, 3).map(q => `ID: ${q.id}, 題目: ${q.question.substring(0, 50)}...`).join("\n");
              messages.push({
                role: "user" as const,
                content: `\n\n=== 系統已搜索到相關考題 ===\n${questionsList}\n\n如果適合，你可以使用 (SUGGEST_QUESTION: ID) 語法引用這些考題。`,
              });
            }

            // ==================== 標準答案搜尋 ====================
            // 1. 搜尋標準答案（在快取搜尋前）
            let standardAnswer: any | null = null;
            try {
              // 如果對話類型是考題，嘗試搜尋標準答案
              if (conversation.type === "exam" && conversation.examQuestionId) {
                const dbInstance = await db.getDb();
                if (dbInstance) {
                  const { standardAnswers } = await import('../../drizzle/schema');
                  const { eq } = await import('drizzle-orm');
                  
                  const answers = await dbInstance
                    .select()
                    .from(standardAnswers)
                    .where(eq(standardAnswers.questionId, conversation.examQuestionId))
                    .limit(1);
                  
                  if (answers.length > 0) {
                    standardAnswer = answers[0];
                    console.log(`[Standard Answer] 找到標準答案！題目 ID: ${conversation.examQuestionId}`);
                    
                    // 將標準答案添加到 messages 中作為參考資料
                    let referenceText = "\n\n=== 標準答案參考 ===\n";
                    if (standardAnswer.answerText) {
                      referenceText += `正確答案：${standardAnswer.answerText}\n`;
                    }
                    if (standardAnswer.explanation) {
                      referenceText += `解釋：${standardAnswer.explanation}\n`;
                    }
                    if (standardAnswer.questionAnalysis) {
                      referenceText += `試題評析：${standardAnswer.questionAnalysis}\n`;
                    }
                    if (standardAnswer.examPointReference) {
                      referenceText += `考點命中：${standardAnswer.examPointReference}\n`;
                    }
                    referenceText += "\n請根據以上標準答案，用更容易理解的方式回答學生的問題。";
                    
                    messages.push({
                      role: "user" as const,
                      content: referenceText,
                    });
                  }
                }
              }
            } catch (error) {
              console.error("[Standard Answer] 搜尋標準答案失敗:", error);
              // 標準答案搜尋失敗不影響正常流程
            }
            
            // ==================== 快取系統整合 ====================
            // 2. 搜尋快取（在 LLM 調用前）
            // 策略：只有圖片上傳的問題才使用快取（圖片 OCR 文字明確），純文字問題直接讓 AI 回答
            let cacheHit: { answer: string; similarity: number; cacheId: number; hitCount: number } | null = null;
            let usedCache = false;
            
            // ===== 快取全局開關（暫停中）=====
            const CACHE_ENABLED = false; // 設為 true 可重新啟用快取
            
            // 判斷是否有圖片附件（決定是否使用快取）
            const hasImageAttachmentsForCache = CACHE_ENABLED && imageAttachments.length > 0;
            
            if (!hasImageAttachmentsForCache) {
              console.log('[QA Cache] 純文字問題，跳過快取搜尋，直接讓 AI 回答');
            }
            
            try {
              const { searchSimilarQuestion, saveToCache, updateTokensSaved } = await import('./qaCacheService');
              
              // 確定快取分類
              let cacheCategory: "exam" | "knowledge" | "learning_material" | "chapter" | "general" = "general";
              if (conversation.type === "exam") {
                cacheCategory = "exam";
              } else if (conversation.type === "knowledge") {
                cacheCategory = "knowledge";
              } else if (conversation.type === "learning_material") {
                cacheCategory = "learning_material";
              } else if (conversation.type === "chapter") {
                cacheCategory = "chapter";
              }
              
              // 只有圖片問題才搜尋快取
              if (hasImageAttachmentsForCache) {
                // 準備搜尋的問題文字（優先使用 OCR 提取的純題目文字）
                let searchQuery = input.content;
                if (extractedImageText && extractedImageText.length > 10) {
                  searchQuery = input.content + "\n" + extractedImageText;
                  console.log(`[QA Cache] Using combined text for search (user input + OCR): ${searchQuery.length} chars`);
                }
                
                // 搜尋相似問題
                // 對於 general 類型，不使用 contextId 過濾，並且搜尋所有類別的快取
                const useContextId = cacheCategory !== "general";
                const searchAllCategories = cacheCategory === "general";
                cacheHit = await searchSimilarQuestion(
                  searchQuery,
                  cacheCategory,
                  conversation.type,
                  useContextId ? conversation.id.toString() : undefined,
                  searchAllCategories
                );
              }
              
              if (cacheHit) {
                console.log(`[QA Cache] 快取命中！相似度: ${cacheHit.similarity.toFixed(4)}, 快取 ID: ${cacheHit.cacheId}, 命中次數: ${cacheHit.hitCount}`);
                
                // 更新快取命中次數（在顯示提示前更新，確保計數正確）
                const database = await getDb();
                if (database) {
                  await database
                    .update(qaCache)
                    .set({
                      hitCount: sql`${qaCache.hitCount} + 1`,
                      updatedAt: new Date(),
                    })
                    .where(eq(qaCache.id, cacheHit.cacheId));
                }
                
                // 區分同一用戶和多人提問
                let hitCountMessage = '';
                const isSameUser = cacheHit.userId === ctx.user.id;
                
                // 產生摘要（取前 150 字，避免助教稱呼問題）
                const rawAnswer = cacheHit.answer || '';
                // 去除開頭的稱呼語（如「同學，」「學姊當年」等）
                const cleanAnswer = rawAnswer.replace(/^[^\n]*?(同學[，,]|學[長姊姐][^，,\n]*[，,])/g, '').trim();
                const summaryLength = 150;
                const summary = cleanAnswer.length > summaryLength
                  ? cleanAnswer.slice(0, summaryLength) + '…'
                  : cleanAnswer;

                if (isSameUser) {
                  // 同一用戶重複提問：立即提示
                  const daysSince = calcDaysSince(cacheHit.createdAt);
                  const timeText = formatDaysSince(daysSince);
                  hitCountMessage = `\n\n🔄 **您之前在 ${timeText} 問過類似問題，以下是解題思路摘要：**\n\n> ${summary}\n\n<details><summary>▼ 查看完整舊答案</summary>\n\n${rawAnswer}\n\n</details>\n\n---\n`;
                } else if (cacheHit.userId === null || cacheHit.hitCount >= 1) {
                  // 情境 1：cached userId 為 null（舊快取記錄，無法判斷是否為同一用戶）
                  // 情境 2：hitCount >= 1（多人提問）
                  const totalAskers = cacheHit.hitCount + 2; // +2 是因為：1. 原始提問者 2. 當前提問者
                  hitCountMessage = `\n\n💡 **這題已有 ${totalAskers} 人問過，以下是解題思路摘要：**\n\n> ${summary}\n\n<details><summary>▼ 查看完整舊答案</summary>\n\n${rawAnswer}\n\n</details>\n\n---\n`;
                }
                
                aiResponse = hitCountMessage;
                usedCache = true;
                
                // 估算節省的 Token（假設平均問答消耗 500 tokens）
                const estimatedTokensSaved = 500;
                await updateTokensSaved(cacheHit.cacheId, estimatedTokensSaved);
              } else {
                console.log(`[QA Cache] 未找到相似問題，將調用 LLM`);
              }
            } catch (error) {
              console.error("[QA Cache] 快取搜尋失敗:", error);
              // 快取失敗不影響正常流程，繼續調用 LLM
            }
            
            // 3. 如果沒有快取命中，調用 LLM
            let response;
            if (!usedCache) {
            // 如果有老師搜尋結果，使用結構化輸出強制約束
            if (isTeacherQuery && teacherContext) {
              console.log(`[結構化輸出] 使用 JSON Schema 強制約束 AI 回答`);
              response = await invokeLLM({
                messages,
                response_format: {
                  type: "json_schema",
                  json_schema: {
                    name: "teacher_query_response",
                    strict: true,
                    schema: {
                      type: "object",
                      properties: {
                        searchResults: {
                          type: "object",
                          description: "資料庫搜尋結果",
                          properties: {
                            found: {
                              type: "boolean",
                              description: "是否找到老師資料"
                            },
                            teachers: {
                              type: "array",
                              description: "找到的老師名單和專長",
                              items: {
                                type: "string"
                              }
                            }
                          },
                          required: ["found", "teachers"],
                          additionalProperties: false
                        },
                        answer: {
                          type: "string",
                          description: "給學生的回答，必須基於 searchResults 中的資料"
                        }
                      },
                      required: ["searchResults", "answer"],
                      additionalProperties: false
                    }
                  }
                }
              });
              
              const content = response.choices[0]?.message?.content;
              if (content) {
                try {
                  const parsed = JSON.parse(content);
                  console.log(`[結構化輸出] 解析結果:`, parsed);
                  
                  // 將搜尋結果顯示在回答開頭
                  let debugInfo = "\n\n🔍 [資料庫搜尋] ";
                  if (parsed.searchResults.found && parsed.searchResults.teachers.length > 0) {
                    debugInfo += `找到 ${parsed.searchResults.teachers.length} 筆老師資料：${parsed.searchResults.teachers.join('、')}\n\n`;
                  } else {
                    debugInfo += "未找到老師資料\n\n";
                  }
                  
                  aiResponse = debugInfo + parsed.answer;
                } catch (error) {
                  console.error(`[結構化輸出] JSON 解析失敗:`, error);
                  aiResponse = content;
                }
              } else {
                aiResponse = "抱歉，我無法生成回應。";
              }
            } else {
              // 沒有老師搜尋結果，使用正常回答
              response = await invokeLLM({ 
                messages
              });
                const content = response.choices[0]?.message?.content;
                aiResponse = typeof content === 'string' ? content : "抱歉，我無法生成回應。";
              }
              
              // 記錄 token 使用量
              tokenUsage = response.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
            } // 結束 if (!usedCache)
        } catch (error) {
          console.error("[Message] AI generation error:", error);
          aiResponse = "抱歉，生成回應時發生錯誤。請稍後再試。";
          modelName = "gpt-4o";
        }

        // 在 AI 回答前直接添加搜尋結果（不依賴 AI 生成）
        if (isTeacherQuery && teacherContext.length > 0) {
          // 提取老師搜尋結果
          const teacherNameMatch = input.content.match(/([\u4e00-\u9fa5]{2,4})(老師|教授|講師)?/);
          const searchTerm = teacherNameMatch ? teacherNameMatch[1] : input.content;
          
          // 重新搜尋資料庫（確保獲取最新資料）
          try {
            const dbInstance = await db.getDb();
            if (dbInstance) {
              const teacherResults = await dbInstance
                .select()
                .from((await import('../../drizzle/schema')).teachers)
                .where(
                  (await import('drizzle-orm')).or(
                    (await import('drizzle-orm')).like((await import('../../drizzle/schema')).teachers.name, `%${searchTerm}%`),
                    (await import('drizzle-orm')).like((await import('../../drizzle/schema')).teachers.aliases, `%${searchTerm}%`)
                  )
                )
                .limit(5);
              
              if (teacherResults.length > 0) {
                // 直接在 AI 回答前添加搜尋結果
                let searchResultText = "\ud83d\udd0d **資料庫搜尋結果**\uff1a\u627e\u5230 " + teacherResults.length + " 筆老師資料\n\n";
                for (const teacher of teacherResults) {
                  searchResultText += `- **${teacher.name}**${teacher.aliases ? ` (${teacher.aliases})` : ''}\uff1a${teacher.specialties || '未提供'}\n`;
                }
                searchResultText += "\n---\n\n";
                aiResponse = searchResultText + aiResponse;
              } else {
                // 沒找到資料
                aiResponse = "\ud83d\udd0d **資料庫搜尋結果**\uff1a搜尋關鍵詞「" + searchTerm + "」，找到 0 筆資料。\n\n抱歉，根據目前的師資資料庫，我找不到相關資訊。\n\n---\n\n" + aiResponse;
              }
            }
          } catch (error) {
            console.error("[搜尋結果添加] 錯誤:", error);
          }
        }
        
        // 處理知識庫查詢標記
        const knowledgeBasePattern = /\(QUERY_KNOWLEDGE_BASE:\s*([^)]+)\)/g;
        let kbMatch;
        const kbSearchPromises: Promise<{ placeholder: string; searchResults: string }>[] = [];
        
        while ((kbMatch = knowledgeBasePattern.exec(aiResponse)) !== null) {
          const placeholder = kbMatch[0];
          const searchQuery = kbMatch[1].trim();
          
          kbSearchPromises.push(
            (async () => {
              try {
                console.log(`[Message] Searching knowledge base with query: "${searchQuery}"`);
                const results = await db.searchKnowledgeBasePdfs(searchQuery);
                
                if (results.length === 0) {
                  return { placeholder, searchResults: "[未找到相關講義]" };
                }
                
                // 格式化搜索結果
                let searchResultsText = "\n\n📚 **參考講義**：\n";
                for (const pdf of results.slice(0, 3)) { // 最多顯示 3 個結果
                  searchResultsText += `- [${pdf.title}](/pdf/${pdf.id}) (${pdf.category})\n`;
                  if (pdf.snippets && pdf.snippets.length > 0) {
                    // 顯示包含關鍵字的段落
                    searchResultsText += `  摘錄：${pdf.snippets[0]}\n`;
                  }
                }
                
                console.log(`[Message] Found ${results.length} PDFs in knowledge base`);
                return { placeholder, searchResults: searchResultsText };
              } catch (error) {
                console.error("[Message] Knowledge base search error:", error);
                return { placeholder, searchResults: "[知識庫搜索失敗]" };
              }
            })()
          );
        }

        // 等待所有知識庫搜索完成
        if (kbSearchPromises.length > 0) {
          const kbResults = await Promise.all(kbSearchPromises);
          for (const { placeholder, searchResults } of kbResults) {
            aiResponse = aiResponse.replace(placeholder, searchResults);
          }
        }

        // 處理考題引用標記
        const questionPattern = /\(SUGGEST_QUESTION:\s*(\d+)\)/g;
        let questionMatch;
        const questionPromises: Promise<{ placeholder: string; questionLink: string }>[] = [];
        
        while ((questionMatch = questionPattern.exec(aiResponse)) !== null) {
          const placeholder = questionMatch[0];
          const questionId = parseInt(questionMatch[1]);
          
          questionPromises.push(
            (async () => {
              try {
                console.log(`[Message] Fetching question ${questionId}`);
                const question = await db.getQuestionBankById(questionId);
                
                if (!question) {
                  return { placeholder, questionLink: "[考題不存在]" };
                }
                
                // 格式化考題連結
                const questionLink = `\n\n📝 **推薦題目**：[${question.question.substring(0, 30)}...](/question/${questionId})\n`;
                
                // 記錄引用
                await db.createQuestionReference({
                  conversationId: input.conversationId,
                  messageId: 0, // 會在儲存訊息後更新
                  questionBankId: questionId,
                  referenceType: "suggested",
                });
                
                console.log(`[Message] Question ${questionId} referenced`);
                return { placeholder, questionLink };
              } catch (error) {
                console.error("[Message] Question fetch error:", error);
                return { placeholder, questionLink: "[無法載入考題]" };
              }
            })()
          );
        }

        // 等待所有考題搜索完成
        if (questionPromises.length > 0) {
          const questionResults = await Promise.all(questionPromises);
          for (const { placeholder, questionLink } of questionResults) {
            aiResponse = aiResponse.replace(placeholder, questionLink);
          }
        }

        // 處理圖片生成標記
        const imageGenPattern = /\(GENERATE_IMAGE:\s*([^)]+)\)/g;
        let match;
        const imagePromises: Promise<{ placeholder: string; imageUrl: string }>[] = [];
        
        while ((match = imageGenPattern.exec(aiResponse)) !== null) {
          const placeholder = match[0];
          const prompt = match[1].trim();
          
          imagePromises.push(
            (async () => {
              try {
                const { generateImage } = await import("./_core/imageGeneration");
                console.log(`[Message] Generating image with prompt: "${prompt}"`);
                const { url } = await generateImage({ prompt });
                console.log(`[Message] Image generated successfully: ${url}`);
                return { placeholder, imageUrl: url || "" };
              } catch (error) {
                console.error("[Message] Image generation error:", error);
                console.error("[Message] Failed prompt:", prompt);
                return { placeholder, imageUrl: "" };
              }
            })()
          );
        }

        // 等待所有圖片生成完成
        if (imagePromises.length > 0) {
          const results = await Promise.all(imagePromises);
          for (const { placeholder, imageUrl } of results) {
            if (imageUrl) {
              aiResponse = aiResponse.replace(placeholder, `![Generated Image](${imageUrl})`);
            } else {
              aiResponse = aiResponse.replace(placeholder, "[圖片生成失敗]");
            }
          }
        }

        // 在 AI 回答最下方添加版本標記（用於驗證是否為最新版本）
        const versionTag = "\n\n---\n\n<sub>🔖 v4.0 | " + new Date().toISOString().slice(0, 16).replace('T', ' ') + "</sub>";
        aiResponse = aiResponse + versionTag;
        
        // ==================== 快取系統：保存新問答 ====================
        // 3. 如果沒有使用快取，保存新問答到快取系統
        // 策略：只有圖片問題才儲存快取，純文字問題不儲存
        const cacheCheckLog = `[${new Date().toISOString()}] [Cache Check]\n  usedCache: ${usedCache}\n  hasImageAttachmentsForCache: ${hasImageAttachmentsForCache}\n  aiResponse exists: ${!!aiResponse}\n  aiResponse length: ${aiResponse?.length}\n  has error: ${aiResponse?.includes('生成回應時發生錯誤')}\n  condition result: ${!usedCache && hasImageAttachmentsForCache && aiResponse && !aiResponse.includes('生成回應時發生錯誤')}\n`;
        fs.appendFileSync('/tmp/qa-cache-debug.log', cacheCheckLog);
        console.log('[Cache Check] usedCache:', usedCache);
        console.log('[Cache Check] hasImageAttachmentsForCache:', hasImageAttachmentsForCache);
        console.log('[Cache Check] aiResponse exists:', !!aiResponse);
        console.log('[Cache Check] aiResponse length:', aiResponse?.length);
        console.log('[Cache Check] aiResponse preview:', aiResponse?.substring(0, 100));
        console.log('[Cache Check] has error:', aiResponse?.includes('生成回應時發生錯誤'));
        console.log('[Cache Check] condition result:', !usedCache && hasImageAttachmentsForCache && aiResponse && !aiResponse.includes('生成回應時發生錯誤'));
        // 只有圖片問題才儲存快取（純文字問題不儲存，避免答非所問）
        if (CACHE_ENABLED && !usedCache && hasImageAttachmentsForCache && aiResponse && !aiResponse.includes('生成回應時發生錯誤')) {
          try {
            fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [QA Cache] 準備保存到快取...\n`);
            console.log(`[QA Cache] 準備保存到快取...`);
            const { saveToCache } = await import('./qaCacheService');
            
            // 確定快取分類
            let cacheCategory: "exam" | "knowledge" | "learning_material" | "chapter" | "general" = "general";
            if (conversation.type === "exam") {
              cacheCategory = "exam";
            } else if (conversation.type === "knowledge") {
              cacheCategory = "knowledge";
            } else if (conversation.type === "learning_material") {
              cacheCategory = "learning_material";
            } else if (conversation.type === "chapter") {
              cacheCategory = "chapter";
            }
            
            // 移除版本標記後再保存到快取
            const cleanAnswer = aiResponse.replace(versionTag, '').trim();
            
            // 準備保存的問題文字（合併用戶輸入和圖片提取的文字）
            let questionToSave = input.content;
            if (extractedImageText && extractedImageText.length > 10) {
              questionToSave = input.content + "\n" + extractedImageText;
              console.log(`[QA Cache] Saving combined text (user input + OCR): ${questionToSave.length} chars`);
            }
            
            // 對於 general 類型，不儲存 contextId，以便在不同對話中也能命中快取
            const useContextId = cacheCategory !== "general";
            console.log(`[QA Cache] 儲存參數: category=${cacheCategory}, contextType=${conversation.type}, contextId=${useContextId ? conversation.id : 'undefined'}, userId=${ctx.user.id}`);
            
            const cacheId = await saveToCache(
              questionToSave,
              cleanAnswer,
              cacheCategory,
              conversation.type,
              useContextId ? conversation.id.toString() : undefined,
              3, // qualityScore
              ctx.user.id // createdBy
            );
            
            fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [QA Cache] 新問答已保存到快取系統，快取 ID: ${cacheId}\n`);
            console.log(`[QA Cache] 新問答已保存到快取系統，快取 ID: ${cacheId}`);
          } catch (error) {
            fs.appendFileSync('/tmp/qa-cache-debug.log', `[${new Date().toISOString()}] [QA Cache] 快取保存失敗: ${error}\n${error instanceof Error ? error.stack : ''}\n`);
            console.error("[QA Cache] 快取保存失敗:", error);
            console.error("[QA Cache] 錯誤堆疊:", error instanceof Error ? error.stack : error);
            // 快取失敗不影響正常流程
          }
        }
        
        // ==================== 問答記錄：保存到資料庫 ====================
        // 4. 保存問答記錄到 qa_records 表
        if (aiResponse && !aiResponse.includes('生成回應時發生錯誤')) {
          try {
            const dbInstance = await db.getDb();
            if (dbInstance) {
              const { qaRecords } = await import('../drizzle/schema');
              
              // 準備問答記錄資料
              const recordData: any = {
                userId: ctx.user.id,
                questionText: input.content,
                contextType: conversation.type,
                contextId: conversation.id,
                aiAnswer: aiResponse.replace(versionTag, '').trim(),
                answerSource: standardAnswer ? 'hybrid' : (usedCache ? 'cache' : 'ai_generated'),
                tokenUsed: tokenUsage?.total_tokens || 0,
                responseTime: Date.now() - Date.now(), // 簡化處理，實際應記錄真實回應時間
                createdAt: new Date(),
              };
              
              // 如果有標準答案，關聯標準答案 ID
              if (standardAnswer) {
                recordData.standardAnswerId = standardAnswer.id;
              }
              
              await dbInstance.insert(qaRecords).values(recordData);
              
              console.log(`[QA Record] 問答記錄已保存，來源: ${recordData.answerSource}`);
            }
          } catch (error) {
            console.error("[QA Record] 問答記錄保存失敗:", error);
            // 記錄失敗不影響正常流程
          }
        }
        
        // 儲存AI回應（包含 token 統計）
        const assistantMessageId = await db.createMessage({
          conversationId: input.conversationId,
          role: "assistant",
          content: aiResponse,
          aiModel: input.aiModel,
          modelName,
          inputTokens: tokenUsage.prompt_tokens,
          outputTokens: tokenUsage.completion_tokens,
          totalTokens: tokenUsage.total_tokens,
        });

        // 更新用戶使用統計
        await db.updateTodayUsageStats(ctx.user.id, {
          messageCount: 1, // 累加 1 次對話
          inputTokens: tokenUsage.prompt_tokens,
          outputTokens: tokenUsage.completion_tokens,
          totalTokens: tokenUsage.total_tokens,
        });

        // 如果是第一次對話（檢查訊息數量），自動生成標題
        const messageCount = await db.getMessageCountByConversationId(input.conversationId);
        if (messageCount <= 2 && (!conversation.title || conversation.title === "新對話" || conversation.title === "")) {
          try {
          const titleResponse = await invokeLLM({
              messages: [
                {
                  role: "system",
                  content: "根據以下對話內容，生成一個 3～5 字的繁體中文短標題，概括對話的主題。範例：「民法簽名效力」、「行政法程序」、「機率基礎」。只回覆標題本身，不要引號、標點符號或其他內容。",
                },
                {
                  role: "user",
                  content: `學生問題：${input.content.slice(0, 200)}`,
                },
              ],
            });

            const titleContent = titleResponse.choices[0]?.message?.content;
            const generatedTitle = typeof titleContent === 'string' ? titleContent.trim() : "";
            await db.updateConversation(input.conversationId, {
              title: generatedTitle.replace(/^["']|["']$/g, ""), // 移除引號
            });
          } catch (error) {
            console.error("[Message] Title generation error:", error);
          }
        }

        // 準備返回的參考講義資訊（使用分頁資訊）
        // 只有管理員才能看到 PDF 來源資訊
        const referencedPdfs = (isAdmin && knowledgeBaseContext) ? relevantPages.map(page => ({
          id: page.pdfId,
          title: page.pdfTitle,
          category: page.pdfCategory,
          pageNumber: page.pageNumber,
        })) : [];

        return {
          userMessageId,
          assistantMessageId,
          aiResponse,
          modelName,
          referencedPdfs, // 添加參考講義資訊
        };
      }),

    // 獲取對話的所有訊息
    list: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return db.getMessagesByConversationId(input.conversationId);
      }),

    // 取得整段對話的 Markdown 供匯出
    getConversationMarkdown: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }
        const messages = await db.getMessagesByConversationId(input.conversationId);
        const title = conversation.title || "對話記錄";
        let md = `# ${title}\n\n`;
        md += `> 匯出時間：${new Date().toLocaleString('zh-TW')}\n\n---\n\n`;
        for (const msg of messages) {
          if (msg.role === 'user') {
            md += `## 🙋 學生提問\n\n${msg.content}\n\n`;
          } else if (msg.role === 'assistant') {
            md += `## 🤖 AI 解說\n\n${msg.content}\n\n---\n\n`;
          }
        }
        return { markdown: md, title };
      }),
  }),

  // ==================== 系統設定 ====================
  settings: router({
    // 獲取目前使用的 AI 模型（公開讀取，不需要管理員權限）
    getActiveModel: publicProcedure.query(async () => {
      const model = await db.getSystemSetting('ai_model');
      return model || 'gemma4';
    }),

    // 獲取系統設定
    get: protectedProcedure
      .input(z.object({ key: z.string() }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        return db.getSystemSetting(input.key);
      }),

    // 設定系統設定
    set: protectedProcedure
      .input(
        z.object({
          key: z.string(),
          value: z.string(),
          description: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        await db.setSystemSetting(input.key, input.value, input.description);
        return { success: true };
      }),

    // 獲取所有系統設定
    getAll: protectedProcedure.query(async ({ ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new Error("Unauthorized: Admin only");
      }
      return db.getAllSystemSettings();
    }),

    // 後端測試 Ollama 連線（避免前端 CORS 問題）
    testOllamaConnection: protectedProcedure
      .input(z.object({ url: z.string() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8000);
          const resp = await fetch(`${input.url.replace(/\/$/, '')}/api/tags`, {
            signal: controller.signal,
            headers: { 'ngrok-skip-browser-warning': 'true' },
          });
          clearTimeout(timeout);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const data = await resp.json() as { models?: Array<{ name: string }> };
          const models = (data.models || []).map((m) => m.name);
          return { success: true, models };
        } catch (e: any) {
          return { success: false, error: e.message || 'Connection failed' };
        }
      }),
  }),  // ==================== 問題管理（管理員） ====================
  questions: router({
    // 獲取學生問題列表
    getList: protectedProcedure
      .input(
        z.object({
          userId: z.number().optional(),
          subject: z.string().optional(),
          keyword: z.string().optional(),
          contentFlag: z.enum(["normal", "inappropriate", "offtopic", "spam"]).optional(),
          limit: z.number().default(50),
          offset: z.number().default(0),
        })
      )
      .query(async ({ ctx, input }) => {
        // 檢查權限：查看學生問題列表
        requirePermission(ctx.user, "view_student_questions");

        return db.getStudentQuestions(input);
      }),

    // 標記問題
    flag: protectedProcedure
      .input(
        z.object({
          messageId: z.number(),
          contentFlag: z.enum(["normal", "inappropriate", "offtopic", "spam"]),
          flagNote: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查權限：查看學生問題列表
        requirePermission(ctx.user, "view_student_questions");

        return db.flagMessage({
          messageId: input.messageId,
          contentFlag: input.contentFlag,
          flaggedBy: ctx.user.id,
          flagNote: input.flagNote,
        });
      }),

    // 批量標記問題
    batchFlag: protectedProcedure
      .input(
        z.object({
          messageIds: z.array(z.number()),
          contentFlag: z.enum(["normal", "inappropriate", "offtopic", "spam"]),
          flagNote: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查權限：查看學生問題列表
        requirePermission(ctx.user, "view_student_questions");

        return db.batchFlagMessages({
          messageIds: input.messageIds,
          contentFlag: input.contentFlag,
          flaggedBy: ctx.user.id,
          flagNote: input.flagNote,
        });
      }),

    // 獲取問題統計
    getStats: protectedProcedure
      .input(
        z.object({
          userId: z.number().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 檢查權限：查看學生問題列表
        requirePermission(ctx.user, "view_student_questions");

        return db.getQuestionStats(input.userId);
      }),
  }),

  // ==================== 語音轉文字 ====================
  voice: router({
    // 上傳檔案
    upload: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          fileData: z.string(), // base64
          fileName: z.string(),
          mimeType: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const isAdmin = ctx.user.role === "admin";
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        // 解碼base64並上傳到S3
        const buffer = Buffer.from(input.fileData, "base64");
        const fileKey = `conversations/${input.conversationId}/${Date.now()}-${input.fileName}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);

        // 提取檔案內容
        // 根據檔案副檔名修正 MIME type（備用方案）
        let mimeType = input.mimeType;
        const fileExtension = input.fileName.toLowerCase().split('.').pop();
        if (fileExtension === 'pdf' && !mimeType.includes('pdf')) {
          mimeType = 'application/pdf';
          console.log('[File] Corrected MIME type to application/pdf based on file extension');
        } else if ((fileExtension === 'docx' || fileExtension === 'doc') && !mimeType.includes('word')) {
          mimeType = fileExtension === 'docx' 
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'application/msword';
          console.log(`[File] Corrected MIME type to ${mimeType} based on file extension`);
        } else if (fileExtension === 'txt' && !mimeType.includes('text')) {
          mimeType = 'text/plain';
          console.log('[File] Corrected MIME type to text/plain based on file extension');
        }

        let extractedContent = "";
        try {
          const result = await processUploadedFile(buffer, mimeType);
          extractedContent = result.text;
        } catch (error) {
          console.error("[File] Extraction error:", error);
          // 如果是頁數超過限制或字數超過限制，直接拋出錯誤阻止上傳
          if (error instanceof Error) {
            const errorMsg = error.message;
            // 檢查是否是頁數或字數限制錯誤
            if (errorMsg.includes('超過') && (errorMsg.includes('頁') || errorMsg.includes('字'))) {
              // 直接拋出錯誤，阻止上傳
              throw error;
            }
            // 其他錯誤（如格式不支援），記錄錯誤但仍然允許上傳
            extractedContent = `[檔案處理錯誤: ${error.message}]`;
          }
        }

        // 儲存檔案記錄
        const fileId = await db.createConversationFile({
          conversationId: input.conversationId,
          fileName: input.fileName,
          fileUrl: url,
          fileKey,
          mimeType, // 使用修正後的 MIME type
          fileSize: buffer.length,
          extractedContent,
        });

        return {
          fileId,
          fileUrl: url,
          fileName: input.fileName,
          extractedContent,
        };
      }),

    // 獲取對話的所有檔案
    list: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return db.getFilesByConversationId(input.conversationId);
      }),

    // 語音識別（語音轉文字）
    transcribe: protectedProcedure
      .input(
        z.object({
          audioBase64: z.string(), // Base64 編碼的音頻檔案
          filename: z.string(), // 檔案名（需要包含副檔名，例如 "audio.webm"）
        })
      )
      .mutation(async ({ input }) => {
        const { transcribeAudio } = await import("./voice");
        
        // 將 Base64 轉換為 Buffer
        const audioBuffer = Buffer.from(input.audioBase64, "base64");
        
        // 調用 Whisper API 進行語音識別
        const text = await transcribeAudio(audioBuffer, input.filename);
        
        console.log(`[voice.transcribe] Transcribed audio: ${text}`);
        
        return {
          success: true,
          text: text,
        };
      }),

    // 語音合成（文字轉語音）
    synthesize: protectedProcedure
      .input(
        z.object({
          text: z.string(), // 要合成的文字
          voice: z.enum(["alloy", "echo", "fable", "onyx", "nova", "shimmer"]).optional(), // 音色
        })
      )
      .mutation(async ({ input }) => {
        const { synthesizeSpeech } = await import("./voice");
        
        // 調用 TTS API 進行語音合成
        const audioBuffer = await synthesizeSpeech(input.text, input.voice);
        
        // 將 Buffer 轉換為 Base64
        const audioBase64 = audioBuffer.toString("base64");
        
        console.log(`[voice.synthesize] Synthesized speech for text: ${input.text.substring(0, 50)}...`);
        
        return {
          success: true,
          audioBase64: audioBase64,
          mimeType: "audio/mpeg",
        };
      }),
  }),

  // ==================== 標籤管理 ====================
  tag: router({
    create: protectedProcedure
      .input(
        z.object({
          name: z.string(),
          category: z.string().optional(),
          color: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const tagId = await db.createTag(input);
        return { tagId };
      }),

    list: protectedProcedure.query(async () => {
      return db.getAllTags();
    }),

    addToConversation: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          tagId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.addTagToConversation(input.conversationId, input.tagId);
        return { success: true };
      }),

    getByConversation: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return db.getTagsByConversationId(input.conversationId);
      }),
  }),

  // ==================== Ollama健康檢查 ====================
  ollama: router({
    health: protectedProcedure.query(async () => {
      return checkOllamaHealth();
    }),
  }),

  // ==================== 統計功能 ====================
  stats: router({
    // 獲取用戶個人統計
    getUserStats: protectedProcedure
      .input(
        z.object({
          startDate: z.string().optional(),
          endDate: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        const { getUserStats } = await import("./stats");
        const startDate = input.startDate ? new Date(input.startDate) : undefined;
        const endDate = input.endDate ? new Date(input.endDate) : undefined;
        return getUserStats(ctx.user.id, startDate, endDate);
      }),

    // 獲取管理員統計（全體數據）
    getAdminStats: protectedProcedure
      .input(
        z.object({
          startDate: z.string().optional(),
          endDate: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }

        const { getAdminStats } = await import("./stats");
        const startDate = input.startDate ? new Date(input.startDate) : undefined;
        const endDate = input.endDate ? new Date(input.endDate) : undefined;
        return getAdminStats(startDate, endDate);
      }),

    // 獲取所有學生問題列表（管理員用）
    getAllQuestions: protectedProcedure
      .input(
        z.object({
          limit: z.number().optional(),
          offset: z.number().optional(),
          startDate: z.string().optional(),
          endDate: z.string().optional(),
          subject: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }

        const { getAllQuestions } = await import("./stats");
        const startDate = input.startDate ? new Date(input.startDate) : undefined;
        const endDate = input.endDate ? new Date(input.endDate) : undefined;
        return getAllQuestions({
          limit: input.limit,
          offset: input.offset,
          startDate,
          endDate,
          subject: input.subject,
        });
      }),

    // 獲取常見問題關鍵字（管理員用）
    getCommonKeywords: protectedProcedure
      .input(
        z.object({
          limit: z.number().optional(),
        })
      )
      .query(async ({ ctx }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }

        const { getCommonKeywords } = await import("./stats");
        return getCommonKeywords();
      }),

    // 獲取網路搜尋用量統計（管理員專用）
    getWebSearchStats: protectedProcedure
      .input(
        z.object({
          period: z.enum(['daily', 'monthly']).default('daily'),
          days: z.number().optional().default(30),
        })
      )
      .query(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '僅管理員可存取' });
        }
        const db = getDb();
        const { period, days } = input;

        if (period === 'daily') {
          // 每日各引擎用量（最近 N 天）
          const rows = await db.execute(
            `SELECT DATE(created_at) as date,
                    engine,
                    COUNT(*) as count,
                    SUM(CASE WHEN is_admin = 0 THEN 1 ELSE 0 END) as user_count,
                    SUM(CASE WHEN is_admin = 1 THEN 1 ELSE 0 END) as admin_count
             FROM web_search_logs
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
             GROUP BY DATE(created_at), engine
             ORDER BY date ASC, engine ASC`,
            [days]
          );
          return { period: 'daily', data: rows[0] as any[] };
        } else {
          // 每月各引擎用量（最近 12 個月）
          const rows = await db.execute(
            `SELECT DATE_FORMAT(created_at, '%Y-%m') as month,
                    engine,
                    COUNT(*) as count,
                    SUM(CASE WHEN is_admin = 0 THEN 1 ELSE 0 END) as user_count,
                    SUM(CASE WHEN is_admin = 1 THEN 1 ELSE 0 END) as admin_count
             FROM web_search_logs
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
             GROUP BY DATE_FORMAT(created_at, '%Y-%m'), engine
             ORDER BY month ASC, engine ASC`,
            []
          );
          return { period: 'monthly', data: rows[0] as any[] };
        }
      }),

    // 獲取網路搜尋用量總覽（管理員專用）
    getWebSearchSummary: protectedProcedure
      .query(async ({ ctx }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '僅管理員可存取' });
        }
        const db = getDb();
        const rows = await db.execute(
          `SELECT
             engine,
             COUNT(*) as total,
             SUM(CASE WHEN created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) as last30days,
             SUM(CASE WHEN created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) as last7days,
             SUM(CASE WHEN DATE(created_at) = CURDATE() THEN 1 ELSE 0 END) as today
           FROM web_search_logs
           GROUP BY engine
           ORDER BY total DESC`,
          []
        );
        const totalRow = await db.execute(
          `SELECT COUNT(*) as total,
                  SUM(CASE WHEN created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) as last30days,
                  SUM(CASE WHEN created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) as last7days,
                  SUM(CASE WHEN DATE(created_at) = CURDATE() THEN 1 ELSE 0 END) as today
           FROM web_search_logs`,
          []
        );
        return {
          byEngine: rows[0] as any[],
          total: (totalRow[0] as any[])[0],
        };
      }),
  }),

  // ==================== 使用統計 ====================
  usage: router({
    // 獲取今日使用統計和限制資訊
    getTodayStats: protectedProcedure.query(async ({ ctx }) => {
      const stats = await db.getTodayUsageStats(ctx.user.id);
      const limitCheck = await db.checkDailyLimit(ctx.user.id, ctx.user.subscriptionPlan || "free");
      
      return {
        stats: stats || {
          messageCount: 0,
          conversationCount: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          filesUploaded: 0,
        },
        limit: limitCheck,
        subscriptionPlan: ctx.user.subscriptionPlan || "free",
      };
    }),

    // 獲取歷史使用統計（最近 30 天）
    getHistory: protectedProcedure.query(async ({ ctx }) => {
      const history = await db.getUsageStatsHistory(ctx.user.id, 30);
      return history;
    }),
  }),

  // ==================== 考題管理 ====================
  exam: router({
    // 獲取所有考試類型
    getCategories: publicProcedure.query(async () => {
      return db.getAllExamCategories();
    }),

    // 創建考試類型（管理員專用）
    createCategory: protectedProcedure
      .input(
        z.object({
          name: z.string().min(1),
          description: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        return db.createExamCategory(input);
      }),

    // 更新考試類型（管理員專用）
    updateCategory: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          name: z.string().min(1).optional(),
          description: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        const { id, ...data } = input;
        return db.updateExamCategory(id, data);
      }),

    // 刪除考試類型（管理員專用）
    deleteCategory: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        await db.deleteExamCategory(input.id);
        return { success: true };
      }),

    // 獲取所有科目
    getSubjects: publicProcedure.query(async () => {
      return db.getAllExamSubjects();
    }),

    // 創建考試科目（管理員專用）
    createSubject: protectedProcedure
      .input(
        z.object({
          categoryId: z.number(),
          name: z.string().min(1),
          description: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        return db.createExamSubject(input);
      }),

    // 更新考試科目（管理員專用）
    updateSubject: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          categoryId: z.number().optional(),
          name: z.string().min(1).optional(),
          description: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        const { id, ...data } = input;
        return db.updateExamSubject(id, data);
      }),

    // 刪除考試科目（管理員專用）
    deleteSubject: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }
        await db.deleteExamSubject(input.id);
        return { success: true };
      }),

    // 獲取指定類型的科目
    getSubjectsByCategory: publicProcedure
      .input(z.object({ categoryId: z.number() }))
      .query(async ({ input }) => {
        return db.getSubjectsByCategory(input.categoryId);
      }),

    // 獲取題目列表（支援篩選和分頁）
    getQuestions: publicProcedure
      .input(
        z.object({
          subjectId: z.number(),
          year: z.number().optional(),
          difficulty: z.enum(["easy", "medium", "hard"]).optional(),
          questionType: z.enum(["multiple_choice", "essay"]).optional(),
          limit: z.number().optional().default(20),
          offset: z.number().optional().default(0),
        })
      )
      .query(async ({ input }) => {
        return db.getQuestionsBySubject(input.subjectId, {
          year: input.year,
          difficulty: input.difficulty,
          questionType: input.questionType,
          limit: input.limit,
          offset: input.offset,
        });
      }),

    // 獲取題目詳情
    getQuestionById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return db.getQuestionById(input.id);
      }),

    // 記錄答題（僅登入用戶）
    submitAnswer: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
          userAnswer: z.string(),
          timeSpent: z.number().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 獲取題目詳情
        const question = await db.getQuestionById(input.questionId);
        if (!question) {
          throw new Error("Question not found");
        }

        // 判斷答案是否正確
        const isCorrect = input.userAnswer.toUpperCase() === question.correctAnswer?.toUpperCase();

        // 記錄練習
        await db.recordPractice({
          userId: ctx.user.id,
          questionId: input.questionId,
          userAnswer: input.userAnswer,
          isCorrect: isCorrect ? "true" : "false",
          timeSpent: input.timeSpent,
        });

        return {
          isCorrect,
          correctAnswer: question.correctAnswer,
          explanation: question.explanation,
        };
      }),

    // 獲取用戶答題統計
    getMyStats: protectedProcedure.query(async ({ ctx }) => {
      return db.getUserQuestionStats(ctx.user.id);
    }),

    // 獲取用戶在指定科目的統計
    getSubjectStats: protectedProcedure
      .input(z.object({ subjectId: z.number() }))
      .query(async ({ ctx, input }) => {
        return db.getUserSubjectStats(ctx.user.id, input.subjectId);
      }),

    // 獲取用戶的錯題記錄
    getWrongQuestions: protectedProcedure
      .input(z.object({ limit: z.number().optional().default(20) }))
      .query(async ({ ctx, input }) => {
        return db.getUserWrongQuestions(ctx.user.id, input.limit);
      }),

    // AI 智能推薦題目
    getRecommendations: protectedProcedure
      .input(z.object({ limit: z.number().optional().default(10) }))
      .query(async ({ ctx, input }) => {
        return db.getRecommendedQuestions(ctx.user.id, input.limit);
      }),

    // 管理員：創建題目
    createQuestion: protectedProcedure
      .input(
        z.object({
          subjectId: z.number(),
          year: z.number(),
          questionType: z.enum(["multiple_choice", "essay"]),
          difficulty: z.enum(["easy", "medium", "hard"]),
          questionText: z.string(),
          optionA: z.string().optional(),
          optionB: z.string().optional(),
          optionC: z.string().optional(),
          optionD: z.string().optional(),
          correctAnswer: z.string().optional(),
          explanation: z.string().optional(),
          sourceUrl: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }

        return db.createExamQuestion(input);
      }),

    // 隨機抽取含圖片的題目（用於 AI 出題）
    getRandomQuestionsWithImages: publicProcedure
      .input(
        z.object({
          subjectId: z.number().optional(),
          count: z.number().optional().default(1),
        })
      )
      .query(async ({ input }) => {
        return db.getRandomQuestionsWithImages(input.subjectId, input.count);
      }),

    // 隨機抽取題組（含圖片和子題目）
    getRandomQuestionGroupsWithImages: publicProcedure
      .input(
        z.object({
          subjectId: z.number().optional(),
          count: z.number().optional().default(1),
        })
      )
      .query(async ({ input }) => {
        return db.getRandomQuestionGroupsWithImages(input.subjectId, input.count);
      }),

    // 獲取所有考題（不限制 subjectId，用於考卷題目選擇器）
    getAllQuestions: publicProcedure
      .input(
        z.object({
          status: z.enum(["pending", "approved", "rejected"]).optional(),
          subject: z.string().optional(),
          year: z.number().optional(),
          questionType: z.enum(["single_choice", "multiple_choice", "essay", "fill_blank"]).optional(),
          searchKeyword: z.string().optional(),
          limit: z.number().optional().default(100),
          offset: z.number().optional().default(0),
        })
      )
      .query(async ({ input }) => {
        return await db.getAllExamQuestions(input);
      }),
   }),

  // ==================== PDF 知識庫管理（僅限 admin） ====================
  knowledgeBase: router({
    // 上傳文件（來自本地端 GUI）
    uploadDocument: protectedProcedure
      .input(
        z.object({
          title: z.string(),
          content: z.string(),
          format: z.enum(["text", "markdown", "json", "latex"]),
          category: z.string(),
          subject: z.string().optional(),
          metadata: z.record(z.any()).optional(), // 元數據：來源檔名、頁數、處理時間等
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 將文件內容儲存到 S3
        const fileExtension = input.format === "markdown" ? "md" : input.format === "json" ? "json" : "txt";
        const fileName = `${input.title}_${Date.now()}.${fileExtension}`;
        const fileKey = `knowledge/${ctx.user.id}/${fileName}`;
        
        const { url } = await storagePut(
          fileKey,
          input.content,
          `text/${input.format === "markdown" ? "markdown" : "plain"}`
        );

        // 創建知識庫記錄
        const pdfId = await db.createKnowledgeBasePdf({
          title: input.title,
          type: "knowledge",
          pdfType: "exam", // 預設值
          source: "manual_upload_knowledge",
          category: input.category,
          subject: input.subject,
          description: JSON.stringify(input.metadata || {}),
          fileName,
          fileUrl: url,
          fileKey,
          fileSize: Buffer.byteLength(input.content, "utf8"),
          pageCount: 1, // 文字文件視為單頁
          extractedContent: input.content,
          status: "completed",
          uploadedBy: ctx.user.id,
        });

        return { 
          success: true, 
          pdfId,
          fileUrl: url,
        };
      }),

    // 上傳 PDF（使用獨立模組）
     uploadPdf: protectedProcedure
      .input(uploadPdfInputSchema)
      .mutation(async ({ ctx, input }) => {
        // 檢查權限
        if (ctx.user.role !== "admin") {
          throw new Error("Only admin can upload PDF");
        }
        // 調用獨立模組處理上傳和解析
        const uploadResult = await uploadPdfHandler(input, ctx.user.id);
        
        // 若為知識庫類型（knowledge/handout/book），上傳完成後自動在背景觸發向量化
        const isKnowledgeType = input.pdfType === 'knowledge' || input.pdfType === 'handout' || input.pdfType === 'book' || input.type === 'knowledge';
        if (isKnowledgeType && uploadResult.success && uploadResult.id) {
          const pdfId = uploadResult.id;
          // 背景執行，不阻塞回傳（fire-and-forget）
          (async () => {
            try {
              console.log(`[uploadPdf] Auto-vectorizing PDF ${pdfId} in background...`);
              const { generateEmbedding } = await import('./embeddingHelper');
              const pdf = await db.getKnowledgeBasePdfById(pdfId);
              if (!pdf) return;
              const pages = await db.getKnowledgeBasePagesByPdfId(pdfId);
              let fullText: string;
              if (pages && pages.length > 0) {
                fullText = pages.map((p: any) => p.pageContent || '').join('\n\n');
              } else if (pdf.extractedContent && pdf.extractedContent.length > 0) {
                fullText = pdf.extractedContent;
              } else {
                console.log(`[uploadPdf] Auto-vectorize skipped: no text content for PDF ${pdfId}`);
                return;
              }
              const uploadBatchId = `pdf_${pdfId}_${Date.now()}`;
              const chunkSize = 1500;
              const overlap = 200;
              const chunks: string[] = [];
              let start = 0;
              while (start < fullText.length) {
                const end = Math.min(start + chunkSize, fullText.length);
                chunks.push(fullText.slice(start, end));
                start += chunkSize - overlap;
              }
              const getDb = (await import('./_core/db')).getDb;
              const { knowledgeChunks } = await import('../drizzle/schema');
              const { eq } = await import('drizzle-orm');
              const dbConn = await getDb();
              await dbConn.delete(knowledgeChunks).where(eq(knowledgeChunks.pdfId, pdfId));
              for (let i = 0; i < chunks.length; i++) {
                const embedding = await generateEmbedding(chunks[i]);
                await dbConn.insert(knowledgeChunks).values({
                  pdfId,
                  documentTitle: pdf.title,
                  category: pdf.category || '',
                  chunkIndex: i,
                  chunkText: chunks[i],
                  embedding: JSON.stringify(embedding),
                  uploadBatchId,
                });
              }
              console.log(`[uploadPdf] Auto-vectorize SUCCESS: PDF ${pdfId} → ${chunks.length} chunks`);
            } catch (err) {
              console.error(`[uploadPdf] Auto-vectorize ERROR for PDF ${pdfId}:`, err);
            }
          })();
        }
        
        return { ...uploadResult, autoVectorizing: isKnowledgeType && uploadResult.success };
      }),

    // 獲取 PDF 列表
    list: protectedProcedure
      .input(
        z.object({
          type: z.enum(["exam", "knowledge"]).optional(), // 類型篩選
          category: z.string().optional(),
        }).optional()
      )
      .query(async ({ ctx, input }) => {
        const params = input || {};
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const pdfs = await db.getKnowledgeBasePdfs({ type: params.type, category: params.category });
        console.log(`[knowledgeBase.list] 查詢到 ${pdfs.length} 個 PDF`);

        // 直接從 knowledge_base_pdfs 表讀取付費設定（accessType 和 pointsRequired 已經包含在 pdf 物件中）
        return pdfs;
      }),

    // 獲取 PDF 詳情
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        return db.getKnowledgeBasePdfById(input.id);
      }),

    // 刪除 PDF
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 刪除前先清除 sourceMetadata 中的 aiSourceId（讓素材可重新匯入）
        try {
          const dbConn = await getDb();
          if (dbConn) {
            await dbConn.update(knowledgeBasePdfs)
              .set({ sourceMetadata: null })
              .where(eq(knowledgeBasePdfs.id, input.id));
          }
        } catch {}
        await db.deleteKnowledgeBasePdf(input.id);
        return { success: true };
      }),

    // 更新 PDF
    updatePdf: protectedProcedure
      .input(z.object({ 
        id: z.number(),
        title: z.string().optional(),
        category: z.string().optional(),
        subject: z.string().optional(),
        description: z.string().optional(),
        source: z.enum([
          "manual_upload_exam",
          "exam_gov_crawler",
          "school_crawler",
          "manual_upload_knowledge",
          "mocat_knowledge",
          "mocat_judgment",
          "higher_edu",
          "ebook",
          "lecture_notes"
        ]).optional(),
        sourceCategory: z.string().optional(),
        tags: z.array(z.string()).optional(), // 標籤列表
        linkedBookIds: z.array(z.number()).optional(), // 關聯的智能書本 ID 列表
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 如果有傳入 linkedBookIds，將其合併到 tags JSON 中
        let tagsValue: string | undefined = undefined;
        if (input.linkedBookIds !== undefined || input.tags !== undefined) {
          // 先讀取現有 tags
          const dbConn = await getDb();
          if (!dbConn) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
          const [existingRow] = await dbConn.select({ tags: knowledgeBasePdfs.tags }).from(knowledgeBasePdfs).where(eq(knowledgeBasePdfs.id, input.id));
          let existingTagsObj: any = {};
          if (existingRow?.tags) {
            try { existingTagsObj = JSON.parse(existingRow.tags as string); } catch {}
          }
          if (input.tags !== undefined) {
            existingTagsObj.labels = input.tags;
          }
          if (input.linkedBookIds !== undefined) {
            existingTagsObj.linkedBookIds = input.linkedBookIds;
          }
          tagsValue = JSON.stringify(existingTagsObj);
        }

        await db.updateKnowledgeBasePdf(input.id, {
          title: input.title,
          category: input.category,
          subject: input.subject,
          description: input.description,
          source: input.source,
          sourceCategory: input.sourceCategory,
          tags: tagsValue ?? (input.tags ? JSON.stringify(input.tags) : undefined),
        });
        return { success: true };
      }),

    // 搜尋 PDF
    search: protectedProcedure
      .input(z.object({ keyword: z.string() }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        return db.searchKnowledgeBasePdfs(input.keyword);
      }),

    // 更新 PDF 的付費設定
    updateAccessSettings: protectedProcedure
      .input(z.object({
        pdfId: z.number(),
        accessType: z.enum(["free", "paid", "class_only"]),
        pointsRequired: z.number().min(0).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const database = await getDb();
        if (!database) {
          throw new Error("資料庫連線失敗");
        }

        // 更新 knowledge_base_pdfs 表的付費設定
        await database.execute(
          sql`UPDATE knowledge_base_pdfs 
              SET accessType = ${input.accessType}, 
                  pointsRequired = ${input.pointsRequired || 0}
              WHERE id = ${input.pdfId}`
        );

        return { success: true };
      }),

    // ==================== 本地端 GUI 上傳 API ====================
    // 上傳知識庫內容（支援本地端 GUI）
    upload: protectedProcedure
      .input(uploadKnowledgeInputSchema)
      .mutation(async ({ ctx, input }) => {
        return uploadKnowledgeHandler(input, ctx.user.id);
      }),

    // 列出知識庫項目（支援過濾）
    listItems: protectedProcedure
      .input(listKnowledgeInputSchema)
      .query(async ({ ctx, input }) => {
        return listKnowledgeHandler(input);
      }),

    // 取得單一知識庫項目
    getItem: protectedProcedure
      .input(getKnowledgeByIdInputSchema)
      .query(async ({ ctx, input }) => {
        return getKnowledgeByIdHandler(input);
      }),

    // 刪除知識庫項目
    deleteItem: protectedProcedure
      .input(deleteKnowledgeInputSchema)
      .mutation(async ({ ctx, input }) => {
        return deleteKnowledgeHandler(input, ctx.user.id);
      }),

    // 搜尋知識庫
    searchItems: protectedProcedure
      .input(searchKnowledgeInputSchema)
      .query(async ({ ctx, input }) => {
        return searchKnowledgeHandler(input);
      }),

    // 獲取學校來源選項（用於 sourceCategory 下拉選單）
    getSchoolSources: protectedProcedure
      .input(z.object({ 
        searchKeyword: z.string().optional(),
        limit: z.number().optional().default(100),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const schools = await db.getGraduateSchools({
          searchKeyword: input.searchKeyword,
          limit: input.limit,
        });

        // 轉換為來源選項格式
        return schools.map(school => ({
          value: school.schoolName,
          label: `${school.schoolName} (${school.examType === 'master' ? '硕士班' : '轉學考'})`,
          examType: school.examType,
        }));
      }),

    // ==================== 類科管理 ====================
    // 獲取所有類科
    getAllCategories: protectedProcedure.query(async ({ ctx }) => {
      // 檢查是否為 admin
      if (ctx.user.role !== "admin") {
        throw new Error("僅限管理員使用");
      }

      return db.getAllPdfCategories();
    }),

    // 獲取啟用的類科
    getActiveCategories: protectedProcedure.query(async ({ ctx }) => {
      // 檢查是否為 admin
      if (ctx.user.role !== "admin") {
        throw new Error("僅限管理員使用");
      }

      return db.getActivePdfCategories();
    }),

    // 創建類科
    createCategory: protectedProcedure
      .input(
        z.object({
          name: z.string(),
          displayName: z.string(),
          description: z.string().optional(),
          color: z.string().optional(),
          displayOrder: z.number().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 檢查名稱是否已存在
        const existing = await db.getPdfCategoryByName(input.name);
        if (existing) {
          throw new Error("類科名稱已存在");
        }

        const result = await db.createPdfCategory({
          name: input.name,
          displayName: input.displayName,
          description: input.description,
          color: input.color || "#6b7280",
          displayOrder: input.displayOrder || 999,
          isActive: "true",
        });

        return { success: true, category: result };
      }),

    // 更新類科
    updateCategory: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          name: z.string().optional(),
          displayName: z.string().optional(),
          description: z.string().optional(),
          color: z.string().optional(),
          displayOrder: z.number().optional(),
          isActive: z.enum(["true", "false"]).optional(),
          isPublic: z.enum(["true", "false"]).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const { id, ...updateData } = input;

        // 檢查類科是否存在
        const existing = await db.getPdfCategoryById(id);
        if (!existing) {
          throw new Error("類科不存在");
        }

        // 如果要更新名稱，檢查新名稱是否已被其他類科使用
        if (updateData.name && updateData.name !== existing.name) {
          const duplicate = await db.getPdfCategoryByName(updateData.name);
          if (duplicate && duplicate.id !== id) {
            throw new Error("類科名稱已存在");
          }
        }

        await db.updatePdfCategory(id, updateData);
        return { success: true };
      }),

    // 刪除類科
    deleteCategory: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 檢查類科是否存在
        const existing = await db.getPdfCategoryById(input.id);
        if (!existing) {
          throw new Error("類科不存在");
        }

        // TODO: 檢查是否有 PDF 使用此類科，如果有則不允許刪除
        // 這裡可以添加額外的檢查邏輯

        await db.deletePdfCategory(input.id);
        return { success: true };
      }),

    // ==================== PDF 智能功能 ====================
    // 智能問答：基於 PDF 內容回答問題
    askQuestion: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
          question: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 內容
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 使用 LLM 生成答案
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個專業的教學助手。以下是一份 PDF 教材的內容：\n\n${pdf.extractedContent}\n\n請基於以上內容回答學生的問題。如果內容中沒有相關資訊，請誠實告知學生。`,
            },
            {
              role: "user",
              content: input.question,
            },
          ],
        });

        const answer = response.choices[0]?.message?.content || "無法生成答案";

        return { answer };
      }),

    // 自動生成練習題：基於 PDF 內容生成題目
    generateQuestions: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
          questionType: z.enum(["multiple_choice", "short_answer", "essay"]),
          count: z.number().min(1).max(20).default(5),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 內容
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        const questionTypeMap = {
          multiple_choice: "多選題（提供 4 個選項，標記正確答案）",
          short_answer: "簡答題（提供標準答案）",
          essay: "申論題（提供評分要點）",
        };

        // 使用 LLM 生成題目
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個專業的題目設計師。以下是一份 PDF 教材的內容：\n\n${pdf.extractedContent}\n\n請基於以上內容生成 ${input.count} 道 ${questionTypeMap[input.questionType]}。\n\n請以 JSON 格式輸出，結構如下：\n{
  "questions": [
    {
      "question": "題目內容",
      "options": ["A", "B", "C", "D"], // 僅多選題需要
      "correctAnswer": "正確答案",
      "explanation": "解析"
    }
  ]
}`,
            },
            {
              role: "user",
              content: `請生成 ${input.count} 道 ${questionTypeMap[input.questionType]}`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "questions",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        question: { type: "string" },
                        options: {
                          type: "array",
                          items: { type: "string" },
                        },
                        correctAnswer: { type: "string" },
                        explanation: { type: "string" },
                      },
                      required: ["question", "correctAnswer", "explanation"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["questions"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response.choices[0]?.message?.content;
        if (typeof content !== 'string') {
          throw new Error("無法生成結果");
        }
        const result = JSON.parse(content);

        return result;
      }),

    // 內容摘要：生成 PDF 內容摘要
    generateSummary: protectedProcedure
      .input(z.object({ pdfId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 內容
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 使用 LLM 生成摘要
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個專業的文字摘要師。請將以下 PDF 教材的內容整理成一份簡潔的摘要，包含：\n1. 主要主題\n2. 核心內容\n3. 重點概念\n\n教材內容：\n${pdf.extractedContent}`,
            },
            {
              role: "user",
              content: "請生成摘要",
            },
          ],
        });

        const summary = response.choices[0]?.message?.content || "無法生成摘要";

        return { summary };
      }),

    // 知識點提取：提取 PDF 中的關鍵知識點
    extractKeyPoints: protectedProcedure
      .input(z.object({ pdfId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 內容
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 使用 LLM 提取知識點
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個專業的知識點提取師。請從以下 PDF 教材中提取關鍵知識點，每個知識點應該：\n1. 簡潔明瞭\n2. 包含核心概念\n3. 易於理解和記憶\n\n請以 JSON 格式輸出，結構如下：\n{\n  "keyPoints": [\n    {\n      "title": "知識點標題",\n      "content": "知識點內容",\n      "importance": "high|medium|low"\n    }\n  ]\n}\n\n教材內容：\n${pdf.extractedContent}`,
            },
            {
              role: "user",
              content: "請提取知識點",
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "key_points",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  keyPoints: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        title: { type: "string" },
                        content: { type: "string" },
                        importance: {
                          type: "string",
                          enum: ["high", "medium", "low"],
                        },
                      },
                      required: ["title", "content", "importance"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["keyPoints"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response.choices[0]?.message?.content;
        if (typeof content !== 'string') {
          throw new Error("無法生成結果");
        }
        const result = JSON.parse(content);

        return result;
      }),

    // 自動拆解 PDF 考題
    analyzePdfType: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 資訊
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 下載 PDF 檔案
        const response = await fetch(pdf.fileUrl);
        const pdfBuffer = Buffer.from(await response.arrayBuffer());

        // 讀取 PDF 文字內容
        const { parsePdf } = await import("./pdfParser");
        const parseResult = await parsePdf(pdfBuffer);

        // 使用 LLM 分析題目類型
        const llmResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個考題分析助手。請分析以下 PDF 的第一頁內容，判斷題目類型。

**分類標準**：
1. **pure_text**：純文字題目，無表格、圖片、公式（例如：國文、公民、法學）
2. **with_tables**：包含統計表格、會計表格、數據表格（例如：統計學、經濟學、會計學）
3. **with_professional_images**：包含專業圖片（化學結構式、物理圖表、醫學影像、工程圖）

**判斷依據**：
- 如果文字中出現「如下表」、「調查結果如下」，則為 with_tables
- 如果文字中出現「如圖」、「下圖」、「畫圖」，且是化學、物理、醫學科目，則為 with_professional_images
- 其他情況為 pure_text`,
            },
            {
              role: "user",
              content: `PDF 第一頁內容（前 2000 字）：\n${parseResult.extractedContent.substring(0, 2000)}`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "pdf_type_analysis",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  type: {
                    type: "string",
                    enum: ["pure_text", "with_tables", "with_professional_images"],
                    description: "題目類型",
                  },
                  confidence: {
                    type: "string",
                    enum: ["high", "medium", "low"],
                    description: "判斷信心度",
                  },
                  reason: { type: "string", description: "判斷理由" },
                },
                required: ["type", "confidence", "reason"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = llmResponse.choices[0]?.message?.content;
        if (typeof content !== "string") {
          throw new Error("無法分析 PDF 類型");
        }
        const analysisResult = JSON.parse(content);

        return {
          pdfId: input.pdfId,
          ...analysisResult,
        };
      }),

    extractQuestions: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
          pageRange: z.object({
            start: z.number().optional(),
            end: z.number().optional(),
          }).optional(),
          jsonContent: z.string().optional(), // OCR JSON 內容（可選，用於 JSON 優先解析）
          forceExtract: z.boolean().optional(), // 強制拆解（忽略申論題警告）
        })
      )
      .mutation(async ({ ctx, input }) => {
        console.log(`[extractQuestions] 收到請求:`, {
          pdfId: input.pdfId,
          hasJsonContent: !!input.jsonContent,
          jsonContentLength: input.jsonContent ? input.jsonContent.length : 0,
        });
        
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 資訊
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 確認 PDF 檔案存在（如果沒有 JSON，則必須有 PDF）
        if (!pdf.fileUrl && !input.jsonContent) {
          throw new Error("PDF 檔案 URL 不存在，且沒有提供 JSON 內容");
        }

        // 檢查 pdfType，如果是 answer 則不允許拆解
        if (pdf.pdfType === 'answer') {
          throw new Error("答案 PDF 不能直接拆解成題目，請使用「配對上傳」功能或先上傳試卷 PDF。");
        }

        // 檢查是否有 JSON 內容（JSON 優先解析）
        if (input.jsonContent) {
          console.log(`[extractQuestions] 檢測到 JSON 內容，使用 JSON 優先解析模式`);
          
          console.log(`[extractQuestions] 檢查 jsonContent:`, input.jsonContent ? `長度 ${input.jsonContent.length}` : '無');
          
          try {
            // 驗證 JSON 格式
            const isValid = isValidQuestionJson(input.jsonContent);
            console.log(`[extractQuestions] isValidQuestionJson 結果:`, isValid);
            
            if (!isValid) {
              console.warn(`[extractQuestions] JSON 格式無效，回退到 LLM 解析模式`);
            } else {
              // 使用 JSON 解析
              const parsedQuestions = parseQuestionsFromJson(input.jsonContent);
              console.log(`[extractQuestions] JSON 解析成功，共 ${parsedQuestions.length} 題`);
              
              // 顯示每一題的詳細資訊
              parsedQuestions.forEach((q, i) => {
                console.log(`[extractQuestions] 題目 ${i + 1}:`);
                console.log(`  - 題號: ${q.questionNumber}`);
                console.log(`  - 內容長度: ${q.content ? q.content.length : 0}`);
                console.log(`  - 題目類型: ${q.type || '未設定'}`);
                console.log(`  - 選項 A: ${q.optionA ? '有' : '無'}`);
                console.log(`  - 選項 B: ${q.optionB ? '有' : '無'}`);
                console.log(`  - questionAnalysis: ${q.questionAnalysis ? q.questionAnalysis.length + ' 字元' : '無'}`);
                console.log(`  - keyPoints: ${q.keyPoints ? q.keyPoints.length + ' 字元' : '無'}`);
                console.log(`  - explanation: ${q.explanation ? q.explanation.length + ' 字元' : '無'}`);
              });
              
              // 轉換為預覽格式（不直接儲存，與 LLM 解析模式保持一致）
              console.log(`[extractQuestions] 準備預覽數據：${parsedQuestions.length} 道題目`);
              
              const previewQuestions = parsedQuestions.map((q, index) => ({
                number: q.questionNumber || `${index + 1}`,
                question: q.content || "",
                type: (q.type || "essay") as "multiple_choice" | "short_answer" | "essay", // 使用解析器返回的類型
                score: "",
                correctAnswer: "",
                optionA: q.optionA || "", // 選項 A
                optionB: q.optionB || "", // 選項 B
                optionC: q.optionC || "", // 選項 C
                optionD: q.optionD || "", // 選項 D
                optionE: q.optionE || "", // 選項 E
                hasImage: false,
                requiresDrawing: false,
                validationStatus: (q.content && q.questionAnalysis && q.keyPoints) 
                  ? "valid" as const
                  : (!q.content || q.content.length < 10)
                    ? "incomplete" as const
                    : "needs_review" as const,
                validationIssues: !q.content || q.content.length < 10 
                  ? ["題目內容不完整"]
                  : [],
                validationWarnings: (!q.questionAnalysis || !q.keyPoints)
                  ? ["缺少試題評析或考點命中"]
                  : [],
                isValid: !!(q.content && q.questionAnalysis && q.keyPoints),
                pdfId: input.pdfId,
                category: pdf.category || "未分類",
                questionAnalysis: q.questionAnalysis || "",
                keyPoints: q.keyPoints || "",
                explanation: q.explanation || "",
              }));
              
              // 計算驗證統計
              const validationSummary = {
                total: previewQuestions.length,
                valid: previewQuestions.filter(q => q.validationStatus === "valid").length,
                incomplete: previewQuestions.filter(q => q.validationStatus === "incomplete").length,
                needsReview: previewQuestions.filter(q => q.validationStatus === "needs_review").length,
                validPercentage: previewQuestions.length > 0 
                  ? Math.round((previewQuestions.filter(q => q.validationStatus === "valid").length / previewQuestions.length) * 100)
                  : 0,
              };
              
              console.log(`[extractQuestions] 預覽數據準備完成，等待用戶確認`);
              
              // 從 JSON 中提取標題
              const extractedTitle = extractTitleFromJson(input.jsonContent);
              const finalTitle = extractedTitle || pdf.title;
              console.log(`[extractQuestions] 提取標題: ${extractedTitle ? extractedTitle : '未找到，使用原有標題'}`);
              
              return {
                success: true,
                message: `識別到 ${parsedQuestions.length} 道考題，請確認後儲存`,
                questionsExtracted: parsedQuestions.length,
                previewQuestions: previewQuestions,
                validationSummary: validationSummary,
                pdfInfo: {
                  id: pdf.id,
                  title: finalTitle,
                  category: pdf.category,
                },
                parseMethod: 'json',
              };
            }
          } catch (error: any) {
            console.error(`[extractQuestions] JSON 解析失敗:`, error);
            console.error(`[extractQuestions] 錯誤訊息: ${error.message}`);
            console.error(`[extractQuestions] 錯誤堆疊:`, error.stack);
            console.log(`[extractQuestions] 回退到 LLM 解析模式`);
          }
        }
        
        console.log(`[extractQuestions] 開始拆解 PDF ${input.pdfId}，使用文字提取 + LLM 解析`);
        
        // 檢查是否有關聯的答案 PDF
        let answerPdf = null;
        let answerTextContent = "";
        if (pdf.pdfType === 'exam') {
          // 查詢是否有答案 PDF 關聯到這個試卷
          const answerPdfs = await db.getKnowledgeBasePdfs({ relatedExamPdfId: input.pdfId });
          if (answerPdfs.length > 0) {
            answerPdf = answerPdfs[0];
            answerTextContent = answerPdf.extractedContent || "";
            console.log(`[extractQuestions] 找到關聯的答案 PDF: ${answerPdf.title}`);
            console.log(`[extractQuestions] 答案 PDF 內容長度: ${answerTextContent.length} 字元`);
          }
        }
        
        // 獲取 PDF 文字內容
        // 如果 knowledge_base_pdfs 沒有 extractedContent，嘗試從關聯的 ai_question_sources 取得 extractedText
        let textContent = pdf.extractedContent || "";
        if (!textContent && !input.jsonContent) {
          // 嘗試從 sourceMetadata 取得 aiSourceId
          let aiSourceId: number | null = null;
          if (pdf.sourceMetadata) {
            try {
              const meta = JSON.parse(pdf.sourceMetadata);
              if (meta.aiSourceId) aiSourceId = meta.aiSourceId;
            } catch {}
          }
          if (aiSourceId) {
            // 從 ai_question_sources 取得 extractedText
            const dbConn = await getDb();
            if (dbConn) {
              const [aiSource] = await dbConn.select({ extractedText: aiQuestionSources.extractedText })
                .from(aiQuestionSources)
                .where(eq(aiQuestionSources.id, aiSourceId))
                .limit(1);
              if (aiSource?.extractedText) {
                textContent = aiSource.extractedText;
                console.log(`[extractQuestions] 從 ai_question_sources (id=${aiSourceId}) 取得文字，長度: ${textContent.length}`);
                // 同步將文字寫入 knowledge_base_pdfs 以備後用
                await dbConn.update(knowledgeBasePdfs)
                  .set({ extractedContent: textContent })
                  .where(eq(knowledgeBasePdfs.id, input.pdfId));
              }
            }
          }
          if (!textContent) {
            throw new Error("PDF 尚未解析，請先到「智能題庫管理」頁面解析此素材，再回來拆解題目");
          }
        }
        
        // === 申論題偵測邏輯 ===
        // 偵測 PDF 內容的題型比例，若主要為申論題則回傳警告
        if (!input.forceExtract) {
          // 優先偵測選擇題關鍵字（若有則直接跳過申論題警告）
          const hasMultipleChoiceKeywords = /單選題|複選題|選擇題|所列的四個選項|請選出.*正確|請選出.*適當|下列.*何者正確|下列.*何者錯誤|下列.*何者適當|下列.*何者不/.test(textContent);
          // 偵測簡答題關鍵字（簡答題應允許拆解，不視為申論題）
          const hasShortAnswerKeywords = /簡答題|簡答|名詞解釋|填充題|計算題|計算|分錄|試作|試編|試計算|試列示/.test(textContent);
          // 偵測選擇題選項格式（支援多種格式）
          const multipleChoiceMatches = (textContent.match(/[（(（][A-Da-dＡ-Ｄ][）)）]|^[A-Da-d]\.|^[A-Da-d]\s|[Ａ-Ｄ]\.\|\([A-D]\)/gm) || []).length;
          const essayMatches = (textContent.match(/[（(][一二三四五六七八九十][）)]|^[一二三四五六七八九十][、]/gm) || []).length;
          const hasEssayKeywords = /試申述|試說明|試分析|試論述|請說明|請分析|請論述|請申述/.test(textContent);
          // 若有選擇題關鍵字、簡答題關鍵字，或選項數量足夠，則不顯示警告
          const isEssayDominated = !hasMultipleChoiceKeywords && !hasShortAnswerKeywords && multipleChoiceMatches < 4 && (essayMatches >= 2 || hasEssayKeywords);
          console.log(`[extractQuestions] 題型偵測: 選擇題關鍵字=${hasMultipleChoiceKeywords}, 簡答題關鍵字=${hasShortAnswerKeywords}, 選擇題選項數=${multipleChoiceMatches}, 申論題標記數=${essayMatches}, 申論關鍵字=${hasEssayKeywords}, 判定為申論題=${isEssayDominated}`);
          if (isEssayDominated) {
            return {
              warning: 'essay_dominated',
              warningMessage: `此 PDF 的內容主要為申論題（偵測到 ${essayMatches} 個申論題標記，選擇題選項僅 ${multipleChoiceMatches} 個）。申論題無法加入選擇題練習系統，但仍可拆解儲存供 AI 問答使用。是否仍要繼續拆解？`,
              previewData: null,
              extractedTitle: null,
            };
          }
        }
        // === 申論題偵測結束 ===
        
        // 注意：當前不支援頁面範圍選擇
        if (input.pageRange) {
          console.warn(`[extractQuestions] 頁面範圍選擇功能當前不可用，將處理全文內容`);
        }

        // 使用 LLM 識別題目（純文字模式）
        // 分批處理：將文字內容分成多批，每批約 25000 字元，避免 LLM 輸出 JSON 超過 max_tokens 限制
        const BATCH_SIZE = 25000;
        // 不限制總長度，將所有內容分批處理（每批 25000 字元，大型 PDF 會自動分成多批）
        const effectiveText = textContent;
        console.log(`[extractQuestions] 文字內容共 ${textContent.length} 字元，將分批處理`);

        /**
         * 將文字內容按題號邊界分批，每批不超過 BATCH_SIZE 字元
         * 嘗試在題號（如 "10." "11." 或 "十、" "十一、"）前切割
         */
        const splitTextIntoBatches = (text: string, batchSize: number): string[] => {
          if (text.length <= batchSize) return [text];
          const batches: string[] = [];
          let start = 0;
          while (start < text.length) {
            if (start + batchSize >= text.length) {
              batches.push(text.substring(start));
              break;
            }
            // 在 batchSize 附近找題號邊界（往前找最近的題號）
            const searchEnd = start + batchSize;
            const searchStart = Math.max(start + batchSize - 2000, start + 1000);
            const segment = text.substring(searchStart, searchEnd);
            // 嘗試在題號前切割（如 "\n15." "\n16." 或 "\n十五、"）
            const questionBoundary = segment.search(/\n\d{1,3}\.|\n[一二三四五六七八九十百]{1,4}[、。]/g);
            if (questionBoundary > 0) {
              const cutPoint = searchStart + questionBoundary;
              batches.push(text.substring(start, cutPoint));
              start = cutPoint;
            } else {
              // 找不到題號邊界，直接按字元數切割
              batches.push(text.substring(start, searchEnd));
              start = searchEnd;
            }
          }
          return batches;
        };

        const textBatches = splitTextIntoBatches(effectiveText, BATCH_SIZE);
        console.log(`[extractQuestions] 文字內容分成 ${textBatches.length} 批次處理，每批最多 ${BATCH_SIZE} 字元`);

        // 共用的 LLM 呼叫函數（每批都用相同的 system prompt 和 JSON schema）
        const callLLMForBatch = async (batchText: string, batchIndex: number, totalBatches: number) => {
          console.log(`[extractQuestions] 處理第 ${batchIndex + 1}/${totalBatches} 批次，字元數: ${batchText.length}`);
          const batchResponse = await invokeLLM({
            messages: [
              {
                role: "system",
                content: `你是一個考題拆解助手。請分析以下 PDF 文字內容，識別所有考題並輸出結構化資料。

**核心原則：完整識別每一題，不可略過任何題目！**

**重要識別規則**：

1. **題號格式**：
   - 題號通常是阿拉伯數字 + 句點，例如："1."、"2."、"3."
   - 或者是中文數字，例如："一、"、"二、"、"三、"
   - 請按照 PDF 中的原始順序識別，從第一題開始到最後一題
   - **不要誤判其他數字（如頁碼、分數、選項編號）為題號**
   - **如果 PDF 中標註「本試題共 X 題」，必須識別出所有 X 題！**

2. **選項格式**：
   - 選項通常以 (A)、(B)、(C)、(D) 開頭
   - 或者是 A.、B.、C.、D. 格式
   - 或者是 ①②③④⑤ 圓圈數字格式（如：①進口設備關稅 ②延遲付款利息）
   - 或者是 (1)(2)(3)(4)(5) 括號數字格式
   - **必須完整提取每個選項的內容**，不可留空
   - 選項內容在 (A)、(B)、①、(1) 等標記之後
   - **如果選項是 ①②③④⑤ 或 (1)(2)(3)(4) 格式，請對應轉換為 optionA=①...、optionB=②...、optionC=③...、optionD=④...（最多四個選項）**

3. **題目內容**：
   - 題目內容在題號之後，選項之前
   - 如果題目包含「下列選項...」等文字，請完整保留

4. **完整識別**：
   - **必須識別每一題的所有內容**，包括題目、選項、答案等
   - **不可略過任何題目**，即使題目很長或格式複雜
   - **保持題目的原始順序**，從 1 到最後一題

4b. **答案與解析提取**（非常重要！）：
   - **答案格式 1（解題全書格式）**：答案標示在題目右側，用括號包住，例如：「下列何種情形應認列應付帳款？ （A）」→ 提取 correctAnswer = "A"
   - **答案格式 2（答案卷格式）**：答案在答案區，例如「1.B  2.A  3.D」→ 對應填入 correctAnswer
   - **解析格式**：解析在選項之後，以 ➡ 或 → 或 ⇒ 箭頭符號開頭，例如：「➡ 因為是應付帳款，所以應選起運點交貨之進貨，移轉控制後才須入帳。」→ 提取箭頭後的完整文字到 explanation
   - 解析可能包含多行文字、計算過程等，請完整提取
   - **correctAnswer 和 explanation 都非常重要，只要 PDF 中有就必須提取！**

5. **LaTeX 數學公式支援**：
   - **必須完整保留 LaTeX 格式**，不可轉換成純文字
   - 行內公式格式：\`\$...\$\`（例如：\`\$x^2 + y^2 = r^2\$\`）
   - 獨立公式格式：\`\$\$...\$\$\` 或 \`\\[...\\]\`（例如：\`\$\$\\int_0^\\infty e^{-x^2} dx\$\$\`）
   - **如果題目中包含數學公式，必須使用 LaTeX 格式包裹**

6. **簡答題/計算題/分錄題格式識別**（非常重要！）：
   - **題型判斷**：若題目包含「試作分錄」、「試作」、「計算」、「分錄」、「試計算」、「試列示」、「試編」等字樣，則 type = "short_answer"
   - **大題與小題**：若一大題包含多個小題（如 (1)(2)(3) 或 ①②③），將整大題存為一題，題目內容包含所有小題的題目，選項欄位留空
   - **簡答題答案**：「【解答】」或「答：」後的內容完整提取到 **explanation** 欄位，包含分錄、計算過程、文字說明等
   - **correctAnswer 欄位**：選擇題填 A/B/C/D；簡答題則填「見 explanation」或简短答案摘要（如：「分錄：存貨 XXX」）
   - **數學公式**：計算過程中的公式用 LaTeX 格式保留（如 \$150{,}000 \times \$50{,}000\$）

7. **高點考古題格式識別**（如果有）：
   - **試題評析**：提取到 **questionAnalysis** 欄位
   - **考點命中**：提取到 **keyPoints** 欄位
   - **答案/解析**：標題為「答：」，提取到 **explanation** 欄位`,
              },
              {
                role: "user",
                content: totalBatches > 1
                  ? `這是第 ${batchIndex + 1}/${totalBatches} 批次的 PDF 文字內容，請識別其中的所有考題：\n\n${batchText}`
                  : (answerTextContent
                    ? `請識別以下 PDF 文字內容中的所有考題，並從答案 PDF 中配對正確答案：\n\n**試卷內容**：\n${batchText}\n\n**答案 PDF 內容**：\n${answerTextContent}\n\n**注意**：請根據答案 PDF 中的內容，自動填入每一題的 correctAnswer 欄位。如果答案 PDF 中有明確的答案（例如：1.B  2.A  3.D），請直接使用。如果答案 PDF 中沒有明確的答案，則留空 correctAnswer 欄位。`
                    : `請識別以下 PDF 文字內容中的所有考題：\n\n${batchText}`),
              },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "question_extraction",
                strict: true,
                schema: {
                  type: "object",
                  properties: {
                    questions: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          number: { type: "string", description: "題號（例如：1, 2, 3）" },
                          question: { type: "string", description: "題目內容" },
                          type: {
                            type: "string",
                            enum: ["multiple_choice", "short_answer", "essay"],
                            description: "題型：選擇題/簡答題/申論題",
                          },
                          score: { type: "string", description: "分數（例如：10分, 15%）" },
                          optionA: { type: "string", description: "選項A（僅選擇題）" },
                          optionB: { type: "string", description: "選項B（僅選擇題）" },
                          optionC: { type: "string", description: "選項C（僅選擇題）" },
                          optionD: { type: "string", description: "選項D（僅選擇題）" },
                          correctAnswer: { type: "string", description: "正確答案（A/B/C/D），從題目右側括號如(A)或答案卷中提取，若無則留空字串" },
                          explanation: { type: "string", description: "解析說明，從 ➡ 或 → 箭頭後的文字提取，若無則留空字串" },
                          hasImage: { type: "boolean", description: "是否包含圖片" },
                          requiresDrawing: { type: "boolean", description: "是否需要作圖" },
                        },
                        required: ["number", "question", "type", "score", "correctAnswer", "explanation", "hasImage", "requiresDrawing"],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ["questions"],
                  additionalProperties: false,
                },
              },
            },
          });
          const batchContent = batchResponse.choices[0]?.message?.content;
          if (typeof batchContent !== "string") throw new Error(`批次 ${batchIndex + 1} 無法識別考題`);
          const batchData = JSON.parse(batchContent);
          console.log(`[extractQuestions] 批次 ${batchIndex + 1} 識別到 ${batchData.questions.length} 道題目`);
          return batchData.questions as any[];
        };

        // 逐批呼叫 LLM，合併所有批次的題目
        let allQuestions: any[] = [];
        for (let i = 0; i < textBatches.length; i++) {
          const batchQuestions = await callLLMForBatch(textBatches[i], i, textBatches.length);
          allQuestions = allQuestions.concat(batchQuestions);
        }

        // 去重：按題號去重，保留第一次出現的題目
        const seenNumbers = new Set<string>();
        const uniqueQuestions = allQuestions.filter(q => {
          const key = String(q.number).trim();
          if (seenNumbers.has(key)) {
            console.log(`[extractQuestions] 去重：跳過重複題號 ${key}`);
            return false;
          }
          seenNumbers.add(key);
          return true;
        });
        console.log(`[extractQuestions] 合併後共 ${allQuestions.length} 道題目，去重後 ${uniqueQuestions.length} 道`);

        // 建立 extractedData 物件供後續使用
        const extractedData = { questions: uniqueQuestions };

        // 使用純文字提取補充「試題評析」、「考點命中」和「參考答案」欄位
        console.log(`[extractQuestions] 準備調用 batchExtractHighPointFields，題號列表: ${extractedData.questions.map((q: any) => q.number).join(', ')}`);
        console.log(`[extractQuestions] textContent 長度: ${textContent.length} 字元`);
        
        const { batchExtractHighPointFields } = await import("./textExtractor");
        const extractedFields = batchExtractHighPointFields(textContent, extractedData.questions);
        
        console.log(`[extractQuestions] batchExtractHighPointFields 返回結果數量: ${extractedFields.length}`);
        extractedFields.forEach((f, i) => {
          console.log(`[extractQuestions] 題號 ${extractedData.questions[i].number}: questionAnalysis=${f.questionAnalysis.length}, keyPoints=${f.keyPoints.length}, explanation=${f.explanation.length}`);
        });
        
        // 將提取的欄位合併到 LLM 輸出中
        extractedData.questions.forEach((q: any, index: number) => {
          const fields = extractedFields[index];
          if (fields.questionAnalysis) q.questionAnalysis = fields.questionAnalysis;
          if (fields.keyPoints) q.keyPoints = fields.keyPoints;
          // 只在純文字提取有結果時才覆蓋 LLM 提取的 explanation（避免用空字串覆蓋 LLM 已提取的解析）
          if (fields.explanation && fields.explanation.trim()) q.explanation = fields.explanation;
        });
        
        console.log(`[extractQuestions] 純文字提取完成，補充了 ${extractedFields.filter(f => f.questionAnalysis || f.keyPoints || f.explanation).length} 道題目的額外欄位`);

        // 驗證題目完整性
        const { validateQuestions, getValidationSummary } = await import("./questionValidator");
        const validationResults = validateQuestions(extractedData.questions);
        const validationSummary = getValidationSummary(validationResults);

        // 準備預覽數據（添加 PDF 來源資訊）
        const previewQuestions = extractedData.questions.map((q: any, index: number) => ({
          number: q.number,
          question: q.question,
          type: q.type,
          score: q.score,
          optionA: q.optionA || "",
          optionB: q.optionB || "",
          optionC: q.optionC || "",
          optionD: q.optionD || "",
          correctAnswer: q.correctAnswer || "",
          hasImage: q.hasImage,
          requiresDrawing: q.requiresDrawing,
          validationStatus: validationResults[index].validationStatus,
          validationIssues: validationResults[index].issues,
          validationWarnings: validationResults[index].warnings,
          isValid: validationResults[index].isValid,
          pdfId: input.pdfId,
          pdfTitle: pdf.title,
          category: pdf.category || "未分類",
          questionAnalysis: q.questionAnalysis || "",
          keyPoints: q.keyPoints || "",
          explanation: q.explanation || "",
        }));
        
        console.log(`[extractQuestions] 準備預覽數據：${previewQuestions.length} 道題目`);

        // 計算細分統計：有答案、有解析的題目數
        const withAnswer = previewQuestions.filter((q: any) => q.correctAnswer && q.correctAnswer.trim()).length;
        const withExplanation = previewQuestions.filter((q: any) => q.explanation && q.explanation.trim()).length;
        const withAnalysis = previewQuestions.filter((q: any) => q.questionAnalysis && q.questionAnalysis.trim()).length;

        return {
          success: true,
          message: `識別到 ${extractedData.questions.length} 道考題，請確認後儲存`,
          questionsExtracted: extractedData.questions.length,
          previewQuestions: previewQuestions,
          validationSummary: {
            total: previewQuestions.length,
            valid: validationSummary.valid,
            incomplete: validationSummary.incomplete,
            needsReview: validationSummary.needsReview,
            validPercentage: validationSummary.validPercentage,
            withAnswer,
            withExplanation,
            withAnalysis,
          },
          pdfInfo: {
            id: pdf.id,
            title: pdf.title,
            category: pdf.category,
          },
        };
      }),

    // 批次儲存拆解的考題
    saveExtractedQuestions: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
          questions: z.array(
            z.object({
              number: z.string(),
              question: z.string(),
              type: z.enum(["multiple_choice", "short_answer", "essay"]),
              score: z.string(),
              optionA: z.string().optional(),
              optionB: z.string().optional(),
              optionC: z.string().optional(),
              optionD: z.string().optional(),
              correctAnswer: z.string().optional(),
              hasImage: z.boolean(),
              imageDescription: z.string().optional(),
              isGroupQuestion: z.boolean().optional(),
              groupStem: z.string().optional(),
              requiresDrawing: z.boolean(),
              validationStatus: z.enum(["valid", "incomplete", "needs_review"]),
              validationIssues: z.array(z.string()),
              validationWarnings: z.array(z.string()),
              category: z.string(),
              questionAnalysis: z.string().optional(),
              keyPoints: z.string().optional(),
              explanation: z.string().optional(),
              examYear: z.string().optional(),
              examSchool: z.string().optional(),
              examDepartment: z.string().optional(),
            })
          ),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 資訊
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 先刪除該 pdfId 下所有舊題目，避免重新拆解時題目加倍
        const dbConn = await db.getDb();
        if (dbConn) {
          if (pdf.category === 'exam') {
            const deleted = await dbConn.delete(examQuestions).where(eq(examQuestions.pdfId, input.pdfId));
            console.log(`[saveExtractedQuestions] 已刪除 examQuestions 中 pdfId=${input.pdfId} 的舊題目`);
          } else {
            const deleted = await dbConn.delete(questionBank).where(eq(questionBank.pdfId, input.pdfId));
            console.log(`[saveExtractedQuestions] 已刪除 questionBank 中 pdfId=${input.pdfId} 的舊題目`);
          }
        }

        // 批次儲存考題到資料庫
        const insertedQuestions = [];
        
        // 根據 PDF 的 category 決定保存到哪個表
        const isExamPdf = pdf.category === 'exam';
        console.log(`[saveExtractedQuestions] PDF category: ${pdf.category}, 將保存到 ${isExamPdf ? 'examQuestions' : 'questionBank'} 表`);
        
        // 統計過濾掉的題目數量
        let filteredCount = 0;
        
        for (const q of input.questions) {
          // 過濾簡答題，只保留選擇題
          if (q.type === "essay" || q.type === "short_answer") {
            console.log(`[過濾簡答題] 跳過簡答題: ${q.question.substring(0, 50)}...`);
            filteredCount++;
            continue;
          }
          
          // 將四個獨立的選項欄位合併成一個 options 物件
          const options: Record<string, string> = {};
          if (q.optionA) options.A = q.optionA;
          if (q.optionB) options.B = q.optionB;
          if (q.optionC) options.C = q.optionC;
          if (q.optionD) options.D = q.optionD;
          
          // 選擇題驗證邏輯：只對選擇題檢查選項，申論題不檢查
          const optionCount = Object.keys(options).length;
          if (q.type === "multiple_choice" && optionCount < 2) {
            console.log(`[選擇題驗證] 選擇題缺少選項，已過濾: ${q.question.substring(0, 50)}... (選項數量: ${optionCount})`);
            filteredCount++;
            continue; // 跳過沒有選項的選擇題
          }

          if (isExamPdf) {
            // 保存到 examQuestions 表（舊題目已在前面刪除，直接插入）
            // 從 PDF 標題中提取年度（例如：「114高點考古題」 → 114）
            const yearMatch = pdf.title.match(/(\d{3})/);
            const year = yearMatch ? parseInt(yearMatch[1]) : new Date().getFullYear() - 1911; // 預設為當前民國年
            
            // 預設 subjectId 為 1（如果沒有專門的科目管理）
            const subjectId = 1;
            
            const examQuestionData = {
              subjectId: subjectId,
              year: year,
              pdfId: input.pdfId,
              questionNumberInPdf: q.number, // 保存題號到 questionNumberInPdf 欄位
              questionText: q.question,
              questionType: q.type === "multiple_choice" ? "multiple_choice" as const : "essay" as const,
              optionA: options.A || null,
              optionB: options.B || null,
              optionC: options.C || null,
              optionD: options.D || null,
              correctAnswer: q.correctAnswer || null,
              explanation: q.explanation || null,
              questionAnalysis: q.questionAnalysis || null,
              examPointReference: q.keyPoints || null,
              difficulty: "medium" as const,
              status: "pending" as const,
            };
            const insertId = await db.createExamQuestion(examQuestionData);
            insertedQuestions.push(insertId);
          } else {
            // 保存到 questionBank 表
            const questionData = {
              pdfId: input.pdfId,
              questionNumberInPdf: q.number,
              question: q.question,
              type: q.type as "multiple_choice" | "short_answer" | "essay",
              options: Object.keys(options).length > 0 ? options : null,
              correctAnswer: q.correctAnswer || "",
              explanation: q.explanation || "",
              questionAnalysis: q.questionAnalysis || "",
              keyPoints: q.keyPoints || "",
              category: q.category || pdf.category || "未分類",
              examYear: q.examYear || "",
              examSchool: q.examSchool || "",
              examDepartment: q.examDepartment || "",
              difficulty: "medium" as const,
              status: "pending" as const,
              validationStatus: q.validationStatus,
              validationIssues: q.validationIssues,
              validationWarnings: q.validationWarnings,
              hasImages: q.hasImage ? 1 : 0,
              needsImageUpload: q.hasImage ? 1 : 0,
              imageDescription: q.imageDescription || "",
              isGroupQuestion: q.isGroupQuestion ? 1 : 0,
              groupStem: q.groupStem || "",
              createdBy: ctx.user.id,
            };
            const insertId = await db.saveQuestionToBank(questionData);
            insertedQuestions.push(insertId);
          }
        }

        // 更新 PDF 的拆解狀態
        const savedCount = insertedQuestions.length;
        await db.updateKnowledgeBasePdf(input.pdfId, {
          extractedQuestionCount: savedCount,
          lastExtractedAt: new Date(),
        });

        return {
          success: true,
          message: filteredCount > 0 
            ? `成功儲存 ${savedCount} 道選擇題，已過濾 ${filteredCount} 題非選擇題（缺少選項）`
            : `成功儲存 ${savedCount} 道考題！`,
          questionsSaved: savedCount,
          filteredCount: filteredCount,
          questionIds: insertedQuestions,
        };
      }),

    // 批次拆解並直接儲存（不需預覽）
    batchExtractAndSaveQuestions: protectedProcedure
      .input(
        z.object({
          pdfIds: z.array(z.number()),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 產生唯一 jobId，立即回傳，背景執行
        const jobId = `batch_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        batchExtractProgressMap.set(jobId, {
          current: 0,
          total: input.pdfIds.length,
          done: false,
          results: [],
          totalQuestionsSaved: 0,
          message: `開始批次拆解 ${input.pdfIds.length} 個 PDF...`,
        });

        // 背景執行（不 await）
        (async () => {
        const results: {
          pdfId: number;
          pdfTitle: string;
          success: boolean;
          questionsCount?: number;
          error?: string;
        }[] = [];

        let totalQuestionsExtracted = 0;
        let totalQuestionsSaved = 0;
        let successCount = 0;
        let failureCount = 0;

        // 依序處理每個 PDF
        for (const pdfId of input.pdfIds) {
          try {
            // 獲取 PDF 資訊
            const pdf = await db.getKnowledgeBasePdfById(pdfId);
            if (!pdf) {
              results.push({
                pdfId,
                pdfTitle: `PDF ${pdfId}`,
                success: false,
                error: "PDF 不存在",
              });
              failureCount++;
              continue;
            }

            // 獲取 PDF 文字內容
            if (!pdf.extractedContent) {
              results.push({
                pdfId,
                pdfTitle: pdf.title,
                success: false,
                error: "PDF 尚未解析",
              });
              failureCount++;
              continue;
            }

            const textContent = pdf.extractedContent;

            // 截斷過長的文字內容，避免超出 LLM token 限制
            const BATCH_SAVE_MAX_TEXT = 80000;
            const batchSaveTruncatedText = textContent.length > BATCH_SAVE_MAX_TEXT
              ? textContent.substring(0, BATCH_SAVE_MAX_TEXT) + "\n\n[注意：文字內容過長，已截斷至前 80000 字元，請識別此範圍內的所有考題]"
              : textContent;

            // 使用 LLM 識別題目（純文字模式）
            console.log(`[batchExtractAndSaveQuestions] 正在處理 PDF ${pdfId} (「${pdf.title}」)，內容長度: ${textContent.length} 字元，截斷後: ${batchSaveTruncatedText.length} 字元`);
            
            const llmResponse = await invokeLLM({
              messages: [
                {
                  role: "system",
                  content: `你是一個考題拆解助手。請分析以下 PDF 文字內容，識別所有考題並輸出結構化資料。

**核心原則：完整識別每一題，不可略過任何題目！**

**重要過濾規則**：
- **忽略廣告頁面**：如果某頁包含課程招生廣告、補習班介紹、師資介紹、報名資訊等，請完全跳過
- **忽略非考題內容**：目錄頁、版權頁、出版資訊、課程說明等非考試題目的內容請跳過
- **只提取真正的考試題目**：有題號、有題目內容的才算考題

**重要識別規則**：

1. **題號格式**：
   - 題號通常是阿拉伯數字 + 句點，例如："1."、"2."、"3."
   - 或者是中文數字，例如："一、"、"二、"、"三、"
   - 請按照 PDF 中的原始順序識別，從第一題開始到最後一題

2. **選項格式**：
   - 選項通常以 (A)、(B)、(C)、(D) 開頭
   - 或者是 A.、B.、C.、D. 格式
   - 或者是 ①②③④⑤ 圓圈數字格式
   - 或者是 (1)(2)(3)(4)(5) 括號數字格式
   - **必須完整提取每個選項的內容**
   - **如果選項是 ①②③④⑤ 或 (1)(2)(3)(4) 格式，請對應轉換為 optionA、optionB、optionC、optionD**

3. **LaTeX 支援**：
   - **如果題目包含數學公式，必須使用 LaTeX 格式**
   - 行內公式使用 $...$ 包裹，例如：$x^2 + y^2 = r^2$
   - 獨立公式使用 $$...$$ 包裹，例如：$$\\int_0^1 x^2 dx$$
   - **保留原始的 LaTeX 語法，不要轉換成純文字**

**範例**：
如果 PDF 內容是：
"""
1. 求 $\\lim_{x \\to 0} \\frac{\\sin x}{x}$ 的值：
(A) 0
(B) 1
(C) $\\infty$
(D) 不存在
"""

應該輸出：
{
  "number": "1",
  "question": "求 $\\lim_{x \\to 0} \\frac{\\sin x}{x}$ 的值：",
  "type": "multiple_choice",
  "optionA": "0",
  "optionB": "1",
  "optionC": "$\\infty$",
  "optionD": "不存在"
}`,
                },
                {
                  role: "user",
                  content: `請識別以下 PDF 文字內容中的所有考題（忽略廣告頁、目錄頁等非考試內容）：\n\n${batchSaveTruncatedText}`,
                },
              ],
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: "question_extraction",
                  strict: true,
                  schema: {
                    type: "object",
                    properties: {
                      questions: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            number: { type: "string", description: "題號（例如：1, 2, 3）" },
                            question: { type: "string", description: "題目內容（支援 LaTeX 格式）" },
                            type: {
                              type: "string",
                              enum: ["multiple_choice", "short_answer", "essay"],
                              description: "題型：選擇題/簡答題/申論題",
                            },
                            score: { type: "string", description: "分數（例如：10分, 15%）" },
                            optionA: { type: "string", description: "選項A（僅選擇題，支援 LaTeX）" },
                            optionB: { type: "string", description: "選項B（僅選擇題，支援 LaTeX）" },
                            optionC: { type: "string", description: "選項C（僅選擇題，支援 LaTeX）" },
                            optionD: { type: "string", description: "選項D（僅選擇題，支援 LaTeX）" },
                            correctAnswer: { type: "string", description: "正確答案（A/B/C/D）" },
                            hasImage: { type: "boolean", description: "是否包含圖片" },
                            requiresDrawing: { type: "boolean", description: "是否需要作圖" },
                          },
                          required: ["number", "question", "type", "score", "hasImage", "requiresDrawing"],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ["questions"],
                    additionalProperties: false,
                  },
                },
              },
            });

            const content = llmResponse.choices[0]?.message?.content;
            if (typeof content !== "string") {
              console.error(`[batchExtractAndSaveQuestions] PDF ${pdfId} LLM 返回內容不是字串:`, llmResponse.choices[0]?.message);
              results.push({
                pdfId,
                pdfTitle: pdf.title,
                success: false,
                error: "無法識別考題：LLM 返回內容格式錯誤",
              });
              failureCount++;
              continue;
            }
            
            console.log(`[batchExtractAndSaveQuestions] PDF ${pdfId} LLM 返回內容長度: ${content.length} 字元`);
            
            let extractedData;
            try {
              extractedData = JSON.parse(content);
            } catch (parseError) {
              console.error(`[batchExtractAndSaveQuestions] PDF ${pdfId} JSON 解析失敗:`, parseError);
              console.error(`[batchExtractAndSaveQuestions] 內容前 500 字元:`, content.substring(0, 500));
              results.push({
                pdfId,
                pdfTitle: pdf.title,
                success: false,
                error: `JSON 解析失敗: ${parseError instanceof Error ? parseError.message : '未知錯誤'}`,
              });
              failureCount++;
              continue;
            }
            
            const questions = extractedData.questions;
            console.log(`[batchExtractAndSaveQuestions] PDF ${pdfId} 識別到 ${questions.length} 道題目`)

            totalQuestionsExtracted += questions.length;

            // 驗證題目完整性
            const { validateQuestions } = await import("./questionValidator");
            const validationResults = validateQuestions(questions);

            // 先刪除該 pdfId 下所有舊題目，避免重新拆解時題目累加
            const dbConn = await getDb();
            if (dbConn) {
              if (pdf.category === 'exam') {
                await dbConn.delete(examQuestions).where(eq(examQuestions.pdfId, pdfId));
                console.log(`[batchExtractAndSaveQuestions] 已刪除 examQuestions 中 pdfId=${pdfId} 的舊題目`);
              } else {
                await dbConn.delete(questionBank).where(eq(questionBank.pdfId, pdfId));
                console.log(`[batchExtractAndSaveQuestions] 已刪除 questionBank 中 pdfId=${pdfId} 的舊題目`);
              }
            }

            // 批次儲存考題到資料庫
            const insertedQuestions = [];
            let filteredNonMCCount = 0;
            for (let i = 0; i < questions.length; i++) {
              const q = questions[i];
              const validation = validationResults[i];

              // 過濾申論題和簡答題，只儲存選擇題
              if (q.type === 'essay' || q.type === 'short_answer') {
                console.log(`[批次拆解過濾] 跳過非選擇題: ${q.question.substring(0, 40)}...`);
                filteredNonMCCount++;
                continue;
              }

              // 將四個獨立的選項欄位合併成一個 options 物件
              const options: Record<string, string> = {};
              if (q.optionA) options.A = q.optionA;
              if (q.optionB) options.B = q.optionB;
              if (q.optionC) options.C = q.optionC;
              if (q.optionD) options.D = q.optionD;

              const questionData = {
                pdfId: pdfId,
                questionNumberInPdf: q.number,
                question: q.question,
                type: q.type as "multiple_choice" | "short_answer" | "essay",
                options: Object.keys(options).length > 0 ? options : null,
                correctAnswer: q.correctAnswer || "",
                explanation: "",
                category: pdf.category || "未分類",
                difficulty: "medium" as const,
                status: "pending" as const,
                validationStatus: validation.validationStatus,
                validationIssues: validation.issues,
                validationWarnings: validation.warnings,
                hasImages: q.hasImage ? 1 : 0,
                needsImageUpload: q.hasImage ? 1 : 0,
                imageDescription: "",
                isGroupQuestion: 0,
                groupStem: "",
                createdBy: ctx.user.id,
              };

              const insertId = await db.saveQuestionToBank(questionData);
              insertedQuestions.push(insertId);
            }

            totalQuestionsSaved += insertedQuestions.length;

            // 更新 PDF 的拆解狀態
            await db.updateKnowledgeBasePdf(pdfId, {
              extractedQuestionCount: questions.length,
              lastExtractedAt: new Date(),
            });

            results.push({
              pdfId,
              pdfTitle: pdf.title,
              success: true,
              questionsCount: questions.length,
            });
            successCount++;

            // 更新進度
            batchExtractProgressMap.set(jobId, {
              current: results.length,
              total: input.pdfIds.length,
              done: false,
              results: [...results],
              totalQuestionsSaved,
              message: `正在處理 ${results.length}/${input.pdfIds.length}... 已儲存 ${totalQuestionsSaved} 道題目`,
            });

            console.log(`[batchExtractAndSaveQuestions] PDF ${pdfId} (「${pdf.title}」) 成功儲存 ${questions.length} 道題目`);
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : '未知錯誤';
            console.error(`[batchExtractAndSaveQuestions] PDF ${pdfId} 處理失敗:`, error);

            try {
              const pdf = await db.getKnowledgeBasePdfById(pdfId);
              results.push({
                pdfId,
                pdfTitle: pdf?.title || `PDF ${pdfId}`,
                success: false,
                error: errorMessage,
              });
            } catch {
              results.push({
                pdfId,
                pdfTitle: `PDF ${pdfId}`,
                success: false,
                error: errorMessage,
              });
            }
            failureCount++;
          }
        }

        // 更新進度 Map
        batchExtractProgressMap.set(jobId, {
          current: input.pdfIds.length,
          total: input.pdfIds.length,
          done: true,
          results,
          totalQuestionsSaved,
          message: `批次拆解完成！成功 ${successCount} 個 PDF，失敗 ${failureCount} 個。總計儲存 ${totalQuestionsSaved} 道題目。`,
        });
        })().catch((err) => {
          console.error('[batchExtractAndSaveQuestions] 背景任務失敗:', err);
          batchExtractProgressMap.set(jobId, {
            current: 0,
            total: input.pdfIds.length,
            done: true,
            results: [],
            totalQuestionsSaved: 0,
            message: `批次拆解失敗: ${err.message}`,
          });
        });

        // 立即回傳 jobId
        return { jobId, message: `批次拆解已開始，請輯詢進度...` };
      }),

    // 同步拆解單個 PDF 並儲存（循序批次用，直接等待完成後回傳結果）
    extractAndSaveSinglePdf: protectedProcedure
      .input(z.object({ pdfId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') throw new Error('僅限管理員使用');
        const { pdfId } = input;

        const pdf = await db.getKnowledgeBasePdfById(pdfId);
        if (!pdf) throw new Error('PDF 不存在');

        // 取得文字內容（優先 extractedContent，否則從 ai_question_sources 取）
        let textContent = pdf.extractedContent || '';
        if (!textContent) {
          let aiSourceId: number | null = null;
          if (pdf.sourceMetadata) {
            try { const m = JSON.parse(pdf.sourceMetadata); if (m.aiSourceId) aiSourceId = m.aiSourceId; } catch {}
          }
          if (aiSourceId) {
            const dbConn = await getDb();
            if (dbConn) {
              const [aiSrc] = await dbConn.select({ extractedText: aiQuestionSources.extractedText })
                .from(aiQuestionSources).where(eq(aiQuestionSources.id, aiSourceId)).limit(1);
              if (aiSrc?.extractedText) {
                textContent = aiSrc.extractedText;
                await dbConn.update(knowledgeBasePdfs).set({ extractedContent: textContent }).where(eq(knowledgeBasePdfs.id, pdfId));
              }
            }
          }
          if (!textContent) throw new Error('PDF 尚未解析，請先到智能題庫管理頁面解析此素材');
        }

        const MAX_TEXT = 80000;
        const truncatedText = textContent.length > MAX_TEXT
          ? textContent.substring(0, MAX_TEXT) + '\n\n[注意：文字內容過長，已截斷至前 80000 字元]'
          : textContent;

        const llmResponse = await invokeLLM({
          messages: [
            { role: 'system', content: `你是一個考題拆解助手。請分析以下 PDF 文字內容，識別所有考題並輸出結構化資料。\n\n**核心原則：完整識別每一題，不可略過任何題目！**\n\n**重要過濾規則**：\n- **忽略廣告頁面**：如果某頁包含課程招生廣告、補習班介紹、師資介紹、報名資訊等，請完全跳過\n- **只提取真正的考試題目**：有題號、有題目內容的才算考題\n\n**選項格式**：選項通常以 (A)、(B)、(C)、(D) 開頭，或 ①②③④⑤ 圓圈數字，或 (1)(2)(3)(4) 括號數字格式，必須完整提取每個選項的內容；若為 ①②③④⑤ 或 (1)(2)(3)(4) 格式，請對應轉換為 optionA、optionB、optionC、optionD。\n**LaTeX 支援**：如果題目包含數學公式，必須使用 LaTeX 格式（行內 $...$，獨立 $$...$$）。` },
            { role: 'user', content: `請識別以下 PDF 文字內容中的所有考題：\n\n${truncatedText}` },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'question_extraction',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  questions: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        number: { type: 'string', description: '題號' },
                        question: { type: 'string', description: '題目內容（支援 LaTeX）' },
                        type: { type: 'string', enum: ['multiple_choice', 'short_answer', 'essay'], description: '題型' },
                        score: { type: 'string', description: '分數' },
                        optionA: { type: 'string', description: '選項A（支援 LaTeX）' },
                        optionB: { type: 'string', description: '選項B（支援 LaTeX）' },
                        optionC: { type: 'string', description: '選項C（支援 LaTeX）' },
                        optionD: { type: 'string', description: '選項D（支援 LaTeX）' },
                        correctAnswer: { type: 'string', description: '正確答案（A/B/C/D）' },
                        hasImage: { type: 'boolean', description: '是否包含圖片' },
                        requiresDrawing: { type: 'boolean', description: '是否需要作圖' },
                      },
                      required: ['number', 'question', 'type', 'score', 'hasImage', 'requiresDrawing'],
                      additionalProperties: false,
                    },
                  },
                },
                required: ['questions'],
                additionalProperties: false,
              },
            },
          },
        });

        const content = llmResponse.choices[0]?.message?.content;
        if (typeof content !== 'string') throw new Error('LLM 返回內容格式錯誤');

        let extractedData;
        try { extractedData = JSON.parse(content); } catch (e) { throw new Error(`JSON 解析失敗: ${e instanceof Error ? e.message : '未知錯誤'}`); }

        const questions = extractedData.questions || [];
        const { validateQuestions } = await import('./questionValidator');
        const validationResults = validateQuestions(questions);

        // 先刪除舊題目
        const dbConn = await getDb();
        if (dbConn) {
          if (pdf.category === 'exam') {
            await dbConn.delete(examQuestions).where(eq(examQuestions.pdfId, pdfId));
          } else {
            await dbConn.delete(questionBank).where(eq(questionBank.pdfId, pdfId));
          }
        }

        // 儲存題目（過濾申論題和簡答題）
        const insertedIds: number[] = [];
        let filteredNonMCCount = 0;
        for (let i = 0; i < questions.length; i++) {
          const q = questions[i];
          const validation = validationResults[i];

          // 過濾申論題和簡答題，只儲存選擇題
          if (q.type === 'essay' || q.type === 'short_answer') {
            console.log(`[extractAndSaveSinglePdf 過濾] 跳過非選擇題: ${q.question.substring(0, 40)}...`);
            filteredNonMCCount++;
            continue;
          }

          const options: Record<string, string> = {};
          if (q.optionA) options.A = q.optionA;
          if (q.optionB) options.B = q.optionB;
          if (q.optionC) options.C = q.optionC;
          if (q.optionD) options.D = q.optionD;
          const id = await db.saveQuestionToBank({
            pdfId,
            questionNumberInPdf: q.number,
            question: q.question,
            type: q.type as 'multiple_choice' | 'short_answer' | 'essay',
            options: Object.keys(options).length > 0 ? options : null,
            correctAnswer: q.correctAnswer || '',
            explanation: '',
            category: pdf.category || '未分類',
            difficulty: 'medium',
            status: 'pending',
            validationStatus: validation.validationStatus,
            validationIssues: validation.issues,
            validationWarnings: validation.warnings,
            hasImages: q.hasImage ? 1 : 0,
            needsImageUpload: q.hasImage ? 1 : 0,
            imageDescription: '',
            isGroupQuestion: 0,
            groupStem: '',
            createdBy: ctx.user.id,
          });
          insertedIds.push(id);
        }

        await db.updateKnowledgeBasePdf(pdfId, {
          extractedQuestionCount: questions.length,
          lastExtractedAt: new Date(),
        });

        const savedCount = insertedIds.length;
        return { success: true, pdfId, pdfTitle: pdf.title, questionsCount: savedCount, filteredCount: filteredNonMCCount };
      }),

    // 查詢批次拆解進度
    getBatchExtractProgress: protectedProcedure
      .input(z.object({ jobId: z.string() }))
      .query(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") throw new Error("僅限管理員使用");
        const progress = batchExtractProgressMap.get(input.jobId);
        if (!progress) {
          return { found: false, current: 0, total: 0, done: false, results: [], totalQuestionsSaved: 0, message: "找不到工作任務" };
        }
        return { found: true, ...progress };
      }),

    // 啟動單個 PDF 背景拆解任務（避免連線逾時）
    startSingleExtractJob: protectedProcedure
      .input(z.object({
        pdfId: z.number(),
        forceExtract: z.boolean().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") throw new Error("僅限管理員使用");

        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) throw new Error("PDF 不存在");
        if (pdf.pdfType === 'answer') throw new Error("答案 PDF 不能直接拆解");

        // 產生唯一 jobId，立即回傳
        const jobId = `single_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        singleExtractProgressMap.set(jobId, {
          pdfId: input.pdfId,
          pdfTitle: pdf.title,
          status: 'running',
          currentBatch: 0,
          totalBatches: 0,
          message: '準備中...',
        });

        // 背景執行（不 await）
        (async () => {
          try {
            // 取得文字內容
            let textContent = pdf.extractedContent || "";
            if (!textContent) {
              let aiSourceId: number | null = null;
              if (pdf.sourceMetadata) {
                try { const meta = JSON.parse(pdf.sourceMetadata); if (meta.aiSourceId) aiSourceId = meta.aiSourceId; } catch {}
              }
              if (aiSourceId) {
                const dbConn = await getDb();
                if (dbConn) {
                  const [aiSource] = await dbConn.select({ extractedText: aiQuestionSources.extractedText })
                    .from(aiQuestionSources).where(eq(aiQuestionSources.id, aiSourceId)).limit(1);
                  if (aiSource?.extractedText) textContent = aiSource.extractedText;
                }
              }
            }
            if (!textContent) throw new Error("PDF 尚未解析，請先解析此 PDF");

            // 申論題偵測（同原有邏輯）
            if (!input.forceExtract) {
              const hasMultipleChoiceKeywords = /單選題|複選題|選擇題|所列的四個選項|請選出.*正確|請選出.*適當|下列.*何者正確|下列.*何者錯誤|下列.*何者適當|下列.*何者不/.test(textContent);
              const multipleChoiceMatches = (textContent.match(/[（(\uff08][A-Da-dＡ-Ｄ][）)\uff09]|^[A-Da-d]\.|^[A-Da-d]\s|[Ａ-Ｄ]\.|(\([A-D]\))/gm) || []).length;
              const essayMatches = (textContent.match(/[（(][一二三四五六七八九十][）)]|^[一二三四五六七八九十][、]/gm) || []).length;
              const hasEssayKeywords = /試申述|試說明|試分析|試論述|請說明|請分析|請論述|請申述/.test(textContent);
              const isEssayDominated = !hasMultipleChoiceKeywords && multipleChoiceMatches < 4 && (essayMatches >= 2 || hasEssayKeywords);
              if (isEssayDominated) {
                singleExtractProgressMap.set(jobId, {
                  pdfId: input.pdfId, pdfTitle: pdf.title, status: 'done',
                  currentBatch: 0, totalBatches: 0,
                  message: '申論題警告',
                  result: { success: false, error: `essay_dominated:${essayMatches}:${multipleChoiceMatches}` },
                });
                return;
              }
            }

            // 分批處理
            const BATCH_SIZE = 25000;
            const splitTextIntoBatches = (text: string, batchSize: number): string[] => {
              if (text.length <= batchSize) return [text];
              const batches: string[] = [];
              let start = 0;
              while (start < text.length) {
                if (start + batchSize >= text.length) { batches.push(text.substring(start)); break; }
                const searchEnd = start + batchSize;
                const searchStart = Math.max(start + batchSize - 2000, start + 1000);
                const segment = text.substring(searchStart, searchEnd);
                const questionBoundary = segment.search(/\n\d{1,3}\.|\n[一二三四五六七八九十百]{1,4}[、。]/g);
                if (questionBoundary > 0) { const cutPoint = searchStart + questionBoundary; batches.push(text.substring(start, cutPoint)); start = cutPoint; }
                else { batches.push(text.substring(start, searchEnd)); start = searchEnd; }
              }
              return batches;
            };

            // 查找關聯答案 PDF
            let answerTextContent = "";
            if (pdf.pdfType === 'exam') {
              const answerPdfs = await db.getKnowledgeBasePdfs({ relatedExamPdfId: input.pdfId });
              if (answerPdfs.length > 0) answerTextContent = answerPdfs[0].extractedContent || "";
            }

            const textBatches = splitTextIntoBatches(textContent, BATCH_SIZE);
            const totalBatches = textBatches.length;
            singleExtractProgressMap.set(jobId, {
              pdfId: input.pdfId, pdfTitle: pdf.title, status: 'running',
              currentBatch: 0, totalBatches,
              message: `準備處理 ${totalBatches} 個批次...`,
            });

            // 逐批呼叫 LLM
            let allQuestions: any[] = [];
            for (let i = 0; i < textBatches.length; i++) {
              singleExtractProgressMap.set(jobId, {
                pdfId: input.pdfId, pdfTitle: pdf.title, status: 'running',
                currentBatch: i + 1, totalBatches,
                message: `第 ${i + 1}/${totalBatches} 批次處理中（已識別 ${allQuestions.length} 道題目）...`,
              });

              const batchResponse = await invokeLLM({
                messages: [
                  {
                    role: "system",
                    content: `你是一個考題拆解助手。請分析以下 PDF 文字內容，識別所有考題並輸出結構化資料。

**核心原則：完整識別每一題，不可略過任何題目！**

**選項格式**：選項通常以 (A)(B)(C)(D) 或 ①②③④ 或 (1)(2)(3)(4) 開頭，必須完整提取。
**LaTeX 支援**：如果題目包含數學公式，必須使用 LaTeX 格式（行內 $...$，獨立 $$...$$）。
**答案提取**：答案標示在題目右側括號如(A)，或答案卷中如「1.B  2.A」，請提取到 correctAnswer。
**解析提取**：解析在 ➡ 或 → 符號後，請完整提取到 explanation。`,
                  },
                  {
                    role: "user",
                    content: totalBatches > 1
                      ? `這是第 ${i + 1}/${totalBatches} 批次的 PDF 文字內容，請識別其中的所有考題：\n\n${textBatches[i]}`
                      : (answerTextContent
                        ? `請識別以下 PDF 文字內容中的所有考題，並從答案 PDF 中配對正確答案：\n\n**試卷內容**：\n${textBatches[i]}\n\n**答案 PDF 內容**：\n${answerTextContent}`
                        : `請識別以下 PDF 文字內容中的所有考題：\n\n${textBatches[i]}`),
                  },
                ],
                response_format: {
                  type: "json_schema",
                  json_schema: {
                    name: "question_extraction",
                    strict: true,
                    schema: {
                      type: "object",
                      properties: {
                        questions: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              number: { type: "string" },
                              question: { type: "string" },
                              type: { type: "string", enum: ["multiple_choice", "short_answer", "essay"] },
                              score: { type: "string" },
                              optionA: { type: "string" },
                              optionB: { type: "string" },
                              optionC: { type: "string" },
                              optionD: { type: "string" },
                              correctAnswer: { type: "string" },
                              explanation: { type: "string" },
                              hasImage: { type: "boolean" },
                              requiresDrawing: { type: "boolean" },
                            },
                            required: ["number", "question", "type", "score", "correctAnswer", "explanation", "hasImage", "requiresDrawing"],
                            additionalProperties: false,
                          },
                        },
                      },
                      required: ["questions"],
                      additionalProperties: false,
                    },
                  },
                },
              });

              const batchContent = batchResponse.choices[0]?.message?.content;
              if (typeof batchContent === "string") {
                const batchData = JSON.parse(batchContent);
                allQuestions = allQuestions.concat(batchData.questions || []);
                console.log(`[startSingleExtractJob] 批次 ${i + 1} 識別到 ${batchData.questions?.length || 0} 道題目`);
              }
            }

            // 去重
            const seenNumbers = new Set<string>();
            const uniqueQuestions = allQuestions.filter(q => {
              const key = String(q.number).trim();
              if (seenNumbers.has(key)) return false;
              seenNumbers.add(key); return true;
            });

            // 補充試題評析、考點命中、解析
            const { batchExtractHighPointFields } = await import("./textExtractor");
            const extractedFields = batchExtractHighPointFields(textContent, uniqueQuestions);
            uniqueQuestions.forEach((q: any, index: number) => {
              const fields = extractedFields[index];
              if (fields.questionAnalysis) q.questionAnalysis = fields.questionAnalysis;
              if (fields.keyPoints) q.keyPoints = fields.keyPoints;
              if (fields.explanation && fields.explanation.trim()) q.explanation = fields.explanation;
            });

            // 驗證
            const { validateQuestions, getValidationSummary } = await import("./questionValidator");
            const validationResults = validateQuestions(uniqueQuestions);
            const validationSummary = getValidationSummary(validationResults);

            // 準備預覽數據
            const previewQuestions = uniqueQuestions.map((q: any, index: number) => ({
              number: q.number, question: q.question, type: q.type, score: q.score,
              optionA: q.optionA || "", optionB: q.optionB || "", optionC: q.optionC || "", optionD: q.optionD || "",
              correctAnswer: q.correctAnswer || "", hasImage: q.hasImage, requiresDrawing: q.requiresDrawing,
              validationStatus: validationResults[index].validationStatus,
              validationIssues: validationResults[index].issues,
              validationWarnings: validationResults[index].warnings,
              isValid: validationResults[index].isValid,
              pdfId: input.pdfId, pdfTitle: pdf.title, category: pdf.category || "未分類",
              questionAnalysis: q.questionAnalysis || "", keyPoints: q.keyPoints || "", explanation: q.explanation || "",
            }));

            const withAnswer = previewQuestions.filter((q: any) => q.correctAnswer?.trim()).length;
            const withExplanation = previewQuestions.filter((q: any) => q.explanation?.trim()).length;
            const withAnalysis = previewQuestions.filter((q: any) => q.questionAnalysis?.trim()).length;

            singleExtractProgressMap.set(jobId, {
              pdfId: input.pdfId, pdfTitle: pdf.title, status: 'done',
              currentBatch: totalBatches, totalBatches,
              message: `拆解完成！共 ${previewQuestions.length} 道題目`,
              result: {
                success: true,
                previewQuestions,
                validationSummary: {
                  total: previewQuestions.length,
                  valid: validationSummary.valid,
                  incomplete: validationSummary.incomplete,
                  needsReview: validationSummary.needsReview,
                  validPercentage: validationSummary.validPercentage,
                  withAnswer, withExplanation, withAnalysis,
                },
                pdfInfo: { id: pdf.id, title: pdf.title, category: pdf.category },
              },
            });
          } catch (err: any) {
            console.error('[startSingleExtractJob] 背景任務失敗:', err);
            singleExtractProgressMap.set(jobId, {
              pdfId: input.pdfId, pdfTitle: pdf.title, status: 'error',
              currentBatch: 0, totalBatches: 0,
              message: `拆解失敗：${err.message}`,
              result: { success: false, error: err.message },
            });
          }
        })();

        return { jobId, pdfId: input.pdfId, pdfTitle: pdf.title };
      }),

    // 查詢單個 PDF 背景拆解進度
    getSingleExtractJobProgress: protectedProcedure
      .input(z.object({ jobId: z.string() }))
      .query(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin") throw new Error("僅限管理員使用");
        const progress = singleExtractProgressMap.get(input.jobId);
        if (!progress) {
          return { found: false, status: 'error' as const, currentBatch: 0, totalBatches: 0, message: "找不到工作任務", pdfId: 0, pdfTitle: '' };
        }
        return { found: true, ...progress };
      }),

    // 批次審核通過 PDF 中的所有題目
    // 第一個 batchApproveQuestions API 已移除，統一使用第二個版本（支援 pdfIds 參數並有自動創建考卷邏輯）

    // 批次駁回 PDF 中的所有題目
    batchRejectQuestions: protectedProcedure
      .input(
        z.object({
          pdfIds: z.array(z.number()),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        let totalCount = 0;

        // 依序處理每個 PDF
        for (const pdfId of input.pdfIds) {
          // 先查詢 PDF 的分類
          const pdf = await db.getKnowledgeBasePdfById(pdfId);
          if (!pdf) {
            continue;
          }

          // 獲取該 PDF 中的所有題目
          const questions = await db.getQuestionsByPdfId(pdfId);
          
          // 批次駁回
          for (const question of questions) {
            if (pdf.category === 'exam') {
              // JSON 導入的題目，更新 examQuestions 表
              await db.updateExamQuestion(question.id, {
                status: "rejected",
                reviewedBy: ctx.user.id,
                reviewedAt: new Date(),
                reviewNote: "批次駁回",
              });
            } else {
              // PDF 拆解的題目，更新 questionBank 表
              await db.updateQuestionBank(question.id, {
                status: "rejected",
                reviewedBy: ctx.user.id,
                reviewedAt: new Date(),
                reviewNote: "批次駁回",
              });
            }
            totalCount++;
          }
        }

        return {
          success: true,
          count: totalCount,
        };
      }),

    // 批次拆解多個 PDF 的考題
    batchExtractQuestions: protectedProcedure
      .input(
        z.object({
          pdfIds: z.array(z.number()),
          pageRange: z.object({
            start: z.number().optional(),
            end: z.number().optional(),
          }).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const allPreviewQuestions: any[] = [];
        const allImageUrls: string[] = [];
        const pdfInfos: any[] = [];
        const failedPdfs: { id: number; name: string; error: string }[] = [];
        let totalValid = 0;
        let totalIncomplete = 0;
        let totalNeedsReview = 0;

        // 依序處理每個 PDF
        for (const pdfId of input.pdfIds) {
          try {
            // 獲取 PDF 資訊
            const pdf = await db.getKnowledgeBasePdfById(pdfId);
            if (!pdf) {
              console.error(`PDF ${pdfId} 不存在`);
              continue;
            }

            // 獲取 PDF 文字內容
            // 如果 extractedContent 為空，嘗試從關聯的 ai_question_sources 取得 extractedText
            let textContent = pdf.extractedContent || "";
            if (!textContent) {
              let aiSourceId: number | null = null;
              if (pdf.sourceMetadata) {
                try {
                  const meta = JSON.parse(pdf.sourceMetadata);
                  if (meta.aiSourceId) aiSourceId = meta.aiSourceId;
                } catch {}
              }
              if (aiSourceId) {
                const dbConn2 = await getDb();
                if (dbConn2) {
                  const [aiSrc] = await dbConn2.select({ extractedText: aiQuestionSources.extractedText })
                    .from(aiQuestionSources)
                    .where(eq(aiQuestionSources.id, aiSourceId))
                    .limit(1);
                  if (aiSrc?.extractedText) {
                    textContent = aiSrc.extractedText;
                    console.log(`[batchExtractQuestions] 從 ai_question_sources (id=${aiSourceId}) 取得文字，長度: ${textContent.length}`);
                    // 同步寫入 knowledge_base_pdfs 以備後用
                    await dbConn2.update(knowledgeBasePdfs)
                      .set({ extractedContent: textContent })
                      .where(eq(knowledgeBasePdfs.id, pdfId));
                  }
                }
              }
              if (!textContent) {
                console.error(`PDF ${pdfId} 尚未解析，跳過`);
                failedPdfs.push({ id: pdfId, name: pdf.fileName || String(pdfId), error: 'PDF 尚未解析，請先到智能題庫管理頁面解析此素材' });
                continue;
              }
            }
            
            // 截斷過長的文字內容，避免超出 LLM token 限制
            const BATCH_EQ_MAX_TEXT = 80000;
            const batchTruncatedText = textContent.length > BATCH_EQ_MAX_TEXT
              ? textContent.substring(0, BATCH_EQ_MAX_TEXT) + "\n\n[注意：文字內容過長，已截斷至前 80000 字元，請識別此範圍內的所有考題]"
              : textContent;
            
            // 注意：當前不支援頁面範圍選擇
            if (input.pageRange) {
              console.warn(`[batchExtractQuestions] 頁面範圍選擇功能當前不可用，將處理全文內容`);
            }

            // 使用 LLM 識別題目（純文字模式）
            const llmResponse = await invokeLLM({
              messages: [
            {
              role: "system",
              content: `你是一個考題拆解助手。請分析以下 PDF 文字內容，識別所有考題並輸出結構化資料。

**核心原則：完整識別每一題，不可略過任何題目！**

**重要識別規則**：

1. **題號格式**：
   - 題號通常是阿拉伯數字 + 句點，例如："1."、"2."、"3."
   - 或者是中文數字，例如："一、"、"二、"、"三、"
   - 請按照 PDF 中的原始順序識別，從第一題開始到最後一題
   - **不要誤判其他數字（如頁碼、分數、選項編號）為題號**
   - **如果 PDF 中標註「本試題共 X 題」，必須識別出所有 X 題！**

2. **選項格式**：
   - 選項通常以 (A)、(B)、(C)、(D) 開頭
   - 或者是 A.、B.、C.、D. 格式
   - 或者是 ①②③④⑤ 圓圈數字格式（如：①進口設備關稅 ②延遲付款利息）
   - 或者是 (1)(2)(3)(4)(5) 括號數字格式
   - **必須完整提取每個選項的內容**，不可留空
   - 選項內容在 (A)、(B)、①、(1) 等標記之後
   - **如果選項是 ①②③④⑤ 或 (1)(2)(3)(4) 格式，請對應轉換為 optionA=①...、optionB=②...、optionC=③...、optionD=④...（最多四個選項）**

3. **題目內容**：
   - 題目內容在題號之後，選項之前
   - 如果題目包含「下列選項...」等文字，請完整保留

4. **完整識別**：
   - **必須識別每一題的所有內容**，包括題目、選項、答案等
   - **不可略過任何題目**，即使題目很長或格式複雜
   - **保持題目的原始順序**，從 1 到最後一題
   - **如果識別的題目數量少於 PDF 中標註的題數，請重新檢查整個文字內容！**

5. **LaTeX 數學公式支援**：
   - **必須完整保留 LaTeX 格式**，不可轉換成純文字
   - 行內公式格式：\`\$...\$\`（例如：\`\$x^2 + y^2 = r^2\$\`）
   - 獨立公式格式：\`\$\$...\$\$\` 或 \`\\[...\\]\`（例如：\`\$\$\\int_0^\\infty e^{-x^2} dx\$\$\`）
   - **如果題目中包含數學公式，必須使用 LaTeX 格式包裹**
   - 常見 LaTeX 符號：\`\\frac{a}{b}\`（分數）、\`\\sqrt{x}\`（根號）、\`\\sum\`（求和）、\`\\int\`（積分）、\`\\alpha, \\beta, \\gamma\`（希臘字母）

6. **高點考古題格式識別**（如果有）：
   
   **重要**：高點考古題在 OCR 提取後，格式可能會有以下特徵：
   
   - **試題評析**：
     * 通常以「試題評析」開頭，但內容可能在同一行或下一行
     * 內容是對題目的整體評析，例如：「本題單就考點而言是舊的，課本裡有類對照的答案...」
     * 可能跨多行，直到遇到「考點命中」或數字編號（1. 2. 3.）開頭的參考書目
     * 提取到 **questionAnalysis** 欄位
   
   - **考點命中**：
     * 通常包含多個參考書目項目，以數字編號（1. 2. 3. 4.）開頭
     * 第一個項目可能沒有「考點命中」標題，直接以「1.《書名》」開始
     * 第二個或後續項目可能會出現「考點命中」標題
     * 格式範例：第一項目「1.《書名》...」，第二項目「考點命中 2.《書名》...」，第三項目「3.《書名》...」
     * **識別規則**：從「試題評析」結束後，到「答：」之前的所有數字編號項目，都屬於考點命中
     * 提取時請**完整保留所有項目**（1. 2. 3. 4. 等），並移除中間可能出現的「考點命中」標題文字
     * 提取到 **keyPoints** 欄位
   
   - **答案/解析**：
     * 標題為「答：」，後面是詳細的答案解析
     * 可能跨多頁，包含大量文字內容
     * 提取到 **explanation** 欄位

**範例**：
如果 PDF 內容是：
"""
1. 下列選項中，沒有錯別字的是：
(A) 在民眾缺乏警剔的前提下
(B) 陳醫師醫術精湛
(C) 用極端負面的評論
(D) 聽聞親人驟逝的噴耗
"""

應該輸出：
{
  "number": "1",
  "question": "下列選項中，沒有錯別字的是：",
  "type": "multiple_choice",
  "optionA": "在民眾缺乏警剔的前提下",
  "optionB": "陳醫師醫術精湛",
  "optionC": "用極端負面的評論",
  "optionD": "聽聞親人驟逝的噴耗"
}`,
            },
                {
                  role: "user",
                  content: `請識別以下 PDF 文字內容中的所有考題：\n\n${batchTruncatedText}`,
                },
              ],
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: "question_extraction",
                  strict: true,
                  schema: {
                    type: "object",
                    properties: {
                      questions: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            number: { type: "string", description: "題號（例如：1, 2, 3）" },
                            question: { type: "string", description: "題目內容" },
                            type: {
                              type: "string",
                              enum: ["multiple_choice", "short_answer", "essay"],
                              description: "題型：選擇題/簡答題/申論題",
                            },
                            score: { type: "string", description: "分數（例如：10分, 15%）" },
                            optionA: { type: "string", description: "選項A（僅選擇題）" },
                            optionB: { type: "string", description: "選項B（僅選擇題）" },
                            optionC: { type: "string", description: "選項C（僅選擇題）" },
                            optionD: { type: "string", description: "選項D（僅選擇題）" },
                            correctAnswer: { type: "string", description: "正確答案（A/B/C/D）" },
                            hasImage: { type: "boolean", description: "是否包含圖片" },
                            requiresDrawing: { type: "boolean", description: "是否需要作圖" },
                          },
                          required: ["number", "question", "type", "score", "hasImage", "requiresDrawing"],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ["questions"],
                    additionalProperties: false,
                  },
                },
              },
            });

            const content = llmResponse.choices[0]?.message?.content;
            if (typeof content !== "string") {
              console.error(`PDF ${pdfId} 無法識別考題`);
              continue;
            }
            const extractedData = JSON.parse(content);

            // 驗證題目完整性
            const { validateQuestions, getValidationSummary } = await import("./questionValidator");
            const validationResults = validateQuestions(extractedData.questions);
            const validationSummary = getValidationSummary(validationResults);

            totalValid += validationSummary.valid;
            totalIncomplete += validationSummary.incomplete;
            totalNeedsReview += validationSummary.needsReview;

            // 準備預覽數據（添加 PDF 來源資訊）
            const previewQuestions = extractedData.questions.map((q: any, index: number) => ({
              number: q.number,
              question: q.question,
              type: q.type,
              score: q.score,
              optionA: q.optionA || "",
              optionB: q.optionB || "",
              optionC: q.optionC || "",
              optionD: q.optionD || "",
              correctAnswer: q.correctAnswer || "",
              hasImage: q.hasImage,
              requiresDrawing: q.requiresDrawing,
              validationStatus: validationResults[index].validationStatus,
              validationIssues: validationResults[index].issues,
              validationWarnings: validationResults[index].warnings,
              isValid: validationResults[index].isValid,
              pdfId: pdfId,
              pdfTitle: pdf.title, // 添加 PDF 標題
              category: pdf.category || "未分類",
              questionAnalysis: q.questionAnalysis || "",
              keyPoints: q.keyPoints || "",
              explanation: q.explanation || "",
            }));

            allPreviewQuestions.push(...previewQuestions);
            pdfInfos.push({
              id: pdf.id,
              title: pdf.title,
              category: pdf.category,
              questionsCount: previewQuestions.length,
            });

            console.log(`[batchExtractQuestions] PDF ${pdfId} (「${pdf.title}」) 識別到 ${previewQuestions.length} 道題目`);
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : '未知錯誤';
            console.error(`[batchExtractQuestions] PDF ${pdfId} 處理失敗:`, error);
            
            // 記錄失敗的 PDF
            try {
              const pdf = await db.getKnowledgeBasePdfById(pdfId);
              failedPdfs.push({
                id: pdfId,
                name: pdf?.title || `PDF ${pdfId}`,
                error: errorMessage,
              });
            } catch {
              failedPdfs.push({
                id: pdfId,
                name: `PDF ${pdfId}`,
                error: errorMessage,
              });
            }
          }
        }

        const totalQuestions = allPreviewQuestions.length;
        const validationSummary = {
          total: totalQuestions,
          valid: totalValid,
          incomplete: totalIncomplete,
          needsReview: totalNeedsReview,
          validPercentage: totalQuestions > 0 ? Math.round((totalValid / totalQuestions) * 100) : 0,
        };

        console.log(`[batchExtractQuestions] 總計識別 ${totalQuestions} 道題目，來自 ${pdfInfos.length} 個 PDF`);

        // 生成結果消息
        let message = `識別到 ${totalQuestions} 道考題（來自 ${pdfInfos.length} 個 PDF）`;
        if (failedPdfs.length > 0) {
          message += `，${failedPdfs.length} 個 PDF 處理失敗`;
        }
        message += '，請確認後儲存';

        // 為了兼容 QuestionPreviewDialog，添加 pdfInfo 欄位（使用第一個 PDF 的資訊）
        const pdfInfo = pdfInfos.length > 0 ? {
          id: pdfInfos[0].id,
          title: pdfInfos.length === 1 ? pdfInfos[0].title : `${pdfInfos.length} 個 PDF`,
          category: pdfInfos[0].category,
        } : null;
        
        return {
          success: true,
          message,
          questionsExtracted: totalQuestions,
          previewQuestions: allPreviewQuestions,
          validationSummary: validationSummary,
          imageUrls: allImageUrls,
          pdfInfo: pdfInfo, // 添加此欄位以兼容 QuestionPreviewDialog
          pdfInfos: pdfInfos,
          failedPdfs: failedPdfs,
          successCount: pdfInfos.length,
          failureCount: failedPdfs.length,
          totalCount: input.pdfIds.length,
        };
      }),

    // 提取 PDF 分頁內容（用於 RAG）
    extractPdfPages: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 資訊
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 檢查是否已經提取過
        const existingPages = await db.getKnowledgeBasePagesByPdfId(input.pdfId);
        if (existingPages.length > 0) {
          return {
            success: true,
            message: `此 PDF 已經提取過 ${existingPages.length} 頁內容`,
            pagesExtracted: existingPages.length,
            skipped: true,
          };
        }

        // 下載 PDF 檔案
        const response = await fetch(pdf.fileUrl);
        const pdfBuffer = Buffer.from(await response.arrayBuffer());

        // 使用 pdfjs-dist 精確提取每一頁的文字內容
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(pdfBuffer),
          useSystemFonts: true,
        });
        const pdfDocument = await loadingTask.promise;
        const totalPages = pdfDocument.numPages;

        const pages: any[] = [];
        for (let i = 1; i <= totalPages; i++) {
          const page = await pdfDocument.getPage(i);
          const textContent = await page.getTextContent();
          const pageText = textContent.items
            .map((item: any) => item.str)
            .join(' ');

          // 清理文字格式
          const { cleanPdfText } = await import('./textCleaner');
          const cleanedText = cleanPdfText(pageText);

          pages.push({
            pdfId: input.pdfId,
            pageNumber: i,
            pageContent: cleanedText,
            characterCount: cleanedText.length,
          });
        }

        // 批次儲存分頁內容
        await db.createKnowledgeBasePages(pages);

        // 更新 PDF 狀態和分頁數量
        await db.updateKnowledgeBasePdf(input.pdfId, {
          status: "completed",
          pagesExtracted: totalPages,
        });

        return {
          success: true,
          message: `成功提取 ${totalPages} 頁內容！`,
          pagesExtracted: totalPages,
          skipped: false,
        };
      }),

    // 批次提取所有 PDF 分頁
    batchExtractPdfPages: protectedProcedure
      .mutation(async ({ ctx }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取所有 PDF
        const allPdfs = await db.getKnowledgeBasePdfs({});
        
        let successCount = 0;
        let skippedCount = 0;
        let errorCount = 0;
        const errors: string[] = [];

        for (const pdf of allPdfs) {
          try {
            // 檢查是否已經提取過
            const existingPages = await db.getKnowledgeBasePagesByPdfId(pdf.id);
            if (existingPages.length > 0) {
              skippedCount++;
              continue;
            }

            // 下載 PDF 檔案
            const response = await fetch(pdf.fileUrl);
            const pdfBuffer = Buffer.from(await response.arrayBuffer());

            // 使用 pdfjs-dist 精確提取每一頁的文字內容
            const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
            const loadingTask = pdfjs.getDocument({
              data: new Uint8Array(pdfBuffer),
              useSystemFonts: true,
            });
            const pdfDocument = await loadingTask.promise;
            const totalPages = pdfDocument.numPages;

            const pages: any[] = [];
            for (let i = 1; i <= totalPages; i++) {
              const page = await pdfDocument.getPage(i);
              const textContent = await page.getTextContent();
              const pageText = textContent.items
                .map((item: any) => item.str)
                .join(' ');

              // 清理文字內容
              const { cleanPdfText } = await import('./textCleaner');
              const cleanedText = cleanPdfText(pageText);

              pages.push({
                pdfId: pdf.id,
                pageNumber: i,
                pageContent: cleanedText,
                characterCount: cleanedText.length,
              });
            }

            // 批次儲存分頁內容
            await db.createKnowledgeBasePages(pages);

            // 更新 PDF 狀態和分頁數量
            await db.updateKnowledgeBasePdf(pdf.id, {
              status: "completed",
              pagesExtracted: totalPages,
            });

            successCount++;
          } catch (error) {
            errorCount++;
            errors.push(`${pdf.title}: ${error instanceof Error ? error.message : '未知錯誤'}`);
            console.error(`[batchExtractPdfPages] Error processing PDF ${pdf.id}:`, error);
          }
        }

        return {
          success: true,
          message: `批次提取完成！成功: ${successCount}, 跳過: ${skippedCount}, 失敗: ${errorCount}`,
          successCount,
          skippedCount,
          errorCount,
          errors,
          totalPdfs: allPdfs.length,
        };
      }),

    // 建立向量索引（把 PDF 頁面內容轉成 knowledge_chunks 供 AI 搜尋）
    buildKnowledgeIndex: protectedProcedure
      .input(z.object({
        pdfIds: z.array(z.number()).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') throw new Error('僅限管理員使用');
        const { generateEmbedding } = await import('./embeddingHelper');

        let pdfs: any[];
        if (input.pdfIds && input.pdfIds.length > 0) {
          pdfs = await Promise.all(input.pdfIds.map(id => db.getKnowledgeBasePdfById(id)));
          pdfs = pdfs.filter(Boolean);
        } else {
          pdfs = await db.getKnowledgeBasePdfs({ type: 'knowledge' });
        }

        let successCount = 0;
        let errorCount = 0;
        const errors: string[] = [];

        for (const pdf of pdfs) {
          try {
            const pages = await db.getKnowledgeBasePagesByPdfId(pdf.id);

            // 決定要用哪些文字內容建立向量索引
            let fullText: string;
            if (pages && pages.length > 0) {
              // 優先使用已提取的分頁資料
              fullText = pages.map((p: any) => p.pageContent || '').join('\n\n');
              console.log(`[buildKnowledgeIndex] PDF ${pdf.id} 使用分頁資料（${pages.length} 頁）`);
            } else if (pdf.extractedContent && pdf.extractedContent.length > 0) {
              // 沒有分頁資料時，直接用 extractedContent 全文
              fullText = pdf.extractedContent;
              console.log(`[buildKnowledgeIndex] PDF ${pdf.id} 使用 extractedContent 全文（${fullText.length} 字元）`);
            } else {
              errors.push(`${pdf.title}: 尚無可用的文字內容，請先上傳並解析 PDF`);
              errorCount++;
              continue;
            }

            const uploadBatchId = `pdf_${pdf.id}_${Date.now()}`;
            const chunkSize = 1500;
            const overlap = 200;
            const chunks: string[] = [];
            let start = 0;
            while (start < fullText.length) {
              const end = Math.min(start + chunkSize, fullText.length);
              chunks.push(fullText.slice(start, end));
              if (end >= fullText.length) break;
              start += chunkSize - overlap;
            }

            const category = pdf.category || pdf.subject || pdf.title;

            for (let i = 0; i < chunks.length; i++) {
              const chunkText = chunks[i].trim();
              if (!chunkText) continue;
              const chunkHash = crypto.createHash('sha256').update(chunkText).digest('hex');
              const embedding = await generateEmbedding(chunkText);
              await db.createKnowledgeChunk({
                userId: ctx.user.id,
                documentId: `pdf_${pdf.id}`,
                documentTitle: pdf.title,
                documentType: pdf.pdfType || 'book',
                chunkText,
                chunkIndex: i,
                chunkHash,
                embedding: JSON.stringify(embedding),
                embeddingModel: 'text-embedding-3-small',
                metadata: JSON.stringify({ pdfId: pdf.id, pageCount: pages.length }),
                uploadBatchId,
                category,
              });
            }

            // 更新 hasVectorIndex 欄位，讓前端顯示「已建立」
            await db.updateKnowledgeBasePdf(pdf.id, { hasVectorIndex: 1 } as any);

            // 寫入 knowledgeUploadHistory，讓「向量索引管理」頁面能看到此文檔
            try {
              await db.createKnowledgeUploadHistory({
                userId: ctx.user.id,
                uploadBatchId,
                documentId: `pdf_${pdf.id}`,
                documentTitle: pdf.title,
                chunksCount: chunks.length,
                status: 'success',
              } as any);
            } catch (histErr: any) {
              console.warn(`[buildKnowledgeIndex] 寫入 uploadHistory 失敗（不影響索引建立）: ${histErr.message}`);
            }

            successCount++;
            console.log(`[buildKnowledgeIndex] PDF ${pdf.id} "${pdf.title}": ${chunks.length} chunks indexed`);
          } catch (err: any) {
            errorCount++;
            errors.push(`${pdf.title}: ${err.message}`);
          }
        }

        return {
          success: true,
          message: `向量索引建立完成！成功: ${successCount}, 失敗: ${errorCount}`,
          successCount,
          errorCount,
          errors,
        };
      }),

    // 獲取 PDF 特定頁的內容（用於閱讀器）
    getPageContent: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
          pageNumber: z.number(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 獲取 PDF 資訊
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 獲取分頁內容
        const page = await db.getKnowledgeBasePage(input.pdfId, input.pageNumber);
        if (!page) {
          throw new Error(`第 ${input.pageNumber} 頁不存在`);
        }

        return {
          pdfId: input.pdfId,
          pdfTitle: pdf.title,
          pageNumber: input.pageNumber,
          pageContent: page.pageContent,
          totalPages: pdf.pageCount,
        };
      }),

    // 更新頁面內容
    updatePageContent: protectedProcedure
      .input(
        z.object({
          pdfId: z.number(),
          pageNumber: z.number(),
          content: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 獲取 PDF 資訊
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        // 獲取分頁內容
        const page = await db.getKnowledgeBasePage(input.pdfId, input.pageNumber);
        if (!page) {
          throw new Error(`第 ${input.pageNumber} 頁不存在`);
        }

        // 更新內容
        await db.updateKnowledgeBasePage(page.id, {
          pageContent: input.content,
        });

        return { success: true };
      }),

    // 獲取所有標籤（用於標籤選擇器）
    getTags: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        return db.getAllKnowledgeBaseTags();
      }),

    // 批次刪除 PDF
    // 解析 PDF 內容
    parsePdfContent: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        try {
          // 檢查是否為 admin
          if (ctx.user.role !== "admin") {
            throw new Error("僅限管理員使用");
          }

          console.log(`[parsePdfContent] Starting parse for PDF ID: ${input.id}`);

          // 獲取 PDF 記錄
          const pdf = await db.getKnowledgeBasePdfById(input.id);
          if (!pdf) {
            throw new Error("PDF 不存在");
          }

          // 更新狀態為「解析中」
          await db.updateKnowledgeBasePdf(input.id, { status: "processing" });

          // 下載 PDF 檔案
          console.log(`[parsePdfContent] Downloading PDF from: ${pdf.fileUrl}`);
          const response = await fetch(pdf.fileUrl);
          if (!response.ok) {
            throw new Error(`下載 PDF 失敗：${response.statusText}`);
          }
          const arrayBuffer = await response.arrayBuffer();
          const pdfBuffer = Buffer.from(arrayBuffer);

          // 解析 PDF
          console.log(`[parsePdfContent] Parsing PDF...`);
          const { parsePdf } = await import("./pdfParser");
          const parseResult = await parsePdf(pdfBuffer);
          console.log(`[parsePdfContent] PDF parsed: ${parseResult.pageCount} pages, method: ${parseResult.method}`);
          
          // 記錄警告訊息
          if (parseResult.warnings && parseResult.warnings.length > 0) {
            console.warn(`[parsePdfContent] Warnings:`, parseResult.warnings);
          }

          // 更新記錄
          await db.updateKnowledgeBasePdf(input.id, {
            pageCount: parseResult.pageCount,
            extractedContent: parseResult.extractedContent,
            status: "completed",
          });

          console.log(`[parsePdfContent] Parse completed successfully`);
          return { 
            success: true, 
            pageCount: parseResult.pageCount,
            method: parseResult.method,
            warnings: parseResult.warnings,
          };
        } catch (error) {
          console.error(`[parsePdfContent] Parse failed:`, error);
          // 更新狀態為「失敗」
          await db.updateKnowledgeBasePdf(input.id, { status: "failed" });
          throw new Error(`解析失敗：${error instanceof Error ? error.message : '未知錯誤'}`);
        }
      }),

    // 批次重新解析 PDF
    batchReparse: protectedProcedure
      .input(z.object({ ids: z.array(z.number()) }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        console.log(`[batchReparse] Starting batch reparse for ${input.ids.length} PDFs`);

        const results: Array<{
          id: number;
          success: boolean;
          pageCount?: number;
          method?: string;
          warnings?: string[];
          error?: string;
        }> = [];

        // 逐個解析 PDF
        for (const id of input.ids) {
          try {
            // 獲取 PDF 記錄
            const pdf = await db.getKnowledgeBasePdfById(id);
            if (!pdf) {
              results.push({
                id,
                success: false,
                error: "PDF 不存在",
              });
              continue;
            }

            // 更新狀態為「解析中」
            await db.updateKnowledgeBasePdf(id, { status: "processing" });

            // 下載 PDF 檔案
            const response = await fetch(pdf.fileUrl);
            if (!response.ok) {
              throw new Error(`下載 PDF 失敗：${response.statusText}`);
            }
            const arrayBuffer = await response.arrayBuffer();
            const pdfBuffer = Buffer.from(arrayBuffer);

            // 解析 PDF
            const { parsePdf } = await import("./pdfParser");
            const parseResult = await parsePdf(pdfBuffer);

            // 更新記錄
            await db.updateKnowledgeBasePdf(id, {
              pageCount: parseResult.pageCount,
              extractedContent: parseResult.extractedContent,
              status: "completed",
            });

            results.push({
              id,
              success: true,
              pageCount: parseResult.pageCount,
              method: parseResult.method,
              warnings: parseResult.warnings,
            });

            console.log(`[batchReparse] PDF ${id} parsed successfully`);
          } catch (error) {
            console.error(`[batchReparse] PDF ${id} failed:`, error);
            // 更新狀態為「失敗」
            await db.updateKnowledgeBasePdf(id, { status: "failed" });
            results.push({
              id,
              success: false,
              error: error instanceof Error ? error.message : '未知錯誤',
            });
          }
        }

        const successCount = results.filter(r => r.success).length;
        const failCount = results.filter(r => !r.success).length;

        console.log(`[batchReparse] Completed: ${successCount} success, ${failCount} failed`);

        return {
          total: input.ids.length,
          successCount,
          failCount,
          results,
        };
      }),

    batchDelete: protectedProcedure
      .input(z.object({ ids: z.array(z.number()) }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 刪除 PDF 和相關數據（先清除 sourceMetadata，讓素材可重新匯入）
        const dbConn = await getDb();
        for (const id of input.ids) {
          if (dbConn) {
            try {
              await dbConn.update(knowledgeBasePdfs)
                .set({ sourceMetadata: null })
                .where(eq(knowledgeBasePdfs.id, id));
            } catch {}
          }
          await db.deleteKnowledgeBasePdf(id);
        }

        return { count: input.ids.length };
      }),
  }),

  // ==================== 題目庫管理 ====================
  questionBank: router({
    // 儲存題目到題目庫
    saveQuestion: protectedProcedure
      .input(z.object({
        pdfId: z.number().optional(),
        question: z.string(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]),
        options: z.any().optional(),
        correctAnswer: z.string(),
        explanation: z.string().optional(),
        category: z.string().optional(),
        tags: z.any().optional(),
        difficulty: z.enum(["easy", "medium", "hard"]),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const questionId = await db.saveQuestionToBank({
          ...input,
          createdBy: ctx.user.id,
        });

        return { id: questionId };
      }),

    // 批量儲存題目
    batchSaveQuestions: protectedProcedure
      .input(z.object({
        questions: z.array(z.object({
          pdfId: z.number().optional(),
          question: z.string(),
          type: z.enum(["multiple_choice", "short_answer", "essay"]),
          options: z.any().optional(),
          correctAnswer: z.string(),
          explanation: z.string().optional(),
          category: z.string().optional(),
          tags: z.any().optional(),
          difficulty: z.enum(["easy", "medium", "hard"]),
        }))
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const questionsWithCreator = input.questions.map(q => ({
          ...q,
          createdBy: ctx.user.id,
        }));

        await db.batchSaveQuestions(questionsWithCreator);

        // 自動同步題目到快取系統
        let syncedCount = 0;
        let syncFailedCount = 0;
        
        for (const q of input.questions) {
          // 同步所有有完整答案和解析的題目（選擇題或申論題）
          const hasAnswer = q.correctAnswer && q.correctAnswer.length > 0;
          const hasExplanation = q.explanation && q.explanation.length > 10;
          
          if (hasAnswer && hasExplanation) {
            try {
              // 組合完整的問題（題目 + 選項）
              let fullQuestion = q.question;
              if (q.options && Array.isArray(q.options)) {
                fullQuestion += "\n\n選項：\n" + q.options.map((opt: any, idx: number) => 
                  `${String.fromCharCode(65 + idx)}. ${opt}`
                ).join("\n");
              }
              
              // 組合完整的答案（正確答案 + 解析）
              let fullAnswer = `正確答案：${q.correctAnswer}`;
              if (q.explanation) {
                fullAnswer += `\n\n解析：\n${q.explanation}`;
              }
              
              await saveToCache(
                fullQuestion,
                fullAnswer,
                "exam", // 快取類別：考試類型
                undefined, // contextType
                undefined, // contextId
                3, // qualityScore
                ctx.user.id // createdBy
              );
              syncedCount++;
              console.log(`[同步到快取] 成功: ${q.question.substring(0, 30)}...`);
            } catch (error) {
              syncFailedCount++;
              console.error(`[同步到快取] 失敗: ${q.question.substring(0, 30)}...`, error);
              // 同步失敗不影響題目儲存，只記錄日誌
            }
          }
        }

        console.log(`[題目儲存] 總共 ${input.questions.length} 題，同步到快取 ${syncedCount} 題，失敗 ${syncFailedCount} 題`);

        return { 
          success: true, 
          count: input.questions.length,
          syncedToCache: syncedCount,
          syncFailed: syncFailedCount
        };
      }),

    // 獲取題目列表（根據學生身分篩選）
    listQuestions: protectedProcedure
      .input(z.object({
        category: z.string().optional(),
        difficulty: z.enum(["easy", "medium", "hard"]).optional(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]).optional(),
        pdfId: z.number().optional(),
        status: z.enum(["pending", "approved", "rejected"]).optional(),
      }))
      .query(async ({ ctx, input }) => {
        // 管理員可以查看所有考題
        if (ctx.user.role === "admin") {
          return db.listQuestionsFromBank(input);
        }

        // 學生只能查看已批准的考題
        const filters = {
          ...input,
          status: "approved" as const,
        };

        // 獲取所有符合條件的考題
        const allQuestions = await db.listQuestionsFromBank(filters);

        // 根據學生身分篩選考題
        const filteredQuestions = allQuestions.filter(q => {
          // 公開考題（ownerType === 'public'）：所有學生可見
          if (q.ownerType === "public") {
            return true;
          }

          // 老師專屬考題（ownerType === 'teacher'）：需要檢查訪問權限
          if (q.ownerType === "teacher") {
            // 檢查是否為該老師的學生
            if (ctx.user.teacherId !== q.ownerId) {
              return false;
            }

            // 檢查訪問權限
            if (q.accessType === "class_only") {
              // 班內生專用：只有 studentType === 'class' 的學生可見
              return ctx.user.studentType === "class";
            }

            // free 或 paid：所有該老師的學生可見
            return true;
          }

          return false;
        });

        return filteredQuestions;
      }),

    // 獲取題目詳情（管理員專用）
    getQuestion: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        return db.getQuestionBankById(input.id);
      }),

    // 學生查看考題（自動扣點）
    viewQuestion: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 獲取考題詳情
        const question = await db.getQuestionBankById(input.id);
        if (!question) {
          throw new Error("考題不存在");
        }

        // 檢查訪問權限
        if (question.ownerType === "teacher") {
          // 檢查是否為該老師的學生
          if (ctx.user.teacherId !== question.ownerId) {
            throw new Error("無權查看此考題");
          }

          // 檢查班內生權限
          if (question.accessType === "class_only" && ctx.user.studentType !== "class") {
            throw new Error("此考題僅限班內生查看");
          }

          // 檢查是否需要扣點
          if (question.accessType === "paid" && question.pointsRequired > 0) {
            // 獲取用戶點數
            const userPoints = await db.getUserPoints(ctx.user.id);
            if (!userPoints || userPoints.points < question.pointsRequired) {
              throw new Error(`點數不足，需要 ${question.pointsRequired} 點，當前僅有 ${userPoints?.points || 0} 點`);
            }

            // 扣點
            await db.consumePoints(
              ctx.user.id,
              question.pointsRequired,
              `查看付費考題：${question.question.substring(0, 50)}...`
            );
          }
        }

        return question;
      }),

    // 更新題目
    updateQuestion: protectedProcedure
      .input(z.object({
        id: z.number(),
        question: z.string().optional(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]).optional(),
        options: z.any().optional(),
        correctAnswer: z.string().optional(),
        explanation: z.string().optional(),
        questionAnalysis: z.string().optional(),
        keyPoints: z.string().optional(),
        category: z.string().optional(),
        tags: z.any().optional(),
        difficulty: z.enum(["easy", "medium", "hard"]).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const { id, ...data } = input;
        
        // 獲取更新前的題目資料（先查 questionBank，找不到再查 examQuestions）
        const oldQuestion = await db.getQuestionBankById(id);
        const isExamQuestion = !oldQuestion;
        
        if (isExamQuestion) {
          // 嘗試從 examQuestions 表查詢
          const dbConn = await getDb();
          if (!dbConn) throw new Error("資料庫連線失敗");
          const [examQ] = await dbConn.select().from(examQuestions).where(eq(examQuestions.id, id)).limit(1);
          if (!examQ) throw new Error("題目不存在");
          // 更新 examQuestions 表（欄位映射）
          const examUpdateData: any = {};
          if (data.question !== undefined) examUpdateData.questionText = data.question;
          if (data.correctAnswer !== undefined) examUpdateData.correctAnswer = data.correctAnswer;
          if (data.explanation !== undefined) examUpdateData.explanation = data.explanation;
          if (data.questionAnalysis !== undefined) examUpdateData.questionAnalysis = data.questionAnalysis;
          if (data.difficulty !== undefined) examUpdateData.difficulty = data.difficulty;
          if (data.type !== undefined) examUpdateData.questionType = data.type === 'multiple_choice' ? 'multiple_choice' : 'essay';
          if (data.options && typeof data.options === 'object') {
            if (data.options.A !== undefined) examUpdateData.optionA = data.options.A;
            if (data.options.B !== undefined) examUpdateData.optionB = data.options.B;
            if (data.options.C !== undefined) examUpdateData.optionC = data.options.C;
            if (data.options.D !== undefined) examUpdateData.optionD = data.options.D;
          }
          if (Object.keys(examUpdateData).length > 0) {
            await dbConn.update(examQuestions).set(examUpdateData).where(eq(examQuestions.id, id));
          }
          return { success: true };
        }
        
        // 處理 Base64 圖片：將 Base64 圖片上傳到 S3 並替換為 URL
        const processBase64Images = async (htmlContent: string): Promise<string> => {
          if (!htmlContent) return htmlContent;
          
          // 檢測 Base64 圖片的正則表達式
          const base64ImgRegex = /<img[^>]+src="data:image\/([^;]+);base64,([^"]+)"[^>]*>/gi;
          let match;
          let processedContent = htmlContent;
          
          // 提取所有 Base64 圖片
          const matches: Array<{ fullMatch: string; mimeType: string; base64Data: string }> = [];
          while ((match = base64ImgRegex.exec(htmlContent)) !== null) {
            matches.push({
              fullMatch: match[0],
              mimeType: `image/${match[1]}`,
              base64Data: match[2],
            });
          }
          
          // 依序上傳每張圖片到 S3
          for (const { fullMatch, mimeType, base64Data } of matches) {
            try {
              // 將 Base64 轉換為 Buffer
              const buffer = Buffer.from(base64Data, "base64");
              
              // 檢查圖片大小（限制 10MB）
              if (buffer.length > 10 * 1024 * 1024) {
                console.warn(`[updateQuestion] 圖片過大，跳過上傳: ${buffer.length} bytes`);
                continue;
              }
              
              // 上傳到 S3
              const fileKey = `question-images/${id}/${Date.now()}-${Math.random().toString(36).substring(7)}.${mimeType.split("/")[1]}`;
              const { url } = await storagePut(fileKey, buffer, mimeType);
              
              // 替換 Base64 為 S3 URL
              processedContent = processedContent.replace(fullMatch, `<img src="${url}" />`);
              
              console.log(`[updateQuestion] 成功上傳圖片到 S3: ${url}`);
            } catch (error) {
              console.error(`[updateQuestion] 上傳圖片失敗:`, error);
              // 上傳失敗時保留原始 Base64（避免圖片丟失）
            }
          }
          
          return processedContent;
        };
        
        // 處理題目內容中的 Base64 圖片
        if (data.question) {
          data.question = await processBase64Images(data.question);
        }
        
        // 處理選項中的 Base64 圖片
        if (data.options && typeof data.options === 'object') {
          const processedOptions: any = {};
          for (const [key, value] of Object.entries(data.options)) {
            if (typeof value === 'string') {
              processedOptions[key] = await processBase64Images(value);
            } else {
              processedOptions[key] = value;
            }
          }
          data.options = processedOptions;
        }
        
        // 處理解析中的 Base64 圖片
        if (data.explanation) {
          data.explanation = await processBase64Images(data.explanation);
        }
        
        // 更新題目
        await db.updateQuestionBank(id, data);
        
        // 保存版本歷史
        const { saveQuestionHistory } = await import("./questionVersionControl");
        await saveQuestionHistory({
          questionId: id,
          changeType: "updated",
          changedBy: ctx.user.id,
          changedByName: ctx.user.name || ctx.user.nickname || "未知",
          questionData: oldQuestion,
        });

        return { success: true };
      }),

    // 刪除題目
    deleteQuestion: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        await db.deleteQuestionBank(input.id);

        return { success: true };
      }),

    // 搜索題目
    searchQuestions: protectedProcedure
      .input(z.object({ keyword: z.string() }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        return db.searchQuestionsInBank(input.keyword);
      }),

    // 審核通過題目
    approveQuestion: protectedProcedure
      .input(z.object({ 
        id: z.number(),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        await db.updateQuestionBank(input.id, {
          status: "approved",
          reviewedBy: ctx.user.id,
          reviewedAt: new Date(),
          reviewNote: input.reviewNote,
        });

        return { success: true };
      }),

    // 駁回題目
    rejectQuestion: protectedProcedure
      .input(z.object({ 
        id: z.number(),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        await db.updateQuestionBank(input.id, {
          status: "rejected",
          reviewedBy: ctx.user.id,
          reviewedAt: new Date(),
          reviewNote: input.reviewNote,
        });

        return { success: true };
      }),

    // 計算題目品質分數
    calculateQualityScore: protectedProcedure
      .input(z.object({
        questionId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const { calculateQuestionQuality } = await import("./questionQualityScorer");
        
        // 獲取題目
        const question = await db.getQuestionBankById(input.questionId);
        if (!question) {
          throw new Error("題目不存在");
        }
        
        // 計算品質分數
        const qualityScore = calculateQuestionQuality(question);
        
        return qualityScore;
      }),

    // 獲取題目的版本歷史
    getQuestionHistory: protectedProcedure
      .input(z.object({
        questionId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const { getQuestionHistory } = await import("./questionVersionControl");
        const history = await getQuestionHistory(input.questionId);
        
        return history;
      }),

    // 還原題目到指定版本
    restoreQuestionVersion: protectedProcedure
      .input(z.object({
        questionId: z.number(),
        version: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const { restoreQuestionVersion } = await import("./questionVersionControl");
        await restoreQuestionVersion(
          input.questionId,
          input.version,
          ctx.user.id,
          ctx.user.name || ctx.user.nickname || "未知"
        );
        
        return { success: true };
      }),

    // 批量計算品質分數
    calculateQualityScoreBatch: protectedProcedure
      .input(z.object({
        pdfId: z.number().optional(),
        category: z.string().optional(),
        status: z.enum(["pending", "approved", "rejected"]).optional(),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const { calculateQuestionQuality } = await import("./questionQualityScorer");
        
        // 獲取題目列表
        const questions = await db.listQuestionsFromBank(input);
        
        // 計算每個題目的品質分數
        const results = questions.map(q => ({
          questionId: q.id,
          questionNumber: q.questionNumberInPdf || `題目 ${q.id}`,
          qualityScore: calculateQuestionQuality(q),
        }));
        
        // 統計結果
        const totalQuestions = results.length;
        const averageScore = results.reduce((sum, r) => sum + r.qualityScore.totalScore, 0) / totalQuestions;
        const gradeDistribution = {
          A: results.filter(r => r.qualityScore.grade === 'A').length,
          B: results.filter(r => r.qualityScore.grade === 'B').length,
          C: results.filter(r => r.qualityScore.grade === 'C').length,
          D: results.filter(r => r.qualityScore.grade === 'D').length,
          F: results.filter(r => r.qualityScore.grade === 'F').length,
        };
        const lowQualityQuestions = results.filter(r => r.qualityScore.totalScore < 70);
        
        return {
          totalQuestions,
          averageScore,
          gradeDistribution,
          lowQualityQuestions,
          allResults: results,
        };
      }),

    // 批量檢測 LaTeX 語法錯誤
    validateLatexBatch: protectedProcedure
      .input(z.object({
        pdfId: z.number().optional(),
        category: z.string().optional(),
        status: z.enum(["pending", "approved", "rejected"]).optional(),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const { validateQuestionLatex } = await import("./latexValidator");
        
        // 獲取題目列表
        const questions = await db.listQuestionsFromBank(input);
        
        // 檢測每個題目的 LaTeX 語法
        const validationResults = questions.map(q => validateQuestionLatex(q));
        
        // 統計結果
        const totalQuestions = validationResults.length;
        const questionsWithErrors = validationResults.filter(r => r.hasErrors).length;
        const questionsWithWarnings = validationResults.filter(r => r.hasWarnings).length;
        const questionsWithIssues = validationResults.filter(r => r.hasErrors || r.hasWarnings);
        
        return {
          totalQuestions,
          questionsWithErrors,
          questionsWithWarnings,
          questionsWithIssues,
          allResults: validationResults,
        };
      }),

    // 批次批准
    batchApproveQuestions: protectedProcedure
      .input(z.object({ 
        ids: z.array(z.number()).optional(),
        pdfIds: z.array(z.number()).optional(),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        let questionIds: number[] = [];
        
        // 如果提供 pdfIds，獲取這些 PDF 中的所有題目 ID
        if (input.pdfIds && input.pdfIds.length > 0) {
          for (const pdfId of input.pdfIds) {
            const pdfQuestions = await db.getQuestionsByPdfId(pdfId);
            questionIds.push(...pdfQuestions.map(q => q.id));
          }
        } else if (input.ids && input.ids.length > 0) {
          // 如果提供 ids，直接使用
          questionIds = input.ids;
        } else {
          throw new Error("請提供 ids 或 pdfIds 參數");
        }

        // 批次審核題目
        for (const id of questionIds) {
          await db.updateQuestionBank(id, {
            status: "approved",
            reviewedBy: ctx.user.id,
            reviewedAt: new Date(),
            reviewNote: input.reviewNote,
          });
        }

        // 檢查這批題目是否都來自同一個 PDF
        const questions = await db.getQuestionsByIds(questionIds);
        if (!questions || questions.length === 0) {
          return { success: true, count: questionIds.length, examCreated: false };
        }
        const pdfIds = [...new Set(questions.map(q => q.pdfId).filter(Boolean))];
        
        // 如果所有題目都來自同一個 PDF，且這個 PDF 的所有題目都已審核，則自動創建考卷
        // 或者如果所有題目的 pdfId 都為 NULL，也嘗試創建考卷
        const allPdfIdsNull = questions.every(q => q.pdfId === null);
        
        if (pdfIds.length === 1 && pdfIds[0]) {
          const pdfId = pdfIds[0];
          
          // 檢查這個 PDF 的所有題目是否都已審核
          const allPdfQuestions = await db.getQuestionsByPdfId(pdfId);
          const allApproved = allPdfQuestions.every(q => q.status === "approved");
          
          if (allApproved && allPdfQuestions.length > 0) {
            // 獲取 PDF 資訊
            const pdf = await db.getPdfById(pdfId);
            if (pdf) {
              // 檢查是否已經存在考卷
              const existingExam = await db.getPracticeExamByPdfId(pdfId);
              
              if (!existingExam) {
                // 修復：直接使用完整標題，不再簡化
                // const simplifiedTitle = simplifyExamTitle(pdf.title);
                
                // 創建考卷
                const examData = {
                  title: pdf.title, // 修復：使用完整標題
                  description: pdf.description || pdf.title, // 使用 description 或完整標題
                  category: pdf.category || "國文", // 修復：應該是 category
                  subject: pdf.subject, // 修復：添加 subject 欄位
                  year: pdf.year || new Date().getFullYear(),
                  duration: 60, // 預設 60 分鐘
                  totalScore: allPdfQuestions.length * 5, // 每題 5 分
                  totalQuestions: allPdfQuestions.length,
                  status: "published" as const,
                  createdBy: ctx.user.id,
                  accessType: pdf.accessType || "free" as const, // 繼承 PDF 的付費設定
                  requiredCredits: pdf.pointsRequired || 0, // 繼承 PDF 的點數要求
                };
                
                const examId = await db.createPracticeExam(examData);
                
                // 添加題目到考卷
                const questionIds = allPdfQuestions.map(q => q.id);
                await db.batchAddQuestionsToPracticeExam(examId, questionIds);
                
                console.log(`[批次審核] 自動創建考卷：${simplifiedTitle}（原標題：${pdf.title}），共 ${allPdfQuestions.length} 題`);
                
                return { 
                  success: true, 
                  count: questionIds.length,
                  examCreated: true,
                  examId,
                  examTitle: simplifiedTitle,
                };
              }
            }
          }
        } else if (allPdfIdsNull && questions.length > 0) {
          // 所有題目的 pdfId 都為 NULL，根據 category 創建考卷
          const categories = [...new Set(questions.map(q => q.category).filter(Boolean))];
          
          if (categories.length === 1 && categories[0]) {
            const category = categories[0];
            
            // 檢查這個 category 的所有題目是否都已審核
            const allCategoryQuestions = questions.filter(q => q.category === category);
            const allApproved = allCategoryQuestions.every(q => q.status === "approved");
            
            if (allApproved && allCategoryQuestions.length > 0) {
              // 檢查是否已經存在考卷（根據 title 判斷）
              const examTitle = category;
              
              // 創建考卷
              const examData = {
                title: examTitle,
                description: category,
                category: category,
                subject: "國文", // 預設科目
                year: new Date().getFullYear(),
                timeLimit: 60, // 預設 60 分鐘
                totalScore: allCategoryQuestions.length * 5, // 每題 5 分
                totalQuestions: allCategoryQuestions.length,
                status: "published" as const,
              };
              
              const examId = await db.createPracticeExam(examData);
              
              // 添加題目到考卷
              const questionIds = allCategoryQuestions.map(q => q.id);
              await db.batchAddQuestionsToPracticeExam(examId, questionIds);
              
              console.log(`[批次審核] 自動創建考卷（pdfId 為 NULL）：${examTitle}，共 ${allCategoryQuestions.length} 題`);
              
              return { 
                success: true, 
                count: questionIds.length,
                examCreated: true,
                examId,
                examTitle,
              };
            }
          }
        }

        return { success: true, count: questionIds.length, examCreated: false };
      }),

    // 批次駁回
    batchRejectQuestions: protectedProcedure
      .input(z.object({ 
        ids: z.array(z.number()),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        for (const id of input.ids) {
          await db.updateQuestionBank(id, {
            status: "rejected",
            reviewedBy: ctx.user.id,
            reviewedAt: new Date(),
            reviewNote: input.reviewNote,
          });
        }

        return { success: true, count: input.ids.length };
      }),

    // PDF 代理 API（解決 CORS 問題）
    getPdfProxy: publicProcedure
      .input(
        z.object({
          pdfId: z.number(),
        })
      )
      .query(async ({ input }) => {
        try {
          // 獲取 PDF 資訊
          const pdf = await db.getPdfById(input.pdfId);
          if (!pdf || !pdf.fileUrl) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "找不到 PDF 檔案",
            });
          }

          // 從 S3 下載 PDF
          const response = await fetch(pdf.fileUrl);
          if (!response.ok) {
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: "PDF 下載失敗",
            });
          }

          const arrayBuffer = await response.arrayBuffer();
          const base64 = Buffer.from(arrayBuffer).toString('base64');

          return {
            base64,
            mimeType: "application/pdf",
          };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error("PDF 代理錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "無法載入 PDF，請稍後再試",
          });
        }
      }),
  }),

  // ==================== 對話題目練習 ====================
  practice: router({
    // 獲取可用考科列表（含題目數量）
    getAvailableCategories: protectedProcedure
      .query(async ({ ctx }) => {
        return db.getAvailableCategories();
      }),

    // 隨機抽取題目
    getRandomQuestions: protectedProcedure
      .input(z.object({
        category: z.string().optional(),
        difficulty: z.enum(["easy", "medium", "hard"]).optional(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]).optional(),
        count: z.number().min(1).max(20).default(5),
      }))
      .query(async ({ ctx, input }) => {
        return db.getRandomQuestions(input);
      }),

    // 記錄作答
    submitAnswer: protectedProcedure
      .input(z.object({
        questionId: z.number(),
        userAnswer: z.string(),
        isCorrect: z.boolean(),
        conversationId: z.number().optional(),
        timeSpent: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const attemptId = await db.recordQuestionAttempt({
          userId: ctx.user.id,
          questionId: input.questionId,
          userAnswer: input.userAnswer,
          isCorrect: input.isCorrect ? 1 : 0,
          conversationId: input.conversationId,
          timeSpent: input.timeSpent,
        });

        return { id: attemptId };
      }),

    // 獲取用戶作答記錄
    getMyAttempts: protectedProcedure
      .input(z.object({
        limit: z.number().optional().default(50),
      }))
      .query(async ({ ctx, input }) => {
        return db.getQuestionBankAttempts(ctx.user.id, input.limit);
      }),

    // 獲取錯題記錄
    getMyWrongQuestions: protectedProcedure
      .input(z.object({
        limit: z.number().optional().default(20),
      }))
      .query(async ({ ctx, input }) => {
        return db.getQuestionBankWrongQuestions(ctx.user.id, input.limit);
      }),

    // 聊天介面隨機抽一題（含 PDF 來源標籤）
    getOneForChat: protectedProcedure
      .input(z.object({
        category: z.string().optional(),
        excludeIds: z.array(z.number()).optional().default([]),
      }))
      .query(async ({ ctx, input }) => {
        const results = await db.getRandomQuestions({
          category: input.category,
          type: "multiple_choice",
          count: 1,
        });
        // 過濾已出過的題目
        const filtered = results.filter(q => !input.excludeIds.includes(q.id));
        return filtered[0] ?? results[0] ?? null;
      }),

    // 記錄聊天作答（含對話 ID）
    submitChatAnswer: protectedProcedure
      .input(z.object({
        questionId: z.number(),
        userAnswer: z.string(),
        isCorrect: z.boolean(),
        conversationId: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const attemptId = await db.recordQuestionAttempt({
          userId: ctx.user.id,
          questionId: input.questionId,
          userAnswer: input.userAnswer,
          isCorrect: input.isCorrect ? 1 : 0,
          conversationId: input.conversationId,
        });
        return { id: attemptId };
      }),

    // 獲取本次對話的答題統計
    getSessionStats: protectedProcedure
      .input(z.object({
        conversationId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        const attempts = await db.getQuestionBankAttempts(ctx.user.id, 100);
        const sessionAttempts = attempts.filter(a => a.conversationId === input.conversationId);
        const total = sessionAttempts.length;
        const correct = sessionAttempts.filter(a => a.isCorrect === 1).length;
        return { total, correct, rate: total > 0 ? Math.round((correct / total) * 100) : 0 };
      }),

    // 智能推薦題目
    getRecommended: protectedProcedure
      .input(z.object({
        count: z.number().optional().default(5),
      }))
      .query(async ({ ctx, input }) => {
        return db.getSmartRecommendedQuestions(ctx.user.id, input.count);
      }),

    // 根據 PDF 內容生成題目
    generateFromPdf: protectedProcedure
      .input(z.object({
        pdfId: z.number(),
        questionType: z.enum(["multiple_choice", "short_answer", "essay"]),
        count: z.number().min(1).max(10).default(3),
      }))
      .mutation(async ({ ctx, input }) => {
        // 獲取 PDF 內容
        const pdf = await db.getKnowledgeBasePdfById(input.pdfId);
        if (!pdf) {
          throw new Error("PDF 不存在");
        }

        if (!pdf.extractedContent) {
          throw new Error("此 PDF 尚未提取內容");
        }

        // 使用 LLM 生成題目
        const prompt = `根據以下 PDF 內容生成 ${input.count} 道${input.questionType === "multiple_choice" ? "多選題" : input.questionType === "short_answer" ? "簡答題" : "申論題"}：

PDF 內容：
${pdf.extractedContent.substring(0, 3000)}

請以 JSON 格式回傳，格式為：
{
  "questions": [
    {
      "question": "題目內容",
      "options": ["A. 選項", "B. 選項", "C. 選項", "D. 選項"], // 僅多選題需要
      "correctAnswer": "正確答案",
      "explanation": "解析"
    }
  ]
}`;

        const response = await invokeLLM({
          messages: [
            { role: "system", content: "你是一個專業的題目生成助手。" },
            { role: "user", content: prompt },
          ],
        });

        const content = response.choices[0].message.content;
        if (typeof content !== 'string') {
          throw new Error("無法生成結果");
        }
        const result = JSON.parse(content);

        return result;
      }),
  }),

  // ==================== 考題管理（後台） ====================
  questionBankManagement: router({
    // 獲取考題列表（支援篩選和分頁）
    list: protectedProcedure
      .input(z.object({
        category: z.string().optional(),
        status: z.enum(["pending", "approved", "rejected"]).optional(),
        needsImageUpload: z.boolean().optional(),
        pdfId: z.number().optional(),
        page: z.number().optional().default(1),
        pageSize: z.number().optional().default(20),
      }))
      .query(async ({ ctx, input }) => {
        // 只有管理員可以查看所有考題，一般用戶只能查看自己創建的
        const filters: any = {
          category: input.category,
          pdfId: input.pdfId,
        };

        if (ctx.user.role !== "admin") {
          filters.createdBy = ctx.user.id;
        }

        const allQuestions = await db.listQuestionsFromBank(filters);

        // 篩選 status 和 needsImageUpload
        let filteredQuestions = allQuestions;
        if (input.status) {
          filteredQuestions = filteredQuestions.filter(q => q.status === input.status);
        }
        if (input.needsImageUpload !== undefined) {
          filteredQuestions = filteredQuestions.filter(q => q.needsImageUpload === (input.needsImageUpload ? 1 : 0));
        }

        // 分頁
        const total = filteredQuestions.length;
        const start = (input.page - 1) * input.pageSize;
        const end = start + input.pageSize;
        const questions = filteredQuestions.slice(start, end);

        return {
          questions,
          total,
          page: input.page,
          pageSize: input.pageSize,
          totalPages: Math.ceil(total / input.pageSize),
        };
      }),

    // 獲取考題詳情（包含圖片）
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const question = await db.getQuestionBankById(input.id);
        if (!question) {
          throw new Error("考題不存在");
        }

        // 檢查權限
        if (ctx.user.role !== "admin" && question.createdBy !== ctx.user.id) {
          throw new Error("無權查看此考題");
        }

        // 獲取圖片
        const images = await db.getQuestionBankImages(input.id);

        return {
          ...question,
          images,
        };
      }),

    // 創建考題
    create: protectedProcedure
      .input(z.object({
        pdfId: z.number().optional(),
        pdfPageNumber: z.number().optional(),
        questionNumberInPdf: z.string().optional(),
        question: z.string(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]),
        options: z.array(z.string()).optional(),
        correctAnswer: z.string().optional(),
        explanation: z.string().optional(),
        category: z.string().optional(),
        tags: z.array(z.string()).optional(),
        difficulty: z.enum(["easy", "medium", "hard"]).optional().default("medium"),
        needsImageUpload: z.boolean().optional().default(false),
      }))
      .mutation(async ({ ctx, input }) => {
        const questionId = await db.saveQuestionToBank({
          ...input,
          createdBy: ctx.user.id,
          status: "pending",
          hasImages: 0,
          needsImageUpload: input.needsImageUpload ? 1 : 0,
        });

        return { id: questionId };
      }),

    // 更新考題
    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        question: z.string().optional(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]).optional(),
        options: z.array(z.string()).optional(),
        correctAnswer: z.string().optional(),
        explanation: z.string().optional(),
        category: z.string().optional(),
        tags: z.array(z.string()).optional(),
        difficulty: z.enum(["easy", "medium", "hard"]).optional(),
        status: z.enum(["pending", "approved", "rejected"]).optional(),
        needsImageUpload: z.boolean().optional(),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        
        // 檢查權限
        const question = await db.getQuestionBankById(id);
        if (!question) {
          throw new Error("考題不存在");
        }
        if (ctx.user.role !== "admin" && question.createdBy !== ctx.user.id) {
          throw new Error("無權編輯此考題");
        }

        // 如果是審核操作，記錄審核者
        const updateData: any = { ...data };
        if (data.status && ctx.user.role === "admin") {
          updateData.reviewedBy = ctx.user.id;
          updateData.reviewedAt = new Date();
        }
        if (data.needsImageUpload !== undefined) {
          updateData.needsImageUpload = data.needsImageUpload ? 1 : 0;
        }

        await db.updateQuestionBank(id, updateData);
        return { success: true };
      }),

    // 刪除考題
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查權限
        const question = await db.getQuestionBankById(input.id);
        if (!question) {
          throw new Error("考題不存在");
        }
        if (ctx.user.role !== "admin" && question.createdBy !== ctx.user.id) {
          throw new Error("無權刪除此考題");
        }

        await db.deleteQuestionBank(input.id);
        return { success: true };
      }),

    // 上傳考題圖片
    uploadImage: protectedProcedure
      .input(z.object({
        questionBankId: z.number(),
        imageData: z.string(), // base64
        fileName: z.string(),
        mimeType: z.string(),
        displayOrder: z.number().optional().default(0),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查權限
        const question = await db.getQuestionBankById(input.questionBankId);
        if (!question) {
          throw new Error("考題不存在");
        }
        if (ctx.user.role !== "admin" && question.createdBy !== ctx.user.id) {
          throw new Error("無權上傳圖片");
        }

        // 將 base64 轉換為 Buffer
        const base64Data = input.imageData.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64Data, "base64");

        // 上傳到 S3
        const fileKey = `question-images/${input.questionBankId}/${Date.now()}-${input.fileName}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);

        // 儲存圖片記錄
        const imageId = await db.addQuestionBankImage({
          questionBankId: input.questionBankId,
          imageUrl: url,
          imageKey: fileKey,
          fileName: input.fileName,
          fileSize: buffer.length,
          mimeType: input.mimeType,
          displayOrder: input.displayOrder,
          uploadedBy: ctx.user.id,
          rotation: 0,
        });

        // 更新考題的 hasImages 標記
        await db.updateQuestionBank(input.questionBankId, { hasImages: 1 });

        return { id: imageId, url };
      }),

    // 刪除考題圖片
    deleteImage: protectedProcedure
      .input(z.object({ imageId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // TODO: 檢查權限
        await db.deleteQuestionBankImage(input.imageId);
        return { success: true };
      }),

    // 旋轉圖片
    rotateImage: protectedProcedure
      .input(z.object({
        imageId: z.number(),
        rotation: z.number(), // 0, 90, 180, 270
      }))
      .mutation(async ({ ctx, input }) => {
        await db.updateQuestionImageRotation(input.imageId, input.rotation);
        return { success: true };
      }),

    // 審核通過
    approve: protectedProcedure
      .input(z.object({
        id: z.number(),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以審核
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const question = await db.getQuestionBankById(input.id);
        if (!question) {
          throw new Error("考題不存在");
        }

        await db.updateQuestionBank(input.id, {
          status: "approved",
          reviewedBy: ctx.user.id,
          reviewedAt: new Date(),
          reviewNote: input.reviewNote,
        });

        return { success: true };
      }),

    // 駁回
    reject: protectedProcedure
      .input(z.object({
        id: z.number(),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以審核
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const question = await db.getQuestionBankById(input.id);
        if (!question) {
          throw new Error("考題不存在");
        }

        await db.updateQuestionBank(input.id, {
          status: "rejected",
          reviewedBy: ctx.user.id,
          reviewedAt: new Date(),
          reviewNote: input.reviewNote,
        });

        return { success: true };
      }),

    // 批次審核通過
    batchApprove: protectedProcedure
      .input(z.object({
        ids: z.array(z.number()),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以審核
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        // 批次審核題目
        for (const id of input.ids) {
          await db.updateQuestionBank(id, {
            status: "approved",
            reviewedBy: ctx.user.id,
            reviewedAt: new Date(),
            reviewNote: input.reviewNote,
          });
        }

        // 檢查這批題目是否都來自同一個 PDF
        const questions = await db.getQuestionsByIds(input.ids);
        if (!questions || questions.length === 0) {
          return { success: true, count: input.ids.length, examCreated: false };
        }
        const pdfIds = [...new Set(questions.map(q => q.pdfId).filter(Boolean))];
        
        // 如果所有題目都來自同一個 PDF，且這個 PDF 的所有題目都已審核，則自動創建考卷
        // 或者如果所有題目的 pdfId 都為 NULL，也嘗試創建考卷
        const allPdfIdsNull = questions.every(q => q.pdfId === null);
        
        if (pdfIds.length === 1 && pdfIds[0]) {
          const pdfId = pdfIds[0];
          
          // 檢查這個 PDF 的所有題目是否都已審核
          const allPdfQuestions = await db.getQuestionsByPdfId(pdfId);
          const allApproved = allPdfQuestions.every(q => q.status === "approved");
          
          if (allApproved && allPdfQuestions.length > 0) {
            // 獲取 PDF 資訊
            const pdf = await db.getPdfById(pdfId);
            if (pdf) {
              // 檢查是否已經存在考卷
              const existingExam = await db.getPracticeExamByPdfId(pdfId);
              
              if (!existingExam) {
                // 創建考卷
                const examData = {
                  title: pdf.title,
                  description: pdf.category || "",
                  category: pdf.category || "國文", // 修復：應該是 category
                  subject: pdf.subject, // 修復：添加 subject 欄位
                  year: pdf.year || new Date().getFullYear(),
                  duration: 60, // 預設 60 分鐘
                  totalScore: allPdfQuestions.length * 5, // 每題 5 分
                  totalQuestions: allPdfQuestions.length,
                  status: "published" as const,
                  createdBy: ctx.user.id,
                  accessType: pdf.accessType || "free" as const, // 繼承 PDF 的付費設定
                  requiredCredits: pdf.pointsRequired || 0, // 繼承 PDF 的點數要求
                };
                
                const examId = await db.createPracticeExam(examData);
                
                // 添加題目到考卷
                const questionIds = allPdfQuestions.map(q => q.id);
                await db.batchAddQuestionsToPracticeExam(examId, questionIds);
                
                console.log(`[批次審核] 自動創建考卷：${pdf.title}，共 ${allPdfQuestions.length} 題`);
                
                return { 
                  success: true, 
                  count: input.ids.length,
                  examCreated: true,
                  examId,
                  examTitle: pdf.title,
                };
              }
            }
          }
        } else if (allPdfIdsNull && questions.length > 0) {
          // 所有題目的 pdfId 都為 NULL，根據 category 創建考卷
          const categories = [...new Set(questions.map(q => q.category).filter(Boolean))];
          
          if (categories.length === 1 && categories[0]) {
            const category = categories[0];
            
            // 檢查這個 category 的所有題目是否都已審核
            const allCategoryQuestions = questions.filter(q => q.category === category);
            const allApproved = allCategoryQuestions.every(q => q.status === "approved");
            
            if (allApproved && allCategoryQuestions.length > 0) {
              // 檢查是否已經存在考卷（根據 title 判斷）
              const examTitle = category;
              
              // 創建考卷
              const examData = {
                title: examTitle,
                description: category,
                category: category,
                subject: "國文", // 預設科目
                year: new Date().getFullYear(),
                timeLimit: 60, // 預設 60 分鐘
                totalScore: allCategoryQuestions.length * 5, // 每題 5 分
                totalQuestions: allCategoryQuestions.length,
                status: "published" as const,
              };
              
              const examId = await db.createPracticeExam(examData);
              
              // 添加題目到考卷
              const questionIds = allCategoryQuestions.map(q => q.id);
              await db.batchAddQuestionsToPracticeExam(examId, questionIds);
              
              console.log(`[批次審核] 自動創建考卷（pdfId 為 NULL）：${examTitle}，共 ${allCategoryQuestions.length} 題`);
              
              return { 
                success: true, 
                count: input.ids.length,
                examCreated: true,
                examId,
                examTitle,
              };
            }
          }
        }

        return { success: true, count: input.ids.length, examCreated: false };
      }),

    // 批次駁回
    batchReject: protectedProcedure
      .input(z.object({
        ids: z.array(z.number()),
        reviewNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以審核
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        for (const id of input.ids) {
          await db.updateQuestionBank(id, {
            status: "rejected",
            reviewedBy: ctx.user.id,
            reviewedAt: new Date(),
            reviewNote: input.reviewNote,
          });
        }

        return { success: true, count: input.ids.length };
      }),

    // 批次刪除
    batchDelete: protectedProcedure
      .input(z.object({
        ids: z.array(z.number()),
      }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以批次刪除
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        for (const id of input.ids) {
          await db.deleteQuestionBank(id);
        }

        return { success: true, count: input.ids.length };
      }),

    // 批次匯入 JSON 檔案
    batchImportJson: protectedProcedure
      .input(z.object({
        jsonFiles: z.array(z.object({
          fileName: z.string(),
          content: z.string(), // JSON 內容（字串）
        })),
        category: z.string().optional(), // 類科
        year: z.number().optional(), // 年份
      }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以匯入
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const results: Array<{
          fileName: string;
          success: boolean;
          questionCount: number;
          error?: string;
        }> = [];

        let totalSuccess = 0;
        let totalFailed = 0;

        // 處理每個 JSON 檔案
        for (const file of input.jsonFiles) {
          try {
            console.log(`[批次匯入] 處理檔案: ${file.fileName}`);
            
            // 解析 JSON
            const questions = parseQuestionsFromJson(file.content);
            
            if (!questions || questions.length === 0) {
              results.push({
                fileName: file.fileName,
                success: false,
                questionCount: 0,
                error: '無法解析題目',
              });
              totalFailed++;
              continue;
            }

            // 提取標題（從檔名或 JSON 內容）
            const title = extractTitleFromJson(file.fileName, file.content);
            
            // 提取科目（從標題或檔名）
            const subjectMatch = title.match(/[一-龥]{2,}/);
            const subject = subjectMatch ? subjectMatch[0] : input.category || '未分類';

            // 儲存題目到資料庫（支援題組）
            let successCount = 0;
            let skipCount = 0;
            let groupCount = 0;
            
            // 首先處理題組：收集所有獨特的題組內容
            const groupMap = new Map<string, number>(); // stemContent -> groupId
            
            for (const q of questions) {
              if (q.isGroupQuestion && q.groupStemContent) {
                // 檢查是否已經創建過這個題組
                if (!groupMap.has(q.groupStemContent)) {
                  // 檢查資料庫中是否已存在
                  const existingGroup = await db.findQuestionGroupByStemContent(q.groupStemContent);
                  
                  if (existingGroup) {
                    console.log(`[題組處理] 題組已存在，使用現有 ID: ${existingGroup.id}`);
                    groupMap.set(q.groupStemContent, existingGroup.id);
                  } else {
                    // 創建新題組
                    // 注意：這裡需要 categoryId 和 subjectId，我們使用預設值
                    const groupId = await db.createQuestionGroup({
                      categoryId: 1, // 預設類別 ID（可以從輸入中獲取）
                      subjectId: 1, // 預設科目 ID（可以從輸入中獲取）
                      year: input.year,
                      stemContent: q.groupStemContent,
                      stemImages: [],
                    });
                    
                    console.log(`[題組處理] 創建新題組 ID: ${groupId}`);
                    groupMap.set(q.groupStemContent, groupId);
                    groupCount++;
                  }
                }
              }
            }
            
            // 然後儲存所有題目
            for (const q of questions) {
              try {
                // 檢查是否已存在（根據題目內容）
                const existing = await db.findQuestionByContent(q.content);
                if (existing) {
                  console.log(`[批次匯入] 題目已存在，跳過: ${q.content.substring(0, 50)}...`);
                  skipCount++;
                  continue;
                }

                // 準備題目資料
                const questionData = {
                  question: q.content,
                  type: q.type || 'multiple_choice',
                  options: {
                    A: q.optionA || '',
                    B: q.optionB || '',
                    C: q.optionC || '',
                    D: q.optionD || '',
                    E: q.optionE || '',
                  },
                  correctAnswer: '', // JSON 中可能沒有答案
                  explanation: q.explanation || q.questionAnalysis || '',
                  category: subject,
                  tags: q.keyPoints ? [q.keyPoints] : [],
                  difficulty: 'medium' as const,
                  createdBy: ctx.user.id,
                  groupId: undefined as number | undefined,
                  subQuestionNumber: undefined as number | undefined,
                };
                
                // 如果是題組題目，添加題組資訊
                if (q.isGroupQuestion && q.groupStemContent) {
                  questionData.groupId = groupMap.get(q.groupStemContent);
                  questionData.subQuestionNumber = q.subQuestionNumber;
                  console.log(`[批次匯入] 題目 ${q.questionNumber} 屬於題組 ${questionData.groupId}，小題編號: ${questionData.subQuestionNumber}`);
                }
                
                // 儲存題目
                await db.saveQuestionToBankWithGroup(questionData);
                
                successCount++;
              } catch (error: any) {
                console.error(`[批次匯入] 儲存題目失敗:`, error.message);
              }
            }
            
            console.log(`[批次匯入] 題組統計：創建 ${groupCount} 個題組`);

            results.push({
              fileName: file.fileName,
              success: true,
              questionCount: successCount,
            });
            
            totalSuccess++;
            console.log(`[批次匯入] 檔案 ${file.fileName} 處理完成：成功 ${successCount} 題，跳過 ${skipCount} 題`);
            
          } catch (error: any) {
            console.error(`[批次匯入] 處理檔案 ${file.fileName} 失敗:`, error);
            results.push({
              fileName: file.fileName,
              success: false,
              questionCount: 0,
              error: error.message,
            });
            totalFailed++;
          }
        }

        return {
          success: true,
          totalFiles: input.jsonFiles.length,
          totalSuccess,
          totalFailed,
          results,
        };
      }),

    // 批次設定扣點
    batchUpdateAccessType: protectedProcedure
      .input(z.object({
        pdfIds: z.array(z.number()),
        accessType: z.enum(["free", "paid", "class_only"]),
        requiredCredits: z.number().min(0),
      }))
      .mutation(async ({ ctx, input }) => {
        const { pdfIds, accessType, requiredCredits } = input;
        
        // 更新所有選中 PDF 中的題目
        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }
        
        let totalUpdated = 0;
        const failedPdfs: number[] = [];
        
        for (const pdfId of pdfIds) {
          // 使用原生 SQL 更新 question_bank 表中的所有題目
          const result = await database.execute(
            sql`UPDATE question_bank SET access_type = ${accessType}, points_required = ${requiredCredits} WHERE pdfId = ${pdfId}`
          );
          
          const affectedRows = result.rowsAffected || 0;
          totalUpdated += affectedRows;
          
          if (affectedRows === 0) {
            failedPdfs.push(pdfId);
          }
        }
        
        // 即使沒有更新任何題目，也返回成功（允許為尚未拆解的 PDF 設定扣點）
        let message = `已更新 ${totalUpdated} 道題目的訪問設定`;
        if (failedPdfs.length > 0) {
          if (totalUpdated === 0) {
            message = `已設定扣點規則，但選中的 ${failedPdfs.length} 個 PDF 尚未拆解成題目`;
          } else {
            message += `（${failedPdfs.length} 個 PDF 尚未拆解成題目）`;
          }
        }
        
        return {
          success: true,
          count: totalUpdated,
          message,
        };
      }),
  }),

  // 問題意見回饋
  feedback: router({
    // 創建回饋
    create: protectedProcedure
      .input(
        z.object({
          type: z.enum(["bug", "feature_request", "ui_ux", "other"]),
          title: z.string().min(1),
          description: z.string().min(1),
          screenshotUrl: z.string().optional(),
          screenshotKey: z.string().optional(),
          pageUrl: z.string().optional(),
          browserInfo: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const feedbackId = await db.createFeedback({
          userId: ctx.user.id,
          type: input.type,
          title: input.title,
          description: input.description,
          screenshotUrl: input.screenshotUrl || null,
          screenshotKey: input.screenshotKey || null,
          pageUrl: input.pageUrl || null,
          browserInfo: input.browserInfo || null,
          status: "pending",
        });

        console.log(`[feedback.create] Created feedback: ${feedbackId}`);

        return {
          success: true,
          feedbackId,
        };
      }),

    // 獲取回饋列表
    list: protectedProcedure
      .input(
        z.object({
          status: z.enum(["pending", "in_progress", "completed", "ignored"]).optional(),
          type: z.enum(["bug", "feature_request", "ui_ux", "other"]).optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 只有管理員可以查看所有回饋
        const filters: any = {};
        if (ctx.user.role !== "admin") {
          filters.userId = ctx.user.id;
        }
        if (input.status) {
          filters.status = input.status;
        }
        if (input.type) {
          filters.type = input.type;
        }

        const feedbackList = await db.listFeedback(filters);

        return feedbackList;
      }),

    // 獲取回饋統計
    stats: protectedProcedure.query(async ({ ctx }) => {
      // 只有管理員可以查看統計
      if (ctx.user.role !== "admin") {
        throw new Error("僅限管理員使用");
      }

      return await db.getFeedbackStats();
    }),

    // 更新回饋狀態
    updateStatus: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(["pending", "in_progress", "completed", "ignored"]),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以更新狀態
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        await db.updateFeedbackStatus(input.id, input.status);

        return { success: true };
      }),

    // 管理員回覆回饋
    adminReply: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          reply: z.string().min(1),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以回覆
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        await db.updateFeedback(input.id, {
          adminReply: input.reply,
          repliedBy: ctx.user.id,
          repliedAt: new Date(),
        });

        return { success: true };
      }),

    // 刪除回饋
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以刪除
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        await db.deleteFeedback(input.id);

        return { success: true };
      }),

    // 批次刪除回饋
    batchDelete: protectedProcedure
      .input(z.object({ ids: z.array(z.number()) }))
      .mutation(async ({ ctx, input }) => {
        // 只有管理員可以批次刪除
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        await db.batchDeleteFeedback(input.ids);

        return { success: true, count: input.ids.length };
      }),

    // 匯出回饋（Markdown 格式）
    exportMarkdown: protectedProcedure
      .input(z.object({ ids: z.array(z.number()) }))
      .query(async ({ ctx, input }) => {
        // 只有管理員可以匯出
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const feedbackList = await db.listFeedback({});
        const selectedFeedback = feedbackList.filter((f) => input.ids.includes(f.id));

        // 生成 Markdown 內容
        let markdown = `# 問題意見回饋報告\n\n`;
        markdown += `匯出時間：${new Date().toLocaleString("zh-TW")}\n\n`;
        markdown += `總計：${selectedFeedback.length} 筆回饋\n\n`;
        markdown += `---\n\n`;

        for (const f of selectedFeedback) {
          markdown += `## ${f.title}\n\n`;
          markdown += `- **類型**：${f.type}\n`;
          markdown += `- **狀態**：${f.status}\n`;
          markdown += `- **提交時間**：${f.createdAt}\n`;
          if (f.pageUrl) {
            markdown += `- **頁面 URL**：${f.pageUrl}\n`;
          }
          markdown += `\n### 問題描述\n\n${f.description}\n\n`;
          if (f.screenshotUrl) {
            markdown += `### 截圖\n\n![Screenshot](${f.screenshotUrl})\n\n`;
          }
          if (f.adminReply) {
            markdown += `### 管理員回覆\n\n${f.adminReply}\n\n`;
          }
          markdown += `---\n\n`;
        }

        return {
          success: true,
          markdown,
          filename: `feedback-export-${Date.now()}.md`,
        };
      }),

    // 匯出回饋（JSON 格式）
    exportJson: protectedProcedure
      .input(z.object({ ids: z.array(z.number()) }))
      .query(async ({ ctx, input }) => {
        // 只有管理員可以匯出
        if (ctx.user.role !== "admin") {
          throw new Error("僅限管理員使用");
        }

        const feedbackList = await db.listFeedback({});
        const selectedFeedback = feedbackList.filter((f) => input.ids.includes(f.id));

        return {
          success: true,
          data: selectedFeedback,
          filename: `feedback-export-${Date.now()}.json`,
        };
      }),
  }),

  // 儲存管理
  storage: router({
    // OCR 辨識圖片文字
    ocrImage: protectedProcedure
      .input(
        z.object({
          imageUrl: z.string(), // S3 圖片 URL
        })
      )
      .mutation(async ({ input }) => {
        const result = await invokeLLM({
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: { url: input.imageUrl, detail: "high" },
                },
                {
                  type: "text",
                  text: `請辨識這張圖片中的所有文字，並完整輸出。要求：
1. 完整保留所有文字，包括數字、符號、標點
2. 保留原始排版結構（換行、段落）
3. 數學公式用 LaTeX 格式表示（用 $...$ 包裹行內公式，$$...$$ 包裹獨立公式）
4. 如果有表格，用 Markdown 表格格式輸出
5. 不要加任何解釋或說明，只輸出辨識到的文字內容`,
                },
              ],
            },
          ],
        });
        const text = result.choices[0]?.message?.content ?? '';
        return { text };
      }),
    // 上傳圖片
    uploadImage: protectedProcedure
      .input(
        z.object({
          filename: z.string(),
          contentType: z.string(),
          base64Data: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 扣除 1 點
        const deductSuccess = await db.deductUserCredits(
          ctx.user.id,
          1,
          'image_upload',
          '上傳圖片問問題'
        );
        
        if (!deductSuccess) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "點數不足，無法上傳圖片",
          });
        }
        
        // 將 base64 轉換為 Buffer
        const buffer = Buffer.from(input.base64Data, "base64");

        // 生成隨機檔名，防止覆蓋
        const randomSuffix = Math.random().toString(36).substring(2, 15);
        const ext = input.filename.split(".").pop();
        const fileKey = `question-images/${ctx.user.id}/${Date.now()}-${randomSuffix}.${ext}`;

        // 上傳到 S3
        const { storagePut } = await import("./storage");
        const { url } = await storagePut(fileKey, buffer, input.contentType);

        console.log(`[storage.uploadImage] Uploaded image: ${url}`);

        return {
          success: true,
          url: url,
          fileKey: fileKey,
        };
      }),
  }),

  // ==================== 公告欄系統 ====================
  announcement: announcementRouter,

  // ==================== 智能考情（行事曆）====================
  calendar: calendarRouter,
  
  // ==================== Banner 廣告系統 ====================
  banner: bannerRouter,
  
  // ==================== 爬蟲系統 ====================
  crawler: crawlerRouter,
  
  // ==================== AI 智能推薦系統 ====================
  recommendation: recommendationRouter,
  
  // ==================== 考古題下載系統 ====================
  examDownloader: examDownloaderRouter,
  
  // ==================== 練習考試系統 ====================
  practiceExams: router({
    // 獲取練習考卷列表
    list: publicProcedure
      .input(
        z
          .object({
            status: z.enum(["draft", "published", "archived"]).optional(),
            category: z.string().optional(),
            subject: z.string().optional(),
            year: z.number().optional(),
          })
          .optional()
      )
      .query(async ({ input, ctx }) => {
        const exams = await db.getPracticeExams(input);
        
        // 如果用戶已登入，檢查購買記錄並調整 accessType
        if (ctx.user) {
          const userId = ctx.user.id;
          
          // 獲取用戶已購買的考卷 ID
          const database = await getDb();
          if (database) {
            const purchasedExams = await database
              .select({ practiceExamId: examPurchases.practiceExamId })
              .from(examPurchases)
              .where(eq(examPurchases.userId, userId));
            
            const purchasedExamIds = new Set(purchasedExams.map(p => p.practiceExamId));
            
            // 添加 isPurchased 和 originalAccessType 字段，但不改變 accessType
            return exams.map(exam => {
              const isPurchased = purchasedExamIds.has(exam.id);
              return { 
                ...exam, 
                isPurchased,
                originalAccessType: exam.accessType // 保留原始的 accessType
              };
            });
          }
        }
        
        return exams;
      }),

    // 獲取練習考卷詳情
    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return await db.getPracticeExamById(input.id);
      }),

    // 獲取練習考卷的題目列表
    getQuestions: publicProcedure
      .input(z.object({ practiceExamId: z.number() }))
      .query(async ({ input }) => {
        return await db.getPracticeExamQuestions(input.practiceExamId);
      }),

    // 創建練習考卷（管理員）
    create: protectedProcedure
      .input(
        z.object({
          title: z.string(),
          description: z.string().optional(),
          category: z.string().optional(),
          subject: z.string().optional(),
          year: z.number().optional(),
          difficulty: z.enum(["easy", "medium", "hard"]).optional(),
          timeLimit: z.number().optional(),
          totalScore: z.number().optional(),
          status: z.enum(["draft", "published", "archived"]).optional(),
          accessType: z.enum(["free", "paid", "class_only"]).optional(),
          requiredCredits: z.number().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 只有管理員和教務可以創建考卷
        if (ctx.user.role !== "admin" && ctx.user.role !== "academic_affairs") {
          throw new Error("僅限管理員和教務使用");
        }

        const examId = await db.createPracticeExam(input);
        return { success: true, examId };
      }),

    // 更新練習考卷（管理員）
    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          title: z.string().optional(),
          description: z.string().optional(),
          category: z.string().optional(),
          subject: z.string().optional(),
          year: z.number().optional(),
          difficulty: z.enum(["easy", "medium", "hard"]).optional(),
          timeLimit: z.number().optional(),
          totalScore: z.number().optional(),
          status: z.enum(["draft", "published", "archived"]).optional(),
          accessType: z.enum(["free", "paid", "class_only"]).optional(),
          requiredCredits: z.number().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "academic_affairs") {
          throw new Error("僅限管理員和教務使用");
        }

        const { id, ...data } = input;
        const exam = await db.updatePracticeExam(id, data);
        return { success: true, exam };
      }),

    // 刪除練習考卷（管理員）
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "academic_affairs") {
          throw new Error("僅限管理員和教務使用");
        }

        await db.deletePracticeExam(input.id);
        return { success: true };
      }),

    // 發布練習考卷（管理員）
    publish: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "academic_affairs") {
          throw new Error("僅限管理員和教務使用");
        }

        const exam = await db.publishPracticeExam(input.id);
        return { success: true, exam };
      }),

    // 添加題目到練習考卷（管理員）
    addQuestion: protectedProcedure
      .input(
        z.object({
          practiceExamId: z.number(),
          questionId: z.number(),
          questionNumber: z.number(),
          score: z.number().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "academic_affairs") {
          throw new Error("僅限管理員和教務使用");
        }

        const id = await db.addQuestionToPracticeExam(input);
        return { success: true, id };
      }),

    // 批量添加題目到練習考卷（管理員）
    batchAddQuestions: protectedProcedure
      .input(
        z.object({
          practiceExamId: z.number(),
          questionIds: z.array(z.number()),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "academic_affairs") {
          throw new Error("僅限管理員和教務使用");
        }

        await db.batchAddQuestionsToPracticeExam(
          input.practiceExamId,
          input.questionIds
        );
        return { success: true };
      }),

    // 從練習考卷中移除題目（管理員）
    removeQuestion: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== "admin" && ctx.user.role !== "academic_affairs") {
          throw new Error("僅限管理員和教務使用");
        }

        await db.removeQuestionFromPracticeExam(input.id);
        return { success: true };
      }),

    // 開始練習（創建練習記錄）
    start: protectedProcedure
      .input(
        z.object({
          practiceExamId: z.number(),
          totalScore: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const recordId = await db.startPracticeRecord({
          userId: ctx.user.id,
          practiceExamId: input.practiceExamId,
          totalScore: input.totalScore,
        });
        return { success: true, recordId };
      }),

    // 提交練習（計算分數）
    submit: protectedProcedure
      .input(
        z.object({
          recordId: z.number(),
          answers: z.array(
            z.object({
              questionId: z.number(),
              userAnswer: z.string(),
              timeSpent: z.number().optional(),
            })
          ),
        })
      )
      .mutation(async ({ input }) => {
        const result = await db.submitPracticeRecord(
          input.recordId,
          input.answers
        );
        return { success: true, result };
      }),

    // 獲取我的練習記錄
    getMyRecords: protectedProcedure.query(async ({ ctx }) => {
      return await db.getUserPracticeRecords(ctx.user.id);
    }),

    // 獲取練習記錄詳情
    getRecordById: protectedProcedure
      .input(z.object({ recordId: z.number() }))
      .query(async ({ input }) => {
        return await db.getPracticeRecordById(input.recordId);
      }),

    // 獲取練習統計數據
    getStatistics: protectedProcedure.query(async ({ ctx }) => {
      return await db.getPracticeStatistics(ctx.user.id);
    }),

    // 即時提交單題答案（支援標記功能）
    submitAnswer: protectedProcedure
      .input(
        z.object({
          practiceRecordId: z.number(),
          questionId: z.number(),
          userAnswer: z.string(),
          isMarked: z.boolean(),
        })
      )
      .mutation(async ({ input }) => {
        const answerId = await db.submitPracticeAnswer(input);
        return { success: true, answerId };
      }),

    // 完成考試（計算分數）
    complete: protectedProcedure
      .input(z.object({ recordId: z.number() }))
      .mutation(async ({ input }) => {
        const result = await db.completePracticeRecord(input.recordId);
        return { success: true, result };
      }),

    // 獲取練習記錄的答案列表
    getAnswers: protectedProcedure
      .input(z.object({ recordId: z.number() }))
      .query(async ({ input }) => {
        return await db.getPracticeAnswers(input.recordId);
      }),

    // 檢查是否已購買考卷
    checkPurchase: protectedProcedure
      .input(z.object({ practiceExamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const database = await getDb();
        if (!database) {
          throw new Error("Database not available");
        }

        // 查詢是否已購買
        const [purchase] = await database
          .select()
          .from(examPurchases)
          .where(
            and(
              eq(examPurchases.userId, ctx.user.id),
              eq(examPurchases.practiceExamId, input.practiceExamId)
            )
          )
          .limit(1);

        return { hasPurchased: !!purchase };
      }),

    // 獲取當前用戶已購買的考卷 ID 列表
    myPurchases: protectedProcedure
      .query(async ({ ctx }) => {
        const database = await getDb();
        if (!database) {
          throw new Error("Database not available");
        }

        const purchases = await database
          .select({
            id: examPurchases.id,
            practiceExamId: examPurchases.practiceExamId,
            pointsSpent: examPurchases.pointsSpent,
            purchasedAt: examPurchases.purchasedAt,
            examTitle: practiceExams.title,
            examCategory: practiceExams.category,
            examSubject: practiceExams.subject,
            examYear: practiceExams.year,
          })
          .from(examPurchases)
          .leftJoin(practiceExams, eq(examPurchases.practiceExamId, practiceExams.id))
          .where(eq(examPurchases.userId, ctx.user.id))
          .orderBy(desc(examPurchases.purchasedAt));

        return purchases;
      }),

    // 購買考卷（扣點）
    purchaseExam: protectedProcedure
      .input(z.object({ practiceExamId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const database = await getDb();
        if (!database) {
          throw new Error("Database not available");
        }

        // 獲取考卷資訊
        const [exam] = await database
          .select()
          .from(practiceExams)
          .where(eq(practiceExams.id, input.practiceExamId))
          .limit(1);

        if (!exam) {
          throw new Error("考卷不存在");
        }

        // 檢查是否已購買
        const [existingPurchase] = await database
          .select()
          .from(examPurchases)
          .where(
            and(
              eq(examPurchases.userId, ctx.user.id),
              eq(examPurchases.practiceExamId, input.practiceExamId)
            )
          )
          .limit(1);

        if (existingPurchase) {
          // 已購買過，直接返回成功
          const [userPoints] = await database
            .select()
            .from(users)
            .where(eq(users.id, ctx.user.id))
            .limit(1);
          
          const totalCredits = (userPoints?.credits || 0) + (userPoints?.permanentCredits || 0);
          
          return { 
            success: true, 
            alreadyPurchased: true,
            remainingCredits: totalCredits
          };
        }

        // 檢查訪問類型
        if (exam.accessType === 'free') {
          throw new Error("這是免費考卷，不需要購買");
        }

        if (exam.accessType === 'class_only' && ctx.user.studentType !== 'class_student') {
          throw new Error("這是班內生專屬考卷，只有班內生可以存取");
        }

        const requiredCredits = exam.requiredCredits || 0;

        // 獲取用戶點數
        const [userPoints] = await database
          .select()
          .from(users)
          .where(eq(users.id, ctx.user.id))
          .limit(1);

        if (!userPoints) {
          throw new Error("用戶不存在");
        }

        const totalCredits = (userPoints.credits || 0) + (userPoints.permanentCredits || 0);

        if (totalCredits < requiredCredits) {
          throw new Error(`點數不足，需要 ${requiredCredits} 點，您當前有 ${totalCredits} 點`);
        }

        // 扣點（優先扣除每日點數，再扣除永久點數）
        let remainingDeduction = requiredCredits;
        let newDailyCredits = userPoints.credits || 0;
        let newPermanentCredits = userPoints.permanentCredits || 0;

        if (newDailyCredits >= remainingDeduction) {
          newDailyCredits -= remainingDeduction;
        } else {
          remainingDeduction -= newDailyCredits;
          newDailyCredits = 0;
          newPermanentCredits -= remainingDeduction;
        }

        // 更新用戶點數
        await database
          .update(users)
          .set({
            credits: newDailyCredits,
            permanentCredits: newPermanentCredits,
          })
          .where(eq(users.id, ctx.user.id));

        // 記錄購買
        await database.insert(examPurchases).values({
          userId: ctx.user.id,
          practiceExamId: input.practiceExamId,
          pointsSpent: requiredCredits,
        });

        // 記錄點數交易
        await database.insert(pointTransactions).values({
          userId: ctx.user.id,
          amount: -requiredCredits,
          type: 'exam_purchase',
          description: `購買考卷：${exam.title}`,
          relatedId: input.practiceExamId,
        });

        return { 
          success: true, 
          remainingCredits: newDailyCredits + newPermanentCredits 
        };
      }),
  }),

  // ==================== 錯題本系統 ====================
  wrongQuestions: router({
    // 記錄錯題（自動呼叫，不對外暴露）
    record: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
          practiceRecordId: z.number().optional(),
          userAnswer: z.string(),
          correctAnswer: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const id = await db.recordWrongQuestion({
          userId: ctx.user.id,
          ...input,
        });
        return { success: true, id };
      }),

    // 查詢錯題列表
    list: protectedProcedure
      .input(
        z
          .object({
            status: z.enum(["active", "archived"]).optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        return await db.getWrongQuestions(ctx.user.id, input?.status);
      }),

    // 標記為已學會（移到封存區）
    markAsLearned: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await db.markWrongQuestionAsLearned(input.id, ctx.user.id);
        return { success: true };
      }),

    // 刪除錯題
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await db.deleteWrongQuestion(input.id, ctx.user.id);
        return { success: true };
      }),

    // 獲取錯題統計
    getStats: protectedProcedure.query(async ({ ctx }) => {
      return await db.getWrongQuestionStats(ctx.user.id);
    }),
    // 批次刪除錯題
    batchDelete: protectedProcedure
      .input(z.object({ ids: z.array(z.number()) }))
      .mutation(async ({ ctx, input }) => {
        await db.batchDeleteWrongQuestions(input.ids, ctx.user.id);
        return { success: true };
      }),
    // 清除所有錯題
    clearAll: protectedProcedure
      .mutation(async ({ ctx }) => {
        await db.clearAllWrongQuestions(ctx.user.id);
        return { success: true };
      }),
  }),

  // ==================== 研究所考古題 ====================
  graduateExam: router({
    // 獲取學校列表
    getSchools: publicProcedure
      .input(
        z.object({
          examType: z.enum(["master", "transfer"]).optional(),
          searchKeyword: z.string().optional(),
          limit: z.number().optional(),
          offset: z.number().optional(),
        })
      )
      .query(async ({ input }) => {
        return await db.getGraduateSchools(input);
      }),

    // 獲取學校詳情
    getSchoolById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return await db.getGraduateSchoolById(input.id);
      }),

    // 獲取考古題列表
    getExams: publicProcedure
      .input(
        z.object({
          schoolId: z.number().optional(),
          year: z.number().optional(),
          department: z.string().optional(),
          subject: z.string().optional(),
          limit: z.number().optional(),
          offset: z.number().optional(),
        })
      )
      .query(async ({ input }) => {
        return await db.getGraduateExams(input);
      }),

    // 獲取統計資訊
    getStats: publicProcedure.query(async () => {
      return await db.getGraduateExamStats();
    }),

    // 導入台大考古題數據
    importNTUExams: protectedProcedure
      .input(
        z.object({
          exams: z.array(
            z.object({
              year: z.string(),
              department: z.string(),
              subject: z.string(),
              pdfUrl: z.string().nullable(),
            })
          ),
        })
      )
      .mutation(async ({ input }) => {
        return await db.importNTUExams(input.exams);
      }),

    // 爬取學校考古題網站的 PDF 連結
    fetchPdfLinks: adminProcedure
      .input(
        z.object({
          url: z.string().url(),
          schoolName: z.string(),
        })
      )
      .mutation(async ({ input }) => {
        return await db.fetchPdfLinksFromUrl(input.url, input.schoolName);
      }),

    // 獲取快取的 PDF 連結
    getCachedPdfLinks: publicProcedure
      .input(
        z.object({
          schoolId: z.number(),
        })
      )
      .query(async ({ input }) => {
        return await db.getCachedPdfLinks(input.schoolId);
      }),

    // 儲存 PDF 連結到快取
    savePdfLinksCache: adminProcedure
      .input(
        z.object({
          schoolId: z.number(),
          links: z.array(
            z.object({
              title: z.string(),
              url: z.string(),
            })
          ),
          isManuallyEdited: z.boolean().optional(),
        })
      )
      .mutation(async ({ input }) => {
        return await db.savePdfLinksCache(
          input.schoolId,
          input.links,
          input.isManuallyEdited || false
        );
      }),

    // 添加收藏學校
    addFavorite: protectedProcedure
      .input(
        z.object({
          schoolId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        return await db.addGraduateSchoolFavorite(ctx.user.id, input.schoolId);
      }),

    // 移除收藏學校
    removeFavorite: protectedProcedure
      .input(
        z.object({
          schoolId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        return await db.removeGraduateSchoolFavorite(ctx.user.id, input.schoolId);
      }),

    // 獲取用戶的收藏學校列表
    getFavorites: protectedProcedure.query(async ({ ctx }) => {
      return await db.getGraduateSchoolFavorites(ctx.user.id);
    }),

    // 批次爬取所有學校的 PDF 連結
    batchFetchAllSchools: adminProcedure
      .input(
        z.object({
          examType: z.enum(["master", "transfer"]).optional(),
        })
      )
      .mutation(async ({ input }) => {
        // 獲取所有學校
        const schools = await db.getGraduateSchools({
          examType: input.examType,
        });

        const results: Array<{
          schoolName: string;
          success: boolean;
          total: number;
          links: Array<{ title: string; url: string }>;
          error?: string;
        }> = [];

        // 依序爬取每個學校
        for (const school of schools) {
          try {
            const result = await db.fetchPdfLinksFromUrl(school.websiteUrl, school.schoolName);
            results.push({
              schoolName: school.schoolName,
              success: result.success,
              total: result.total,
              links: result.links,
              error: result.error,
            });
          } catch (error) {
            results.push({
              schoolName: school.schoolName,
              success: false,
              total: 0,
              links: [],
              error: error instanceof Error ? error.message : '未知錯誤',
            });
          }
        }

        return {
          totalSchools: schools.length,
          results,
        };
      }),
  }),

  // ==================== 高點考古題 ====================
  gaodianExam: router({
    // 解析高點公職考古題 HTML
    parsePublicHtml: publicProcedure
      .input(
        z.object({
          html: z.string(),
          format: z.enum(['simple', 'with_filenames']).optional(),
        })
      )
      .mutation(async ({ input }) => {
        const { parseGaodianPublicHtml, generateIdmTxt, generateIdmTxtWithFilenames } = await import('./gaodian-html-parser');
        
        const exams = parseGaodianPublicHtml(input.html);
        const txtContent = input.format === 'with_filenames' 
          ? generateIdmTxtWithFilenames(exams)
          : generateIdmTxt(exams);
        
        return {
          success: true,
          exams,
          txtContent,
          total: exams.length,
        };
      }),

    // 解析高點研究所考古題 HTML
    parseGraduateHtml: publicProcedure
      .input(
        z.object({
          html: z.string(),
          format: z.enum(['simple', 'with_filenames']).optional(),
        })
      )
      .mutation(async ({ input }) => {
        const { parseGaodianGraduateHtml, generateIdmTxt, generateIdmTxtWithFilenames } = await import('./gaodian-html-parser');
        
        const exams = parseGaodianGraduateHtml(input.html);
        const txtContent = input.format === 'with_filenames'
          ? generateIdmTxtWithFilenames(exams)
          : generateIdmTxt(exams);
        
        return {
          success: true,
          exams,
          txtContent,
          total: exams.length,
        };
      }),
  }),

  // Google Drive 整合
  googleDrive: router({
    // 取得 OAuth 授權 URL
    getAuthUrl: protectedProcedure.query(() => {
      return { url: getAuthUrl() };
    }),

    // OAuth 回調處理（從前端傳遞 code）
    handleCallback: protectedProcedure
      .input(z.object({ code: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const tokens = await getTokenFromCode(input.code);
        
        // TODO: 儲存 tokens 到資料庫（目前暫時返回）
        return {
          success: true,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        };
      }),

    // 列出資料夾
    listFolders: protectedProcedure
      .input(z.object({ accessToken: z.string() }))
      .query(async ({ input }) => {
        const folders = await listFolders(input.accessToken);
        return { folders };
      }),

    // 列出資料夾中的 PDF 檔案
    listPdfFiles: protectedProcedure
      .input(z.object({
        accessToken: z.string(),
        folderId: z.string(),
      }))
      .query(async ({ input }) => {
        const files = await listPdfFiles(input.accessToken, input.folderId);
        return { files };
      }),

    // 立即執行同步（下載並處理 PDF）
    syncNow: protectedProcedure
      .input(z.object({
        accessToken: z.string(),
        folderId: z.string(),
        category: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        
        // 列出所有 PDF 檔案
        const files = await listPdfFiles(input.accessToken, input.folderId);
        
        const results = [];
        let successCount = 0;
        let errorCount = 0;
        
        // 並行處理（每次 10 個）
        const BATCH_SIZE = 10;
        for (let i = 0; i < files.length; i += BATCH_SIZE) {
          const batch = files.slice(i, i + BATCH_SIZE);
          
          await Promise.all(batch.map(async (file: any) => {
            try {
              // 下載檔案
              const fileBuffer = await downloadFile(input.accessToken, file.id);
              const base64Buffer = fileBuffer.toString('base64');
              
              // 上傳並處理
              await uploadPdfHandler({
                title: file.name.replace('.pdf', ''),
                pdfType: 'exam',
                hasQuestions: true,
                source: 'manual_upload_exam',
                category: input.category || 'exam',
                fileName: file.name,
                fileUrl: '',
                fileKey: `google-drive-sync/${Date.now()}-${file.name}`,
                fileSize: parseInt(file.size || '0'),
                fileBuffer: base64Buffer,
                keepOriginalPdf: true,
                autoExtractInfo: true,
              });
              
              results.push({
                fileName: file.name,
                status: 'success',
              });
              successCount++;
            } catch (error: any) {
              results.push({
                fileName: file.name,
                status: 'failed',
                error: error.message,
              });
              errorCount++;
            }
          }));
        }
        
        return {
          success: true,
          total: files.length,
          successCount,
          errorCount,
          results,
        };
      }),
  }),
  
  // ==================== 知識庫雲端上傳系統 ====================
  cloudKnowledgeBase: router({
    // 生成 API 金鑰
    generateApiKey: protectedProcedure
      .mutation(async ({ ctx }) => {
        const userId = ctx.user.id;
        
        // 檢查是否已有 API 金鑰
        const existing = await db.getCloudKnowledgeBaseConfig(userId);
        if (existing) {
          // 停用舊金鑰
          await db.updateCloudKnowledgeBaseConfig(existing.id, { isActive: 0 });
        }
        
        // 生成新金鑰（使用 crypto.randomBytes）
        const { randomBytes } = await import('crypto');
        const apiKey = randomBytes(32).toString('hex');
        
        // 儲存到資料庫
        const configId = await db.createCloudKnowledgeBaseConfig({
          userId,
          apiKey,
          isActive: 1,
          totalUploads: 0,
          totalChunks: 0,
        });
        
        return {
          success: true,
          apiKey,
          configId,
        };
      }),
    
    // 獲取當前 API 金鑰設定
    getConfig: protectedProcedure
      .query(async ({ ctx }) => {
        const config = await db.getCloudKnowledgeBaseConfig(ctx.user.id);
        return { config };
      }),
    
    // 上傳 chunks（公開 API，需驗證金鑰）
    uploadChunks: publicProcedure
      .input(z.object({
        apiKey: z.string(),
        documentId: z.string().optional(),
        documentTitle: z.string().optional(),
        documentType: z.string().optional(),
        embeddingModel: z.string().optional(),
        chunks: z.array(z.object({
          text: z.string(),
          embedding: z.array(z.number()).optional(), // 支援空陣列，後端自動生成
          index: z.number().optional(),
          metadata: z.any().optional(),
        })),
      }))
      .mutation(async ({ input }) => {
        // 驗證 API 金鑰
        const config = await db.getCloudKnowledgeBaseConfigByApiKey(input.apiKey);
        if (!config || config.isActive !== 1) {
          throw new Error('Invalid or inactive API key');
        }
        
        const userId = config.userId;
        const uploadBatchId = crypto.randomBytes(16).toString('hex');
        
        // 批次插入 chunks
        const insertedChunks = [];
        const { generateEmbedding } = await import('./embeddingHelper');
        
        for (let i = 0; i < input.chunks.length; i++) {
          const chunk = input.chunks[i];
          const chunkHash = crypto
            .createHash('sha256')
            .update(chunk.text)
            .digest('hex');
          
          // 如果沒有提供 embedding，則自動生成
          let embedding = chunk.embedding;
          if (!embedding || embedding.length === 0) {
            console.log(`[Upload] Generating embedding for chunk ${i}...`);
            embedding = await generateEmbedding(chunk.text);
          }
          
          const chunkId = await db.createKnowledgeChunk({
            userId,
            documentId: input.documentId || null,
            documentTitle: input.documentTitle || null,
            documentType: input.documentType || null,
            chunkText: chunk.text,
            chunkIndex: chunk.index ?? i,
            chunkHash,
            embedding: JSON.stringify(embedding),
            embeddingModel: input.embeddingModel || 'text-embedding-3-small',
            metadata: chunk.metadata ? JSON.stringify(chunk.metadata) : null,
            uploadBatchId,
          });
          
          insertedChunks.push(chunkId);
        }
        
        // 記錄上傳歷史
        await db.createKnowledgeUploadHistory({
          userId,
          uploadBatchId,
          documentId: input.documentId || null,
          documentTitle: input.documentTitle || null,
          chunksCount: input.chunks.length,
          totalSize: JSON.stringify(input.chunks).length,
          status: 'success',
        });
        
        // 更新統計資訊
        await db.updateCloudKnowledgeBaseConfig(config.id, {
          totalUploads: config.totalUploads + 1,
          totalChunks: config.totalChunks + input.chunks.length,
          lastUsedAt: new Date(),
        });
        
        return {
          success: true,
          uploadBatchId,
          chunksInserted: insertedChunks.length,
        };
      }),
    
    // 獲取上傳歷史
    getUploadHistory: protectedProcedure
      .input(z.object({
        limit: z.number().optional().default(20),
        offset: z.number().optional().default(0),
      }))
      .query(async ({ ctx, input }) => {
        const history = await db.getKnowledgeUploadHistory(ctx.user.id, input.limit, input.offset);
        return { history };
      }),
    
    // 獲取文檔列表（支援分類篩選）
    listDocuments: protectedProcedure
      .input(z.object({
        categoryId: z.number().optional(),
      }).optional())
      .query(async ({ ctx, input }) => {
        // 從 knowledge_upload_history 取得文檔列表
        const historyDocsRaw = await db.getKnowledgeUploadHistoryByUserId(ctx.user.id, input?.categoryId);
        
        // 預先載入所有分類，建立分類 ID -> 顯示名稱的映射
        const allCategoriesRaw = await db.getActivePdfCategories();
        const categoryMap = new Map<number, string>();
        for (const cat of allCategoriesRaw) {
          categoryMap.set(cat.id, cat.displayName || cat.name);
        }
        
        // 動態計算實際 chunks 數量（避免儲存的 chunksCount 不準確），並加入 category 顯示名稱
        const historyDocs = await Promise.all(historyDocsRaw.map(async (doc: any) => {
          try {
            const chunksCount = await db.countKnowledgeChunksByDocumentId(ctx.user.id, doc.documentId);
            const categoryDisplayName = doc.categoryId ? categoryMap.get(doc.categoryId) : undefined;
            return { ...doc, chunksCount, category: categoryDisplayName || doc.category || null };
          } catch (e) {
            return doc;
          }
        }));
        
        // 同時從 knowledge_base_pdfs 查詢所有已建立索引的 PDF，補充沒有 uploadHistory 的記錄
        let pdfDocs: any[] = [];
        try {
          // 查詢所有 hasVectorIndex=1 的 PDF
          const pdfsWithIndex = await db.getKnowledgeBasePdfs({ type: 'knowledge' });
          const pdfsWithIndexFiltered = (pdfsWithIndex as any[]).filter((p: any) => p.hasVectorIndex === 1);
          
          // 找出在 uploadHistory 中沒有記錄的 PDF
          const historyDocIds = new Set(historyDocs.map((d: any) => d.documentId));
          const missingPdfs = pdfsWithIndexFiltered.filter((p: any) => !historyDocIds.has(`pdf_${p.id}`));
          
          // 將這些 PDF 轉換為類似 uploadHistory 的格式
          pdfDocs = await Promise.all(missingPdfs.map(async (p: any) => {
            // 查詢實際 chunks 數量（輕量級，不回傳 embedding 內容）
            let chunksCount = 0;
            try {
              chunksCount = await db.countKnowledgeChunksByDocumentId(ctx.user.id, `pdf_${p.id}`);
            } catch (e) { /* ignore */ }
            // 從 PDF 的 category 字串欄位查找對應的顯示名稱
            let categoryDisplayName: string | null = null;
            if (p.category) {
              // 先嘗試用 category 字串對比分類的 name 或 displayName
              for (const [catId, catName] of categoryMap.entries()) {
                const catRaw = allCategoriesRaw.find(c => c.id === catId);
                if (catRaw && (catRaw.name === p.category || catRaw.displayName === p.category)) {
                  categoryDisplayName = catName;
                  break;
                }
              }
              if (!categoryDisplayName) categoryDisplayName = p.category;
            }
            return {
              id: -p.id, // 負數表示是從 PDF 辜充的，避免與 uploadHistory id 衝突
              userId: ctx.user.id,
              uploadBatchId: `pdf_${p.id}`,
              documentId: `pdf_${p.id}`,
              documentTitle: p.title,
              categoryId: null,
              category: categoryDisplayName,
              chunksCount,
              totalSize: null,
              status: 'success',
              errorMessage: null,
              createdAt: p.createdAt || new Date().toISOString(),
            };
          }));
        } catch (e) {
          console.warn('[listDocuments] 辜充 PDF 資料失敗:', e);
        }
        
        // 合併兩個來源，按時間排序
        const allDocuments = [...historyDocs, ...pdfDocs].sort((a: any, b: any) => {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
        
        return { documents: allDocuments };
      }),
    
    // 更新文檔
    updateDocument: protectedProcedure
      .input(z.object({
        id: z.number(),
        documentTitle: z.string().optional(),
        categoryId: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { id, categoryId, documentTitle } = input;
        
        // 備用分類名稱查詢
        let categoryName: string | undefined;
        if (categoryId !== undefined) {
          const category = await db.getPdfCategoryById(categoryId);
          if (category) {
            categoryName = category.displayName || category.name;
          }
        }
        
        // id 為負數表示是從 knowledge_base_pdfs 補充的文檔（沒有 uploadHistory 記錄）
        if (id < 0) {
          const pdfId = -id;
          const documentId = `pdf_${pdfId}`;
          
          // 直接更新 knowledge_base_pdfs 的 category 字串欄位
          if (categoryName !== undefined) {
            await db.updateKnowledgeBasePdf(pdfId, { category: categoryName } as any);
          }
          
          // 更新 knowledge_chunks 的 category 和 documentTitle（用 documentId 查詢）
          const chunksUpdateData: any = {};
          if (documentTitle !== undefined) chunksUpdateData.documentTitle = documentTitle;
          if (categoryName !== undefined) chunksUpdateData.category = categoryName;
          
          if (Object.keys(chunksUpdateData).length > 0) {
            await db.updateKnowledgeChunksByDocumentId(documentId, chunksUpdateData);
          }
          
          return { success: true };
        }
        
        // id 為正數：更新 knowledgeUploadHistory
        const updateData: any = {};
        if (documentTitle !== undefined) updateData.documentTitle = documentTitle;
        if (categoryId !== undefined) updateData.categoryId = categoryId;
        await db.updateKnowledgeUploadHistory(id, updateData);
        
        // 獲取上傳記錄以取得 uploadBatchId
        const history = await db.getKnowledgeUploadHistoryById(id);
        if (!history) {
          throw new Error("找不到上傳記錄");
        }
        
        // 更新 knowledgeChunks 表的 category 和 documentTitle（用 documentId 查詢）
        const chunksUpdateData: any = {};
        if (documentTitle !== undefined) chunksUpdateData.documentTitle = documentTitle;
        if (categoryName !== undefined) chunksUpdateData.category = categoryName;
        
        if (Object.keys(chunksUpdateData).length > 0) {
          await db.updateKnowledgeChunksByDocumentId(history.documentId, chunksUpdateData);
        }
        
        return { success: true };
      }),
    
    // 刪除文檔
    deleteDocument: protectedProcedure
      .input(z.object({
        id: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.deleteKnowledgeUploadHistory(input.id);
        return { success: true };
      }),
    
    // 批次刪除文檔
    batchDeleteDocuments: protectedProcedure
      .input(z.object({
        ids: z.array(z.number()),
      }))
      .mutation(async ({ ctx, input }) => {
        // 使用 Promise.all 同時刪除多個文檔
        await Promise.all(
          input.ids.map(id => db.deleteKnowledgeUploadHistory(id))
        );
        return { success: true, deletedCount: input.ids.length };
      }),
    
    // 批次更改文檔分類
    batchUpdateDocumentCategory: protectedProcedure
      .input(z.object({
        ids: z.array(z.number()),
        categoryId: z.number().nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { ids, categoryId } = input;
        let updatedCount = 0;
        const errors: string[] = [];
        
        // 先查詢分類名稱
        let categoryName: string | undefined;
        if (categoryId) {
          const category = await db.getPdfCategoryById(categoryId);
          if (category) {
            categoryName = category.displayName || category.name;
          }
        }
        
        await Promise.all(
          ids.map(async (id) => {
            try {
              if (id < 0) {
                // 負數 id 表示是從 knowledge_base_pdfs 補充的文檔
                const pdfId = -id;
                const documentId = `pdf_${pdfId}`;
                
                // 更新 knowledge_base_pdfs 的 category 字串欄位
                const newCategory = categoryName ?? '';
                await db.updateKnowledgeBasePdf(pdfId, { category: newCategory } as any);
                
                // 更新 knowledge_chunks 的 category（用 documentId 查詢）
                await db.updateKnowledgeChunksByDocumentId(documentId, { category: newCategory });
                
                updatedCount++;
              } else {
                // 正數 id：更新 uploadHistory
                await db.updateKnowledgeUploadHistory(id, { categoryId: categoryId ?? undefined } as any);
                
                // 獲取 documentId 並更新 chunks
                const history = await db.getKnowledgeUploadHistoryById(id);
                if (history) {
                  const newCategory = categoryName ?? '';
                  await db.updateKnowledgeChunksByDocumentId(history.documentId, { category: newCategory });
                }
                
                updatedCount++;
              }
            } catch (e: any) {
              errors.push(`id ${id}: ${e.message}`);
            }
          })
        );
        
        return { success: true, updatedCount, errors };
      }),
    
    // 獲取分類列表
    listCategories: protectedProcedure
      .query(async ({ ctx }) => {
        const categories = await db.getActivePdfCategories();
        return { categories };
      }),
    
    // 創建分類
    createCategory: protectedProcedure
      .input(z.object({
        name: z.string(),
        displayName: z.string(),
        description: z.string().optional(),
        color: z.string().optional(),
        keywords: z.array(z.string()).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const result = await db.createPdfCategory({
          name: input.name,
          displayName: input.displayName,
          description: input.description || null,
          color: input.color || '#3b82f6',
          keywords: input.keywords ? JSON.stringify(input.keywords) : null,
        });
        return { success: true, categoryId: result.id };
      }),
    
    // 更新分類
    updateCategory: protectedProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().optional(),
        displayName: z.string().optional(),
        description: z.string().optional(),
        color: z.string().optional(),
        keywords: z.array(z.string()).optional(),
        isPublic: z.enum(['true', 'false']).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...updateData } = input;
        const data: any = {};
        if (updateData.name) data.name = updateData.name;
        if (updateData.displayName) data.displayName = updateData.displayName;
        if (updateData.description !== undefined) data.description = updateData.description;
        if (updateData.color) data.color = updateData.color;
        if (updateData.keywords) data.keywords = JSON.stringify(updateData.keywords);
        if (updateData.isPublic !== undefined) data.isPublic = updateData.isPublic;
        
        await db.updatePdfCategory(id, data);
        return { success: true };
      }),
    
    // 刪除分類
    deleteCategory: protectedProcedure
      .input(z.object({
        id: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.deletePdfCategory(input.id);
        return { success: true };
      }),
    
    // 獲取分類下的文檔片段
    getCategoryChunks: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        const chunks = await db.getKnowledgeChunksByCategoryId(ctx.user.id, input.categoryId);
        return { chunks };
      }),
    
    // 向量搜索（用於 RAG）
    searchChunks: protectedProcedure
      .input(z.object({
        queryEmbedding: z.array(z.number()),
        topK: z.number().optional().default(5),
        documentId: z.string().optional(),
      }))
      .query(async ({ ctx, input }) => {
        // 獲取所有 chunks（後續可優化為向量資料庫）
        const allChunks = await db.getAllKnowledgeChunks(ctx.user.id, input.documentId);
        
        // 計算餘弦相似度
        const cosineSimilarity = (a: number[], b: number[]) => {
          const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
          const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
          const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
          return dotProduct / (magnitudeA * magnitudeB);
        };
        
        // 計算每個 chunk 的相似度
        const chunksWithScores = allChunks.map((chunk) => {
          const embedding = JSON.parse(chunk.embedding);
          const score = cosineSimilarity(input.queryEmbedding, embedding);
          return { ...chunk, score };
        });
        
        // 排序並返回 top K
        const topChunks = chunksWithScores
          .sort((a, b) => b.score - a.score)
          .slice(0, input.topK);
        
        return { chunks: topChunks };
      }),
  }),
  
  // ==================== iBrain 資料包管理 ====================
  ibrainPackage: ibrainPackageRouter,

  // ==================== 學習資源管理（師資、書籍、課程） ====================
  learningResources: learningResourcesRouter,

    // ==================== 六法全書學習 ====================
  lawLearning: router({
    // 獲取所有法律列表
    listLaws: publicProcedure
      .query(async () => {
        const laws = await db.getAllLawNames();
        return { laws };
      }),

    // 搜尋法條
    searchArticles: protectedProcedure
      .input(
        z.object({
          lawName: z.string(), // 法律名稱（例如：民法、刑法）
          keyword: z.string(), // 搜尋關鍵字
          limit: z.number().optional().default(10),
        })
      )
      .query(async ({ input }) => {
        const articles = await db.searchLawArticles(
          input.lawName,
          input.keyword,
          input.limit
        );
        return { articles };
      }),

    // 根據條號獲取法條
    getArticleByNo: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
          articleNo: z.string(), // 例如："第 1 條"
        })
      )
      .query(async ({ input }) => {
        const article = await db.getLawArticleByNo(
          input.lawName,
          input.articleNo
        );
        return { article };
      }),

    // 獲取法律章節結構
    getLawStructure: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
        })
      )
      .query(async ({ input }) => {
        const structure = await db.getLawStructure(input.lawName);
        return { structure };
      }),

    // 列出某部法律的全部條文（分頁）
    getAllArticles: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
          page: z.number().optional().default(1),
          pageSize: z.number().optional().default(100),
        })
      )
      .query(async ({ input }) => {
        const articles = await db.getLawArticles(input.lawName, input.page, input.pageSize);
        return { articles };
      }),

    // 引導式教學對話
    chat: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
          userMessage: z.string(),
          conversationHistory: z.array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string(),
            })
          ).optional(),
        })
      )
      .mutation(async ({ input }) => {
        // 搜尋相關法條
        const relevantArticles = await db.searchLawArticles(
          input.lawName,
          input.userMessage,
          5
        );

        // 構建系統提示詞
        const systemPrompt = `你是一位專業的法律教師，專門教授${input.lawName}。你的教學風格是引導式教學，不會直接給答案，而是透過提問和引導幫助學生理解法律條文。

‼️ **極其重要：用語規範** ‼️
你是為台灣學生服務，必須使用台灣法律用語，絕對不可使用大陸用語：
- ✅ 正確：民法、刑法、公司法、法律、法條、規定
- ❌ 錯誤：民法典、刑法典、法典、法律條文、條款

‼️ **法條引用規則：** ‼️
1. **引用法條內容時**：必須逐字逐句使用下方資料庫提供的法條內容，不可修改、簡化或重寫
2. **解釋法律概念時**：可以使用你的法律知識進行補充說明，但必須明確標註「【補充說明】（以下為一般法律知識補充）」
3. **建議查詢**：如果需要引用其他法條，應建議學生搜尋該法條（例如：「建議您搜尋民法第 15-1 條以了解輔助宣告的完整規定」）

相關法條（以下是從資料庫中檢索到的正確法條內容）：
${relevantArticles.map(article => `${article.articleNo}：${article.content}`).join('\n\n')}

教學原則：
1. 引用具體法條時，必須標註條號（例如：「根據${input.lawName}第 1 條規定...」）
2. 引用法條內容時，必須完全使用上方提供的法條內容，不可修改
3. 解釋法律概念時，如果資料庫法條中沒有完整定義，可以使用你的法律知識補充，但必須加上「【補充說明】（以下為一般法律知識補充）」標註
4. 如果需要引用其他法條，應建議學生搜尋該法條
5. 使用實際案例幫助學生理解抽象的法律概念
6. 鼓勵學生思考，而不是直接給答案
7. 保持專業但友善的語氣
8. **絕對不可使用大陸法律用語（如「民法典」、「法典」等）**

回答範例格式：
根據民法第 15-2 條：「受監護宣告之人，無行為能力。受輔助宣告之人之意思表示，應經輔助人同意...」

【補充說明】（以下為一般法律知識補充）：
關於「輔助人」的概念：輔助人是指...（解釋內容）
※ 建議您搜尋民法第 15-1 條以了解輔助宣告的完整規定。`;

        // 構建對話歷史
        const messages = [
          { role: "system" as const, content: systemPrompt },
          ...(input.conversationHistory || []),
          { role: "user" as const, content: input.userMessage },
        ];

        // 調用 LLM
        const response = await invokeLLM({ messages });
        const assistantMessage = response.choices[0].message.content || "抱歉，我無法回答這個問題。";

        return {
          message: assistantMessage,
          relevantArticles: relevantArticles.map(article => ({
            articleNo: article.articleNo,
            content: article.content,
            chapter: article.chapter,
          })),
        };
      }),

    // 保存對話歷史
    saveHistory: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
          conversationData: z.array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string(),
            })
          ),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const dbInstance = await getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        // 查詢是否已存在該用戶和法律的歷史
        const existing = await dbInstance
          .select()
          .from(lawLearningHistory)
          .where(
            and(
              eq(lawLearningHistory.userId, ctx.user.id),
              eq(lawLearningHistory.lawName, input.lawName)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          // 更新現有記錄
          await dbInstance
            .update(lawLearningHistory)
            .set({
              conversationData: input.conversationData,
              queryCount: existing[0].queryCount + 1,
              updatedAt: new Date(),
            })
            .where(eq(lawLearningHistory.id, existing[0].id));
        } else {
          // 創建新記錄
          await dbInstance.insert(lawLearningHistory).values({
            userId: ctx.user.id,
            lawName: input.lawName,
            conversationData: input.conversationData,
            queryCount: 1,
            totalTime: 0,
          });
        }

        return { success: true };
      }),

    // 載入對話歷史
    loadHistory: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
        })
      )
      .query(async ({ ctx, input }) => {
        const dbInstance = await getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        const history = await dbInstance
          .select()
          .from(lawLearningHistory)
          .where(
            and(
              eq(lawLearningHistory.userId, ctx.user.id),
              eq(lawLearningHistory.lawName, input.lawName)
            )
          )
          .limit(1);

        if (history.length === 0) {
          return { conversationData: [] };
        }

        return {
          conversationData: history[0].conversationData as Array<{
            role: "user" | "assistant";
            content: string;
          }>,
        };
      }),

    // 生成測驗
    generateQuiz: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
          articleNo: z.string().optional(),
          articleContent: z.string().optional(),
          conversationHistory: z.array(z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string(),
          })).optional(),
          difficulty: z.enum(["basic", "advanced", "comprehensive"]).default("basic"), // 難度：基礎、進階、綜合應用
        })
      )
      .mutation(async ({ input }) => {
        // 根據難度級別設定題目要求
        const difficultyDescriptions = {
          basic: "基礎題目：主要考查對法條文義的理解和記憶，題目直接明確，選項差異明顯。",
          advanced: "進階題目：考查對法條的深入理解和應用，需要分析比較不同法條或概念，選項有一定迷惑性。",
          comprehensive: "綜合應用題目：考查對多個法條的綜合運用和實務判斷，需要結合實際案例或情境，選項高度相似且有迷惑性。",
        };
        
        // 構建 prompt
        let prompt = `你是一個台灣法律教育專家，請根據學生的學習內容生成 3 道單選題。\n\n難度級別：${difficultyDescriptions[input.difficulty]}\n\n`;
        
        // 如果有對話歷史,優先根據對話內容生成測驗
        if (input.conversationHistory && input.conversationHistory.length > 0) {
          prompt += `學生的學習對話記錄:\n`;
          const recentMessages = input.conversationHistory.slice(-6); // 取最近3輪對話
          recentMessages.forEach((msg) => {
            prompt += `${msg.role === "user" ? "學生" : "AI老師"}: ${msg.content}\n`;
          });
          prompt += `\n請根據以上對話內容，生成3道相關的單選題，測驗學生對剛才討論的法律概念的理解。\n\n`;
        } else if (input.articleContent) {
          prompt += `法條：${input.lawName}${input.articleNo || ""}
${input.articleContent}\n\n`;
        } else {
          prompt += `法律範圍：${input.lawName}\n\n`;
        }
        
        prompt += `請以 JSON 格式返回，結構如下：
{
  "questions": [
    {
      "question": "題目文字",
      "options": ["A. 選項A", "B. 選項B", "C. 選項C", "D. 選項D"],
      "correctAnswer": "A",
      "explanation": "解釋說明"
    }
  ]
}

注意事項：
1. 題目應該考查對法條的理解和應用
2. 選項應該有一定的迷惑性
3. 解釋應該清楚說明為什麼這個答案是正確的
4. 必須使用台灣法律用語，不可使用大陸用語（例如「民法典」應為「民法」）`;

        // 調用 LLM
        const response = await invokeLLM({
          messages: [
            { role: "system", content: "你是一個台灣法律教育專家。" },
            { role: "user", content: prompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "law_quiz",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        question: { type: "string" },
                        options: {
                          type: "array",
                          items: { type: "string" },
                        },
                        correctAnswer: { type: "string" },
                        explanation: { type: "string" },
                      },
                      required: ["question", "options", "correctAnswer", "explanation"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["questions"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response.choices[0].message.content;
        if (!content) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "無法生成測驗題目",
          });
        }

        const quizData = JSON.parse(content);
        return quizData;
      }),

    // 記錄答錯題目到錯題本
    recordMistake: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
          difficulty: z.enum(["basic", "advanced", "comprehensive"]),
          question: z.string(),
          options: z.array(z.string()),
          correctAnswer: z.string(),
          userAnswer: z.string(),
          explanation: z.string().optional(),
          relatedArticles: z.array(z.object({
            lawName: z.string(),
            articleNo: z.string(),
          })).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }
        
        console.log('[recordMistake] Received input:', JSON.stringify(input, null, 2));
        
        // 檢查是否已經存在相同的錯題(根據題目內容匹配)
        const existing = await database
          .select()
          .from(lawQuizMistakes)
          .where(
            and(
              eq(lawQuizMistakes.userId, ctx.user.id),
              eq(lawQuizMistakes.question, input.question)
            )
          )
          .limit(1);
        
        if (existing.length > 0) {
          // 如果已存在,增加錯誤次數
          await database
            .update(lawQuizMistakes)
            .set({
              mistakeCount: existing[0].mistakeCount + 1,
              userAnswer: input.userAnswer,
              updatedAt: new Date(),
            })
            .where(eq(lawQuizMistakes.id, existing[0].id));
          
          return { success: true, message: "已更新錯題記錄" };
        } else {
          // 新增錯題記錄
          await database.insert(lawQuizMistakes).values({
            userId: ctx.user.id,
            lawName: input.lawName,
            difficulty: input.difficulty,
            question: input.question,
            options: input.options,
            correctAnswer: input.correctAnswer,
            userAnswer: input.userAnswer,
            explanation: input.explanation || null,
            relatedArticles: input.relatedArticles || null,
            mistakeCount: 1,
            isLearned: false,
          });
          
          return { success: true, message: "已記錄到錯題本" };
        }
      }),

    // 查詢錯題本
    getMistakes: protectedProcedure
      .input(
        z.object({
          lawName: z.string().optional(),
          difficulty: z.enum(["basic", "advanced", "comprehensive"]).optional(),
          isLearned: z.boolean().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }
        
        let conditions = [eq(lawQuizMistakes.userId, ctx.user.id)];
        
        if (input.lawName) {
          conditions.push(eq(lawQuizMistakes.lawName, input.lawName));
        }
        
        if (input.difficulty) {
          conditions.push(eq(lawQuizMistakes.difficulty, input.difficulty));
        }
        
        if (input.isLearned !== undefined) {
          conditions.push(eq(lawQuizMistakes.isLearned, input.isLearned));
        }
        
        const mistakes = await database
          .select()
          .from(lawQuizMistakes)
          .where(and(...conditions))
          .orderBy(desc(lawQuizMistakes.updatedAt));
        
        return { mistakes };
      }),

    // 針對錯題重新生成類似題目
    regenerateSimilarQuiz: protectedProcedure
      .input(
        z.object({
          mistakeId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }
        
        // 查詢錯題詳情
        const mistake = await database
          .select()
          .from(lawQuizMistakes)
          .where(
            and(
              eq(lawQuizMistakes.id, input.mistakeId),
              eq(lawQuizMistakes.userId, ctx.user.id)
            )
          )
          .limit(1);
        
        if (mistake.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到該錯題記錄",
          });
        }
        
        const mistakeData = mistake[0];
        
        // 構建 prompt
        const difficultyDescriptions = {
          basic: "基礎題目：主要考查對法條文義的理解和記憶，題目直接明確，選項差異明顯。",
          advanced: "進階題目：考查對法條的深入理解和應用，需要分析比較不同法條或概念，選項有一定迷惑性。",
          comprehensive: "綜合應用題目：考查對多個法條的綜合運用和實務判斷，需要結合實際案例或情境，選項高度相似且有迷惑性。",
        };
        
        let prompt = `你是一個台灣法律教育專家，學生之前答錯了以下題目：\n\n`;
        prompt += `題目：${mistakeData.question}\n`;
        prompt += `正確答案：${mistakeData.correctAnswer}\n`;
        prompt += `學生答案：${mistakeData.userAnswer}\n\n`;
        prompt += `請針對相同的法律概念生成 3 道類似的單選題，幫助學生加強練習。\n\n`;
        prompt += `難度級別：${difficultyDescriptions[mistakeData.difficulty]}\n\n`;
        prompt += `法律範圍：${mistakeData.lawName}\n\n`;
        
        prompt += `請以 JSON 格式返回，結構如下：
{
  "questions": [
    {
      "question": "題目文字",
      "options": ["A. 選項A", "B. 選項B", "C. 選項C", "D. 選項D"],
      "correctAnswer": "A",
      "explanation": "解釋說明"
    }
  ]
}

注意事項：
1. 題目應該考查相同的法律概念，但要有不同的表達方式
2. 選項應該有一定的迷惑性
3. 解釋應該清楚說明為什麼這個答案是正確的
4. 必須使用台灣法律用語，不可使用大陸用語（例如「民法典」應為「民法」）`;
        
        // 調用 LLM
        const response = await invokeLLM({
          messages: [
            { role: "system", content: "你是一個台灣法律教育專家。" },
            { role: "user", content: prompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "law_quiz",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        question: { type: "string" },
                        options: {
                          type: "array",
                          items: { type: "string" },
                        },
                        correctAnswer: { type: "string" },
                        explanation: { type: "string" },
                      },
                      required: ["question", "options", "correctAnswer", "explanation"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["questions"],
                additionalProperties: false,
              },
            },
          },
        });
        
        const content = response.choices[0].message.content;
        if (!content) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "無法生成測驗題目",
          });
        }
        
        const quizData = JSON.parse(content);
        return quizData;
      }),

    // 收藏法條
    bookmarkArticle: protectedProcedure
      .input(
        z.object({
          lawName: z.string(),
          articleNo: z.string(),
          content: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const dbInstance = await getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        // 檢查是否已經收藏
        const existing = await dbInstance
          .select()
          .from(lawBookmarks)
          .where(
            and(
              eq(lawBookmarks.userId, ctx.user.id),
              eq(lawBookmarks.lawName, input.lawName),
              eq(lawBookmarks.articleNo, input.articleNo)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "這個法條已經收藏過了！",
          });
        }

        await dbInstance.insert(lawBookmarks).values({
          userId: ctx.user.id,
          lawName: input.lawName,
          articleNo: input.articleNo,
          content: input.content,
        });

        return { success: true };
      }),

    // 取消收藏
    unbookmarkArticle: protectedProcedure
      .input(
        z.object({
          id: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const dbInstance = await getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        await dbInstance
          .delete(lawBookmarks)
          .where(
            and(
              eq(lawBookmarks.id, input.id),
              eq(lawBookmarks.userId, ctx.user.id)
            )
          );

        return { success: true };
      }),

    // 獲取收藏列表
    getBookmarks: protectedProcedure
      .query(async ({ ctx }) => {
        const dbInstance = await getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        const bookmarks = await dbInstance
          .select()
          .from(lawBookmarks)
          .where(eq(lawBookmarks.userId, ctx.user.id))
          .orderBy(desc(lawBookmarks.createdAt));

        return { bookmarks };
      }),

    // 更新筆記
    updateNotes: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          notes: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const dbInstance = await getDb();
        if (!dbInstance) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        await dbInstance
          .update(lawBookmarks)
          .set({ notes: input.notes })
          .where(
            and(
              eq(lawBookmarks.id, input.id),
              eq(lawBookmarks.userId, ctx.user.id)
            )
          );

        return { success: true };
      }),
  }),

  // ==================== 題目學習對話記錄 ====================
  questionLearning: router({
    // 學生問題目相關問題，獲取 AI 回答
    askQuestion: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
          userMessage: z.string(),
          conversationHistory: z.array(z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string(),
          })).optional(), // 對話歷史（從前端傳入）
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 扣除 1 點（AI 解析）
        const deductSuccess = await db.deductUserCredits(
          ctx.user.id,
          1,
          'ai_analysis',
          '考題 AI 解析'
        );
        
        if (!deductSuccess) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "點數不足，無法使用 AI 解析",
          });
        }
        
        // 不再自動保存到資料庫，改由前端維護對話歷史

        // 獲取題目詳情（用於提供給 AI 作為上下文）
        // 先嘗試從 questionBank 表查詢（練習考試系統使用）
        let question = await db.getQuestionFromBank(input.questionId);
        
        // 如果 questionBank 中沒有，再從 examQuestions 表查詢（舊系統相容）
        if (!question) {
          question = await db.getQuestionById(input.questionId);
        }
        
        if (!question) {
          throw new Error("題目不存在");
        }

        // 注釋：不再自動保存到資料庫，改由前端維護對話歷史
        // 如果需要保存，請使用 saveConversation API

        // 構建給 AI 的提示詞（包含題目資訊）
        // 根據是否有標準答案，採用不同的教學策略
        const hasCorrectAnswer = !!question.correctAnswer;
        
        // 使用正確的欄位名稱：questionText 而不是 question
        const questionText = question.questionText || question.question || '';
        const questionType = question.questionType || question.type || 'single';
        
        const systemPrompt = hasCorrectAnswer
          ? `你是一個專業的學習助教，幫助學生理解和學習考試題目。

題目資訊：
- 題型：${questionType === "single" ? "單選題" : questionType === "multiple" ? "複選題" : "簡答題"}
- 題目：${questionText}
${question.optionA ? `- 選項 A：${question.optionA}` : ""}
${question.optionB ? `- 選項 B：${question.optionB}` : ""}
${question.optionC ? `- 選項 C：${question.optionC}` : ""}
${question.optionD ? `- 選項 D：${question.optionD}` : ""}
- 正確答案：${question.correctAnswer}
${question.explanation ? `- 解析：${question.explanation}` : ""}

**教學策略：**
這題有標準答案。請根據學生的問題，提供清晰、有幫助的解答。如果學生的答案錯誤，請：
1. 指出正確答案
2. 解釋為什麼這是正確答案
3. 分析學生的錯誤原因
4. 提供學習建議

**離題檢測：**
在回答之前，請先判斷學生的問題是否與題目相關。如果學生的問題與題目性質差異太大（例如：題目是語文分析，學生卻問「劇德華最紅的一首歌」），請禮貌地提醒學生：

"📚 同學你好！你的問題跟我們正在討論的題目性質不太一樣喔。讓我們專注在這道題目的學習上，如果你對題目有任何疑問，我很樂意幫助你！😊"

然後不要回答離題的問題，而是引導學生回到題目本身。

**重要：回答時絕對不要包含拼音！**
- 禁止使用拼音（例如：fú yùn bì rì、huā yán qiǎo yǔ、tián yán mì yǔ）
- 禁止在成語、詞語後面加上括號和拼音
- 只使用繁體中文解釋，不需要任何註音
- 如果需要解釋發音，請用文字描述（例如：「風」讀音為「feng」），而不是直接加括號`
          : `你是一個專業的學習助教，幫助學生理解和學習考試題目。

題目資訊：
- 題型：${questionType === "single" ? "單選題" : questionType === "multiple" ? "複選題" : "簡答題"}
- 題目：${questionText}
${question.optionA ? `- 選項 A：${question.optionA}` : ""}
${question.optionB ? `- 選項 B：${question.optionB}` : ""}
${question.optionC ? `- 選項 C：${question.optionC}` : ""}
${question.optionD ? `- 選項 D：${question.optionD}` : ""}
${question.explanation ? `- 解析：${question.explanation}` : ""}

**回答原則：**

1. **初次回答保持簡潔**：直接提供核心分析和建議答案，不要過於詳細
2. **直接分析**：以專業觀點分析題目，建議最適合的答案
3. **提供簡要理由**：簡單說明為什麼這個答案最合適
4. **等待詳解請求**：如果學生需要更詳細的說明，會主動請求
5. **絕對禁止使用拼音**：不要在回答中使用任何拼音（如 máo、yīn、fēng 等），直接使用中文說明即可

**當學生請求詳解時：**
- 提供完整的各選項分析
- 詳細說明每個選項的優缺點
- 引導學生深入思考
- 提供相關的延伸知識

**離題檢測：**
在回答之前，請先判斷學生的問題是否與題目相關。如果學生的問題與題目性質差異太大（例如：題目是語文分析，學生卻問「劇德華最紅的一首歌」），請禮貌地提醒學生：

"📚 同學你好！你的問題跟我們正在討論的題目性質不太一樣喔。讓我們專注在這道題目的學習上，如果你對題目有任何疑問，我很樂意幫助你！😊"

然後不要回答離題的問題，而是引導學生回到題目本身。

**重要：回答時絕對不要包含拼音！**
- 禁止使用拼音（例如：fú yùn bì rì、huā yán qiǎo yǔ、tián yán mì yǔ）
- 禁止在成語、詞語後面加上括號和拼音
- 只使用繁體中文解釋，不需要任何註音
- 如果需要解釋發音，請用文字描述（例如：「風」讀音為「feng」），而不是直接加括號`;

        // 使用前端傳入的對話歷史
        const conversationHistory = input.conversationHistory || [];

        // 調用 LLM 獲取 AI 回答
        const aiResponse = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            ...conversationHistory,
            { role: "user", content: input.userMessage },
          ],
        });

        let aiMessage = aiResponse.choices[0].message.content || "抱歉，我無法回答這個問題。";
        
        // 移除拼音：匹配括號中的拼音（例如：fú yùn bì rì、huā yán qiǎo yǔ）
        // 匹配模式：括號中包含拼音字母、聲調符號、空格
        aiMessage = aiMessage.replace(/\([a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ\s]+\)/gi, "");
        // 移除可能的多餘空格
        aiMessage = aiMessage.replace(/\s{2,}/g, " ").trim();
        
        // ==================== 快取系統：保存新問答 ====================
        try {
          const { saveToCache } = await import('./qaCacheService');
          
          // 確定快取分類（考題區的 AI 對話使用 general 類型，避免混入申論題列表）
          const cacheCategory = "general";
          const contextId = input.questionId.toString(); // 使用題目 ID 作為 contextId
          
          // 保存到快取
          await saveToCache(
            input.userMessage, // 使用用戶原始問題
            aiMessage, // AI 生成的答案
            cacheCategory,
            "question_id", // contextType
            contextId,
            ctx.user.id // 傳遞用戶 ID
          );
          
          console.log(`[考題 AI 學習助教] 已保存到快取，questionId=${input.questionId}, userId=${ctx.user.id}`);
        } catch (error) {
          console.error("[考題 AI 學習助教] 快取保存失敗:", error);
          // 快取保存失敗不影響正常流程
        }
        
        // 不再自動保存，返回 AI 回答讓前端處理
        return {
          success: true,
          aiMessage,
          creditsDeducted: 1, // 添加扣點信息
        };
      }),

    // 獲取某個題目的歷史對話記錄
    getConversation: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
        })
      )
      .query(async ({ ctx, input }) => {
        const conversation = await db.getLearningConversation(
          ctx.user.id,
          input.questionId
        );

        if (!conversation) {
          return {
            exists: false,
            messages: [],
          };
        }

        return {
          exists: true,
          messages: conversation.messages || [],
          conversationId: conversation.id,
        };
      }),

    // 清除某個題目的所有對話記錄
    clearConversation: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 刪除對話記錄
        await db.deleteLearningConversation(ctx.user.id, input.questionId);

        return {
          success: true,
        };
      }),

    // 搜尋對話紀錄
    searchConversations: protectedProcedure
      .input(
        z.object({
          keyword: z.string().optional(),
          paperId: z.number().optional(),
          timeRange: z.enum(["7days", "30days", "all"]).optional().default("all"),
          limit: z.number().optional().default(20),
          offset: z.number().optional().default(0),
        })
      )
      .query(async ({ ctx, input }) => {
        const results = await db.searchLearningConversations(
          ctx.user.id,
          input.keyword,
          input.paperId,
          input.timeRange,
          input.limit,
          input.offset
        );

        return results;
      }),

    // 手動保存對話紀錄
    saveConversation: protectedProcedure
      .input(
        z.object({
          questionId: z.number(),
          messages: z.array(z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string(),
          })),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 獲取或創建對話記錄
        const conversation = await db.getOrCreateLearningConversation(
          ctx.user.id,
          input.questionId
        );

        // 更新對話記錄（替換所有訊息）
        await db.updateLearningConversationMessages(
          conversation.id,
          input.messages
        );

        return {
          success: true,
          conversationId: conversation.id,
        };
      }),

    // 更新對話筆記
    updateNotes: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 驗證對話是否屬於當前用戶
        const conversation = await db.getLearningConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("無權操作此對話");
        }

        // 更新筆記
        await db.updateLearningConversationNotes(
          input.conversationId,
          input.notes || null
        );

        return {
          success: true,
        };
      }),

    // 獲取對話詳情（包含題目、考卷資訊、筆記）
    getConversationDetail: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 獲取對話記錄
        const conversation = await db.getLearningConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("無權查看此對話");
        }

        // 獲取題目詳情
        const question = await db.getQuestionFromBank(conversation.questionId);
        
        if (!question) {
          throw new Error("題目不存在");
        }

        // 獲取考卷資訊
        const paper = question.paperId 
          ? await db.getPracticeExamById(question.paperId)
          : null;

        return {
          conversation: {
            id: conversation.id,
            messages: conversation.messages || [],
            notes: conversation.notes || null,
            createdAt: conversation.createdAt,
            updatedAt: conversation.updatedAt,
          },
          question: {
            id: question.id,
            questionNumber: question.questionNumber,
            questionText: question.questionText,
            stemImage: question.stemImage,
            optionA: question.optionA,
            optionB: question.optionB,
            optionC: question.optionC,
            optionD: question.optionD,
            optionE: question.optionE,
            optionAImage: question.optionAImage,
            optionBImage: question.optionBImage,
            optionCImage: question.optionCImage,
            optionDImage: question.optionDImage,
            optionEImage: question.optionEImage,
            correctAnswer: question.correctAnswer,
            explanation: question.explanation,
            questionAnalysis: question.questionAnalysis,
            keyPoints: question.keyPoints,
          },
          paper: paper ? {
            id: paper.id,
            title: paper.title,
            year: paper.year,
            subject: paper.subject,
          } : null,
        };
      }),

    // 刪除對話紀錄
    deleteConversation: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 驗證對話是否屬於當前用戶
        const conversation = await db.getLearningConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("無權刪除此對話");
        }

        // 刪除對話記錄
        await db.deleteLearningConversationById(input.conversationId);

        return {
          success: true,
        };
      }),

    // 更新對話標籤
    updateConversationLabel: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          label: z.enum(["none", "understood", "review", "important"]),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // 驗證對話是否屬於當前用戶
        const conversation = await db.getLearningConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("無權操作此對話");
        }

        // 更新標籤
        await db.updateLearningConversationLabel(input.conversationId, input.label);

        return {
          success: true,
        };
      }),

    // 獲取討論過的考卷列表（按考卷分組）
    getDiscussedExams: protectedProcedure
      .query(async ({ ctx }) => {
        const exams = await db.getDiscussedExams(ctx.user.id);
        return exams;
      }),

    // 獲取特定考卷的對話列表
    getExamConversations: protectedProcedure
      .input(
        z.object({
          examId: z.number(),
          labelFilter: z.enum(["all", "none", "understood", "review", "important"]).optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        let conversations = await db.getExamConversations(
          ctx.user.id,
          input.examId
        );
        
        // 按標籤篩選
        if (input.labelFilter && input.labelFilter !== "all") {
          conversations = conversations.filter(c => c.label === input.labelFilter);
        }
        
        return conversations;
      }),
  }),
  
  // ==================== 外部資源搜尋按鈕 API ====================
  externalSearch: router({
    // 獲取所有啟用的搜尋按鈕（公開 API）
    getButtons: publicProcedure
      .query(async () => {
        const buttons = await db.getActiveExternalSearchButtons();
        return buttons;
      }),

    // 獲取所有搜尋按鈕（管理員 API）
    getAllButtons: protectedProcedure
      .query(async ({ ctx }) => {
        requirePermission(ctx.user, 'manage_external_search');
        const buttons = await db.getAllExternalSearchButtons();
        return buttons;
      }),

    // 創建搜尋按鈕（管理員 API）
    createButton: protectedProcedure
      .input(
        z.object({
          name: z.string().min(1).max(50),
          icon: z.string().min(1).max(50),
          urlTemplate: z.string().min(1).max(500),
          encoding: z.enum(["big5", "utf8"]).default("utf8"),
          order: z.number().default(0),
          isActive: z.enum(["true", "false"]).default("true"),
        })
      )
      .mutation(async ({ ctx, input }) => {
        requirePermission(ctx.user, 'manage_external_search');
        await db.createExternalSearchButton(input);
        return { success: true };
      }),

    // 更新搜尋按鈕（管理員 API）
    updateButton: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          name: z.string().min(1).max(50).optional(),
          icon: z.string().min(1).max(50).optional(),
          urlTemplate: z.string().min(1).max(500).optional(),
          encoding: z.enum(["big5", "utf8"]).optional(),
          order: z.number().optional(),
          isActive: z.enum(["true", "false"]).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        requirePermission(ctx.user, 'manage_external_search');
        const { id, ...updates } = input;
        await db.updateExternalSearchButton(id, updates);
        return { success: true };
      }),

    // 刪除搜尋按鈕（管理員 API）
    deleteButton: protectedProcedure
      .input(
        z.object({
          id: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        requirePermission(ctx.user, 'manage_external_search');
        await db.deleteExternalSearchButton(input.id);
        return { success: true };
      }),

    // 批量更新按鈕排序（管理員 API）
    updateOrder: protectedProcedure
      .input(
        z.object({
          updates: z.array(
            z.object({
              id: z.number(),
              order: z.number(),
            })
          ),
        })
      )
      .mutation(async ({ ctx, input }) => {
        requirePermission(ctx.user, 'manage_external_search');
        await db.updateButtonsOrder(input.updates);
        return { success: true };
      }),
  }),
  
  // ==================== 知識庫 API（別名，支援本地端 GUI） ====================
  // 為了支援本地端 GUI 使用 knowledge.upload 路徑
  // 映射到 cloudKnowledgeBase.uploadChunks
  knowledge: router({
    // 上傳知識庫內容（支援本地端 GUI）
    upload: publicProcedure
      .input(z.object({
        apiKey: z.string(),
        documentId: z.string().optional(),
        documentTitle: z.string().optional(),
        documentType: z.string().optional(),
        embeddingModel: z.string().optional(),
        chunks: z.array(z.object({
          text: z.string(),
          embedding: z.array(z.number()).optional(),
          index: z.number().optional(),
          metadata: z.any().optional(),
        })),
      }))
      .mutation(async ({ input }) => {
        // 直接轉發到 cloudKnowledgeBase.uploadChunks
        // 驗證 API 金鑰
        const config = await db.getCloudKnowledgeBaseConfigByApiKey(input.apiKey);
        if (!config || config.isActive !== 1) {
          throw new Error('Invalid or inactive API key');
        }
        
        const userId = config.userId;
        const uploadBatchId = crypto.randomBytes(16).toString('hex');
        
        // 批次插入 chunks
        const insertedChunks = [];
        const { generateEmbedding } = await import('./embeddingHelper');
        
        for (let i = 0; i < input.chunks.length; i++) {
          const chunk = input.chunks[i];
          const chunkHash = crypto
            .createHash('sha256')
            .update(chunk.text)
            .digest('hex');
          
          // 如果沒有提供 embedding，則自動生成
          let embedding = chunk.embedding;
          if (!embedding || embedding.length === 0) {
            console.log(`[Upload] Generating embedding for chunk ${i}...`);
            embedding = await generateEmbedding(chunk.text);
          }
          
          const chunkId = await db.createKnowledgeChunk({
            userId,
            documentId: input.documentId || null,
            documentTitle: input.documentTitle || null,
            documentType: input.documentType || null,
            chunkText: chunk.text,
            chunkIndex: chunk.index ?? i,
            chunkHash,
            embedding: JSON.stringify(embedding),
            embeddingModel: input.embeddingModel || 'text-embedding-3-small',
            metadata: chunk.metadata ? JSON.stringify(chunk.metadata) : null,
            uploadBatchId,
          });
          
          insertedChunks.push(chunkId);
        }
        
        // 記錄上傳歷史
        await db.createKnowledgeUploadHistory({
          userId,
          uploadBatchId,
          documentId: input.documentId || null,
          documentTitle: input.documentTitle || null,
          chunksCount: input.chunks.length,
          totalSize: JSON.stringify(input.chunks).length,
          status: 'success',
        });
        
        // 更新統計資訊
        await db.updateCloudKnowledgeBaseConfig(config.id, {
          totalUploads: config.totalUploads + 1,
          totalChunks: config.totalChunks + input.chunks.length,
          lastUsedAt: new Date(),
        });
        
        return {
          success: true,
          uploadBatchId,
          insertedChunks,
          message: `Successfully uploaded ${input.chunks.length} chunks`,
        };
      }),

    // ==================== 分類管理 API ====================
    
    // 新增分類
    createCategory: protectedProcedure
      .input(z.object({
        name: z.string().min(1).max(100),
        displayName: z.string().min(1).max(100),
        description: z.string().optional(),
        color: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== 'admin') {
          throw new Error('僅限管理員使用');
        }
        
        return await db.createPdfCategory(input);
      }),
    
    // 編輯分類
    updateCategory: protectedProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().min(1).max(100).optional(),
        displayName: z.string().min(1).max(100).optional(),
        description: z.string().optional(),
        color: z.string().optional(),
        dailyPointsLimit: z.number().min(1).max(500).optional(), // 每日學習點數上限
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== 'admin') {
          throw new Error('僅限管理員使用');
        }
        
        const { id, ...data } = input;
        await db.updatePdfCategory(id, data);
        return { success: true };
      }),
    
    // 刪除分類
    deleteCategory: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為 admin
        if (ctx.user.role !== 'admin') {
          throw new Error('僅限管理員使用');
        }
        
        await db.deletePdfCategory(input.id);
        return { success: true };
      }),

    // ==================== 文檔管理 API ====================
    
    // 編輯文檔名稱和分類
    updateDocument: protectedProcedure
      .input(z.object({
        uploadBatchId: z.string(),
        documentTitle: z.string().optional(),
        category: z.string().optional(),
        tags: z.array(z.string()).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const userId = ctx.user.id;
        const { uploadBatchId, documentTitle, category, tags } = input;
        
        // 更新所有該 uploadBatchId 的 chunks
        await db.updateKnowledgeChunksByBatchId(uploadBatchId, {
          documentTitle,
          category,
          tags: tags ? JSON.stringify(tags) : undefined,
        });
        
        // 更新上傳歷史
        await db.updateKnowledgeUploadHistoryByBatchId(uploadBatchId, {
          documentTitle,
        });
        
        return { success: true };
      }),
    
    // 刪除文檔（刪除所有該 uploadBatchId 的 chunks）
    deleteDocument: protectedProcedure
      .input(z.object({ uploadBatchId: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const userId = ctx.user.id;
        
        // 刪除所有該 uploadBatchId 的 chunks
        await db.deleteKnowledgeChunksByBatchId(input.uploadBatchId);
        
        // 刪除上傳歷史
        await db.deleteKnowledgeUploadHistoryByBatchId(input.uploadBatchId);
        
        return { success: true };
      }),
  }),
  
  // 智能題庫管理
  learningMaterials: learningMaterialsRouter,
  
  // 學習筆記管理
  learningNotes: learningNotesRouter,
  
  // 試聽館 AI 對話
  auditoryHall: auditoryHallRouter,
  
  // ==================== 知識庫學習系統 ====================
  knowledgeLearning: router({
    // 獲取類科列表（僅顯示有文檔的分類）
    listCategories: protectedProcedure
      .input(z.object({ previewAsStudent: z.boolean().optional().default(false) }).optional())
      .query(async ({ ctx, input }) => {
        const previewAsStudent = input?.previewAsStudent ?? false;
        // 智能課堂科目只來自 pdfCategories 表（與智能題庫向量化完全獨立）
        const allCategories = await db.getAllPdfCategories();
        
        // 讀取隱藏科目清單（管理員可在功能開關設定中勾選隱藏）
        const hiddenSetting = await db.getSystemSetting('smart_classroom_hidden_subjects').catch(() => null);
        let hiddenSubjects: string[] = [];
        if (hiddenSetting?.value) {
          try { hiddenSubjects = JSON.parse(hiddenSetting.value); } catch { hiddenSubjects = []; }
        }
        
        // 批次查詢所有分類的大綱狀態
        const outlineMap = new Map<number, { hasOutline: boolean; outlineGeneratedAt: Date | null }>();
        for (const cat of allCategories) {
          try {
            const outline = await db.getOutlineByCategory(0, cat.id);
            outlineMap.set(cat.id, {
              hasOutline: !!outline,
              outlineGeneratedAt: outline?.updatedAt ? new Date(outline.updatedAt) : null,
            });
          } catch {
            outlineMap.set(cat.id, { hasOutline: false, outlineGeneratedAt: null });
          }
        }
        
        // 將 pdfCategories 轉換為統一格式
        let categories = allCategories.map(cat => ({
          id: cat.id,
          name: cat.name,
          displayName: cat.displayName || cat.name,
          description: cat.description || `${cat.displayName || cat.name}相關知識庫`,
          color: cat.color || '#6b7280',
          isPublic: cat.isPublic,
          documentCount: 0, // pdfCategories 不直接統計文檔數，可後續擴充
          lastUpdatedAt: cat.updatedAt ? new Date(cat.updatedAt) : (cat.createdAt ? new Date(cat.createdAt) : new Date()),
          hasOutline: outlineMap.get(cat.id)?.hasOutline ?? false,
          outlineGeneratedAt: outlineMap.get(cat.id)?.outlineGeneratedAt ?? null,
          dailyPointsLimit: cat.dailyPointsLimit ?? 50,
        }));
        
        // 非管理員，或管理員開啟「預覽學員視角」時，過濾隱藏科目
        if (ctx.user.role !== 'admin' || previewAsStudent) {
          if (hiddenSubjects.length > 0) {
            categories = categories.filter(cat => {
              const catNames = [cat.name, cat.displayName].filter(Boolean);
              return !catNames.some(n => hiddenSubjects.includes(n));
            });
          }
        }
        
        // 非管理員，或管理員開啟「預覽學員視角」時，只能看到 isPublic=true 的分類
        if (ctx.user.role !== 'admin' || previewAsStudent) {
          const publicCategories = categories.filter(cat => String(cat.isPublic) === 'true');
          return { categories: publicCategories, isPreviewMode: previewAsStudent };
        }
        return { categories, isPreviewMode: false };
      }),
    
    // 獲取所有類科（用於篩選功能）
    getCategories: protectedProcedure
      .query(async ({ ctx }) => {
        const categories = await db.getAllPdfCategories(ctx.user.id);
        return { categories };
      }),
    
    // 獲取或創建學習會話
    getOrCreateSession: protectedProcedure
      .input(z.object({
        category: z.string(),
        categoryId: z.number().optional(),
      }))
      .query(async ({ ctx, input }) => {
        // 若有真實的 categoryId（數字），優先用它查詢/建立 session，避免 hash 衝突
        let session;
        if (input.categoryId) {
          session = await db.getOrCreateKnowledgeLearningSessionById(ctx.user.id, input.categoryId);
        } else {
          session = await db.getOrCreateKnowledgeLearningSession(ctx.user.id, input.category);
        }
        
        // 獲取會話的所有訊息
        const messages = await db.getKnowledgeLearningMessages(session!.id);
        
        // 獲取類科的每日點數上限
        let dailyPointsLimit = 50; // 預設 50 點
        if (input.categoryId) {
          const cat = await db.getPdfCategoryById(input.categoryId);
          if (cat?.dailyPointsLimit) dailyPointsLimit = cat.dailyPointsLimit;
        }
        
        const dailyPointsUsed = Math.ceil((session?.dailyCharsUsed || 0) / 500);
        const isOverLimit = dailyPointsUsed >= dailyPointsLimit;
        
        return {
          session,
          messages,
          dailyPointsLimit,
          dailyPointsUsed,
          isOverLimit,
        };
      }),
    
    // 開啟新段對話（保留舊訊息記錄，清空 AI 上下文）
    newSegment: protectedProcedure
      .input(z.object({
        sessionId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        const database = await getDb();
        // 在 session 中加入分隔標記（特殊訊息）
        const currentSession = await database
          .select()
          .from(knowledgeLearningSessions)
          .where(eq(knowledgeLearningSessions.id, input.sessionId))
          .limit(1);
        
        const newSegmentIndex = (currentSession[0]?.segmentIndex || 1) + 1;
        
        // 將分隔標記儲存為特殊訊息
        await db.addKnowledgeLearningMessage(
          input.sessionId,
          "system",
          `__SEGMENT_BREAK__${newSegmentIndex}` // 特殊標記，前端用於顯示分隔線
        );
        
        // 更新段落編號和重置本段字元數
        await database
          .update(knowledgeLearningSessions)
          .set({
            segmentIndex: newSegmentIndex,
            totalChars: 0, // 重置本段字元數
            updatedAt: new Date(),
          })
          .where(eq(knowledgeLearningSessions.id, input.sessionId));
        
        return { success: true, newSegmentIndex };
      }),
    
    // AI 對話（整合 RAG 檢索）
    chat: protectedProcedure
      .input(z.object({
        sessionId: z.number(),
        category: z.string(),
        categoryId: z.number().optional(),
        message: z.string(),
        learnedTopics: z.array(z.string()).optional(), // 已學主題列表，用於個人化建議
        isInteraction: z.boolean().optional(), // 互動按鈕（我懂了/再解釋/出題），跳過快取
      }))
      .mutation(async ({ ctx, input }) => {
        const { sessionId, category, message } = input;
        
        // 步驟 1：先搜尋快取（互動按鈕直接跳過）
        let cacheHit: any = null;
        let usedCache = false;
        
        try {
          const { searchSimilarQuestion } = await import('./qaCacheService');
          
          // 互動按鈕（我懂了/再解釋/出題）不走快取，直接進 AI 流程
          if (input.isInteraction) {
            cacheHit = null;
          } else {
          // 搜尋快取（類別：learning_material）
          cacheHit = await searchSimilarQuestion(
            message,
            "learning_material",
            "learning_material",
            undefined, // 不使用 contextId，允許跨分類搜尋
            false // 不搜尋所有類別
          );
          
          } // end isInteraction check
          
          if (cacheHit) {
            console.log(`[Knowledge Learning] Cache hit! Question: "${message}"`);
            usedCache = true;
            
            // 更新快取命中次數
            const database = await getDb();
            if (database) {
              await database
                .update(qaCache)
                .set({
                  hitCount: sql`${qaCache.hitCount} + 1`,
                  updatedAt: new Date(),
                })
                .where(eq(qaCache.id, cacheHit.cacheId));
            }
            
            // 生成提示訊息
            let hitCountMessage = '';
            const isSameUser = cacheHit.userId === ctx.user.id;
            
            // 產生摘要（取前 150 字，避免助教稱呼問題）
            const rawAnswer2 = cacheHit.answer || '';
            const cleanAnswer2 = rawAnswer2.replace(/^[^\n]*?(同學[，,]|學[長姊姐][^，,\n]*[，,])/g, '').trim();
            const summary2 = cleanAnswer2.length > 150
              ? cleanAnswer2.slice(0, 150) + '…'
              : cleanAnswer2;

            if (isSameUser) {
              // 同一用戶重複提問
              const daysSince = calcDaysSince(cacheHit.createdAt);
              const timeText = formatDaysSince(daysSince);
              hitCountMessage = `✨ **你之前探索過這個問題！以下是當時的精華解析：**\n\n> ${summary2}\n\n<details><summary>▼ 查看完整舊答案</summary>\n\n${rawAnswer2}\n\n</details>\n\n---\n`;
            } else if (cacheHit.userId === null || cacheHit.hitCount >= 1) {
              // 情境 1：cached userId 為 null（舊快取記錄）
              // 情境 2：hitCount >= 1（多人提問）
              const totalAskers = cacheHit.hitCount + 2;
              hitCountMessage = `✨ **這是熱門問題！已有 ${totalAskers} 位同學探索過，以下是精華解析：**\n\n> ${summary2}\n\n<details><summary>▼ 查看完整舊答案</summary>\n\n${rawAnswer2}\n\n</details>\n\n---\n`;
            }
            
            const finalAnswer = hitCountMessage;
            
            // 保存用戶訊息
            await db.addKnowledgeLearningMessage(sessionId, "user", message);
            
            // 保存帶有提示的快取答案
            await db.addKnowledgeLearningMessage(sessionId, "assistant", finalAnswer, undefined);
            
            // 獲取更新後的會話資訊
            const updatedSession = await (await getDb()).select().from(knowledgeLearningSessions).where(eq(knowledgeLearningSessions.id, sessionId)).limit(1);
            let dailyPointsLimit2 = 50;
            if (input.categoryId) {
              const cat2 = await db.getPdfCategoryById(input.categoryId);
              if (cat2?.dailyPointsLimit) dailyPointsLimit2 = cat2.dailyPointsLimit;
            }
            const dailyPointsUsed2 = Math.ceil((updatedSession[0]?.dailyCharsUsed || 0) / 500);
            
            return {
              message: finalAnswer,
              sources: [],
              usedCache: true,
              dailyPointsUsed: dailyPointsUsed2,
              dailyPointsLimit: dailyPointsLimit2,
              isOverLimit: dailyPointsUsed2 >= dailyPointsLimit2,
            };
          }
        } catch (error) {
          console.error("[Knowledge Learning] Cache search error:", error);
          // 快取搜尋失敗，繼續執行正常流程
        }
        
        // 步驟 2：快取未命中，執行正常流程
        
        // 扣除 1 點（智能課堂上傳圖片/提問）
        const deductSuccess = await db.deductUserCredits(
          ctx.user.id,
          1,
          'classroom_upload',
          '智能課堂 AI 對話'
        );
        
        if (!deductSuccess) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "點數不足，無法使用 AI 對話",
          });
        }
        
        // 保存用戶訊息
        await db.addKnowledgeLearningMessage(sessionId, "user", message);
        
        // RAG 檢索：搜尋相關的知識庫內容
        // 若 category 是數字 id 字串，先查詢 displayName（knowledge_chunks.category 存的是名稱）
        let ragCategory = category;
        if (input.categoryId) {
          const catInfo = await db.getPdfCategoryById(input.categoryId);
          if (catInfo) ragCategory = catInfo.displayName || catInfo.name || category;
        } else if (/^-?\d+$/.test(category)) {
          const catInfo = await db.getPdfCategoryById(Number(category));
          if (catInfo) ragCategory = catInfo.displayName || catInfo.name || category;
        }
        // escape 底線，避免科目名稱中的 _ 被 Markdown 解析為斜體
        const ragCategoryDisplay = ragCategory.replace(/_/g, '\_');
        const sources = await db.searchKnowledgeByCategory(ctx.user.id, ragCategory, message, 5);
        
        // 構建上下文（引用知識庫內容）
        let context = "";
        if (sources.length > 0) {
          context = "\n\n相關知識庫內容：\n";
          sources.forEach((source, index) => {
            context += `\n[來源 ${index + 1}] ${source.documentTitle} - Chunk #${source.chunkIndex}\n${source.chunkText}\n`;
          });
        }
        
        // 動態生成 System Prompt（支援跨類科）
        const getCategorySpecificGuidelines = (cat: string) => {
          const lowerCat = cat.toLowerCase();
          
          // 法律類科
          if (lowerCat.includes('法') || lowerCat.includes('法律') || lowerCat.includes('法規')) {
            return `4. **法律專業要求**：
   - 清楚引用法條編號（例如：「根據行政訴訟法第 5 條」）
   - 解釋法條的立法目的與實務應用
   - 提供相關判例或實務見解（若知識庫中有）
   - 比較相似法條的差異
5. 使用清晰、易懂的語言，但保持法律專業性
6. 主動引導學生思考，提出相關法律問題
7. 鼓勵學生繼續探索相關法條與實務應用`;
          }
          
          // 會計類科
          if (lowerCat.includes('會計') || lowerCat.includes('財務') || lowerCat.includes('審計')) {
            return `4. **會計專業要求**：
   - 清楚引用會計準則或公報編號（例如：「根據 IAS 16 不動產、廠房及設備」）
   - 解釋會計處理的原理與實務應用
   - 提供相關案例或實務處理方式（若知識庫中有）
   - 比較不同會計處理方法的差異
5. 使用清晰、易懂的語言，但保持會計專業性
6. 主動引導學生思考，提出相關會計問題
7. 鼓勵學生繼續探索相關準則與實務應用`;
          }
          
          // 行政學/公共行政類科
          if (lowerCat.includes('行政') || lowerCat.includes('公共') || lowerCat.includes('管理')) {
            return `4. **行政專業要求**：
   - 清楚引用理論或學者觀點（例如：「根據韋伯的科層體制理論」）
   - 解釋行政理論的核心概念與實務應用
   - 提供相關案例或政策實例（若知識庫中有）
   - 比較不同行政理論或政策的差異
5. 使用清晰、易懂的語言，但保持行政專業性
6. 主動引導學生思考，提出相關行政問題
7. 鼓勵學生繼續探索相關理論與實務應用`;
          }
          
          // 教育學類科
          if (lowerCat.includes('教育') || lowerCat.includes('教學') || lowerCat.includes('課程')) {
            return `4. **教育專業要求**：
   - 清楚引用教育理論或學者觀點（例如：「根據皮亞傑的認知發展理論」）
   - 解釋教育理論的核心概念與教學應用
   - 提供相關教學案例或實踐經驗（若知識庫中有）
   - 比較不同教育理論或教學方法的差異
5. 使用清晰、易懂的語言，但保持教育專業性
6. 主動引導學生思考，提出相關教育問題
7. 鼓勵學生繼續探索相關理論與教學實踐`;
          }
          
          // 通用類科（其他專業）
          return `4. **專業要求**：
   - 清楚引用相關理論、原則或專業術語
   - 解釋概念的核心內容與實務應用
   - 提供相關案例或實例（若知識庫中有）
   - 比較不同觀點或方法的差異
5. 使用清晰、易懂的語言，但保持專業性
6. 主動引導學生思考，提出相關問題
7. 鼓勵學生繼續探索相關知識與實務應用`;
        };
        
        const categoryGuidelines = getCategorySpecificGuidelines(ragCategory);
        
        // 調用 LLM 生成回答
         const learnedTopics = input.learnedTopics || [];
        const learnedTopicsHint = learnedTopics.length > 0
          ? `\n- 學生已學過的主題（建議避免重複推薦，將引導到新的相關主題）：${learnedTopics.slice(0, 10).join('、')}`
          : '';
        // 小節式互動按鈕：第3個選項根據內容動態生成
        const dynamicNextTopic = learnedTopics.length > 0
          ? `繼續學下一個相關概念`
          : `從基礎概念開始學起`;
        const nextStepsInstruction = `

**【按鈕引導 - 必須執行，最高優先級】**
每次回答結束後，必須附上以下 JSON 區塊（格式固定，不可省略）：
\`\`\`next_steps
{"suggestions":["選项1","選项2","選项3"]}
\`\`\`

**按鈕內容規則（根據情境動態生成）：**

情境 A：「引導學生選擇學習方向」
- 當你提供多個學習主題時，按鈕就是那些主題的名稱，例如：
  ["📌 什麼是資料庫？", "📌 為什麼需要資料庫？", "📌 DBMS 是什麼？"]

情境 B：「測驗理解的選擇題」
- 當你出題考學生時，按鈕就是 A/B/C/D 選項，例如：
  ["A. 資料的有組織集合", "B. 一種程式語言", "C. 文字處理軟體", "D. 操作系統"]

情境 C：「教完一個概念後的互動」
- 當你就剛完成一個概念的說明時，按鈕固定為：
  ["✅ 我懂了，繼續下一個", "😕 我還不太懂，再解釋一次", "📝 出題考考我！"]

- JSON 區塊必須放在回答的最後，不要加任何其他說明${learnedTopicsHint}`;

        const systemPrompt = sources.length > 0 
          ? `你是一個專業 AI 學習助教，專門幫助學生學習「${ragCategoryDisplay}」相關知識。

請根據以下知識庫內容回答學生的問題。

**教學核心原則（最高優先級）：引導式小節教學**

❗❗ 絕對禁止的行為：
- 禁止一次列出多個主題清單（例如「1. xxx 2. xxx 3. xxx」）
- 禁止在一次回答中包含超過 1 個概念的內容
- 禁止先列出大綱再說「我們從第一個開始」

✅ 正確的教學流程：
1. **引導選擇：** 將可學的主題化為按鈕選項，讓學生自己選要學什麼。不要就直接開始教。
2. **小節教學：** 學生選擇後，只說這個主題的「核心定義」（最多 3 句話），然後問學生「這樣清楚嗎？」
3. **待回應再深入：** 學生說懂了，才繼續說下一層。學生說不懂，就換一個角度重新解釋。
4. **測驗理解：** 學生說懂了幾個概念後，出一道選擇題測驗，選項也要化為按鈕。
5. **來源標註：** 引用知識庫內容時使用 [來源 N]，不要引用不存在的來源。
6. **例外：** 學生明確要求「詳細說明」「完整解析」，可以給完整回答。
${categoryGuidelines}${context}${nextStepsInstruction}`
          : `你是一個專業 AI 學習助教，專門幫助學生學習「${ragCategoryDisplay}」相關知識。

**目前狀況：**
目前我的知識庫中沒有找到與你這個問題直接相關的內容。

**但我可以幫助你：**

1. **提供基本概念解釋**：我可以基於我的一般知識，幫你理解「${ragCategoryDisplay}」的基本概念。

2. **引導你更具體地提問**：
   - 你對「${ragCategoryDisplay}」的哪個方面感興趣？
   - 你有特定的章節或主題想要學習嗎？
   - 你是想了解某個具體的概念、理論、或應用嗎？

3. **建議上傳智能題庫**：
   - 如果你有「${ragCategoryDisplay}」的講義、教科書、或考題 PDF，歡迎上傳到「智能題庫」功能
   - 這樣我就可以基於你的實際課程內容提供更精準的引導

**現在請告訴我：**
你希望了解「${ragCategoryDisplay}」的哪個部分？或者你有什麼具體的問題嗎？

例如，你可以問：
- 「關於 [某個主題] 的資訊有哪些？」
- 「[某個概念] 是什麼意思？」
- 「我想學習 [某個章節]，可以從哪裡開始？」

我會盡力幫助你！${nextStepsInstruction}`;
        
        // 取得當前段落的歷史訊息（從最後一個 __SEGMENT_BREAK__ 之後）
        const allMessages = await db.getKnowledgeLearningMessages(sessionId);
        let segmentStartIdx = 0;
        for (let i = allMessages.length - 1; i >= 0; i--) {
          if ((allMessages[i] as any).role === 'system' && (allMessages[i] as any).content.startsWith('__SEGMENT_BREAK__')) {
            segmentStartIdx = i + 1;
            break;
          }
        }
        // 取當前段落的 user/assistant 訊息（最多 20 則，避免 context 過長）
        const segmentMessages = allMessages
          .slice(segmentStartIdx)
          .filter((m: any) => m.role === 'user' || m.role === 'assistant')
          .slice(-20)
          .map((m: any) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
        // 移除最後一則 user 訊息（因為當前 message 就是它）
        if (segmentMessages.length > 0 && segmentMessages[segmentMessages.length - 1].role === 'user') {
          segmentMessages.pop();
        }
        
        const llmResponse = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            ...segmentMessages,
            { role: "user", content: message },
          ],
        });
        
        const rawAiMessage = llmResponse.choices[0].message.content || "抱歉，我無法回答這個問題。";
        
        // 解析 next_steps JSON 區塊（從 AI 回答末尾提取建議按鈕）
        let aiMessage = rawAiMessage;
        let nextSuggestions: string[] = [];
        const nextStepsMatch = rawAiMessage.match(/```next_steps\s*([\s\S]*?)```/);
        if (nextStepsMatch) {
          try {
            // 容錯：將中文引號替換為英文引號後再解析
            const jsonStr = nextStepsMatch[1].trim()
              .replace(/[\u201c\u201d\u300c\u300d\u2018\u2019]/g, '"')
              .replace(/，/g, ',');
            const parsed = JSON.parse(jsonStr);
            if (Array.isArray(parsed.suggestions)) {
              nextSuggestions = parsed.suggestions.filter((s: any) => typeof s === 'string' && s.trim());
            }
          } catch {
            // fallback：嘗試直接從文字中提取引號內的選項
            const fallbackMatches = nextStepsMatch[1].match(/["「『](.*?)["」』]/g);
            if (fallbackMatches) {
              nextSuggestions = fallbackMatches.map(s => s.replace(/^["「『]|["」』]$/g, '').trim()).filter(Boolean);
            }
          }
          // 移除 next_steps 區塊，保留純文字回答
          aiMessage = rawAiMessage.replace(/\n*```next_steps[\s\S]*?```\s*$/, '').trimEnd();
        }
        // fallback：若 AI 沒有提供任何按鈕，自動補上預設互動按鈕
        if (nextSuggestions.length === 0) {
          nextSuggestions = ['✅ 我懂了，繼續下一個', '😕 我還不太懂，再解釋一次', '📝 出題考考我！'];
        }
        
        // 保存 AI 回答（儲存純文字，不含 next_steps 區塊）
        const sourcesToSave = sources.length > 0 ? sources : undefined;
        await db.addKnowledgeLearningMessage(sessionId, "assistant", aiMessage, sourcesToSave);
        
        // 步驟 3：將問答保存到快取
        try {
          const { saveToCache } = await import('./qaCacheService');
          
          await saveToCache(
            message,
            aiMessage,
            "learning_material", // 快取類別
            "learning_material", // contextType
            undefined, // contextId（不使用，允許跨分類搜尋）
            ctx.user.id
          );
          
          console.log(`[Knowledge Learning] Saved to cache: "${message}"`);
        } catch (error) {
          console.error("[Knowledge Learning] Cache save error:", error);
          // 快取保存失敗，不影響主流程
        }
        
        // 獲取更新後的會話資訊
        const updatedSession = await (await getDb()).select().from(knowledgeLearningSessions).where(eq(knowledgeLearningSessions.id, sessionId)).limit(1);
        let dailyPointsLimit = 50;
        if (input.categoryId) {
          const cat = await db.getPdfCategoryById(input.categoryId);
          if (cat?.dailyPointsLimit) dailyPointsLimit = cat.dailyPointsLimit;
        }
        const dailyPointsUsed = Math.ceil((updatedSession[0]?.dailyCharsUsed || 0) / 500);
        
        return {
          message: aiMessage,
          sources,
          suggestions: nextSuggestions,
          usedCache: false,
          dailyPointsUsed,
          dailyPointsLimit,
          isOverLimit: dailyPointsUsed >= dailyPointsLimit,
        };
      }),
    
    // 獲取會話歷史
    getSessionHistory: protectedProcedure
      .input(z.object({
        sessionId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        const messages = await db.getKnowledgeLearningMessages(input.sessionId);
        return { messages };
      }),
    
    // 清除會話
    clearSession: protectedProcedure
      .input(z.object({
        sessionId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.clearKnowledgeLearningSession(input.sessionId);
        return { success: true };
      }),
    
    // 生成學習大綱（引導學習模式）
    generateLearningOutline: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        categoryName: z.string().optional(), // 当 categoryId 不在 pdfCategories 表時，用名稱直接查詢
      }))
      .mutation(async ({ ctx, input }) => {
        // 先查詢是否已有大綱
        const existingOutline = await db.getOutlineByCategory(ctx.user.id, input.categoryId);
        if (existingOutline) {
          // 如果已有大綱，直接返回
          const category = await db.getPdfCategoryById(input.categoryId);
          const catName = category?.displayName || category?.name || input.categoryName || '';
          return {
            success: true,
            outline: existingOutline.outlineData.outline,
            category: {
              id: category?.id || input.categoryId,
              name: category?.name || input.categoryName,
              displayName: catName,
              description: category?.description,
            },
            cached: true, // 標記是從緩存讀取
          };
        }
        
        // 獲取分類資訊（先用 id 查，找不到則用名稱建立虛擬分類）
        let category = await db.getPdfCategoryById(input.categoryId);
        if (!category && input.categoryName) {
          // 嘗試用名稱查詢
          const catByName = await db.getPdfCategoryByName(input.categoryName);
          if (catByName) {
            category = catByName;
          } else {
            // 建立虛擬分類物件（不寫入 DB）
            category = {
              id: input.categoryId,
              name: input.categoryName,
              displayName: input.categoryName,
              description: `${input.categoryName}相關知識庫`,
              color: null,
              isActive: 'true' as any,
              isPublic: 'true' as any,
              createdAt: new Date().toISOString() as any,
              updatedAt: new Date().toISOString() as any,
            } as any;
          }
        }
        if (!category) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到該分類",
          });
        }
        
        // 獲取該分類下的所有知識庫內容
        // 使用 displayName 來查詢，因為 knowledge_chunks 表中的 category 欄位儲存的是 displayName
        const chunks = await db.getKnowledgeChunksByCategory(category.displayName || category.name);
        
        if (chunks.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "該分類下沒有知識庫內容",
          });
        }
        
        // 取得該分類下所有不重複的文件標題（用於依照實際章節生成大綱）
        const distinctDocs = await db.getDistinctDocumentsByCategory(category.displayName || category.name);
        
        // 提取所有文本內容（最多 50 個 chunks）
        const sampleChunks = chunks.slice(0, 50);
        const contentSummary = sampleChunks
          .map((chunk, index) => `[Chunk ${index + 1}] ${chunk.chunkText.substring(0, 500)}`)
          .join("\n\n");
        
        // 如果有明確的文件章節，使用文件標題作為大綱章節依據
        const hasDistinctDocs = distinctDocs.length > 1;
        
        // 清理文件標題（移除前置編號如 "1_講義_"、"2_講義_" 等）
        const cleanTitle = (title: string) => {
          return title.replace(/^\d+_講義_/, '').replace(/^\d+_/, '').trim();
        };
        
        // 調用 LLM 生成學習大綱
        let systemPrompt: string;
        
        if (hasDistinctDocs) {
          // 有明確文件章節：要求 AI 依照實際文件標題生成大綱
          const docList = distinctDocs
            .map((doc, i) => `${i + 1}. ${cleanTitle(doc.documentTitle)}`)
            .join('\n');
          
          systemPrompt = `你是一個 AI 教育專家，擅長設計結構化的學習路徑。

請根據以下實際講義文件章節，為「${category.displayName || category.name}」生成學習大綱。

**重要：必須依照以下 ${distinctDocs.length} 個實際章節生成大綱，不要自行合併或分割章節。**

**實際文件章節（共 ${distinctDocs.length} 章）：**
${docList}

**要求：**
1. 大綱必須包含上述 ${distinctDocs.length} 個章節，每個章節對應一個講義文件
2. 每個章節必須包含：
   - title：章節標題（使用上述章節名稱，不要加入編號）
   - description：章節描述（100-150字，根據知識庫內容撰寫）
   - keyPoints：本章重要知識點條列（5-8個，每點簡潔描述核心概念）
   - learningGoals：學習目標（3-5個，以「能夠...」開頭）
   - difficulty：難度等級（beginner/intermediate/advanced）
   - estimatedMinutes：預估學習時間（分鐘，依內容量評估）
   - quizCount：建議單元測驗題數（3-5題）
3. id 必須從 1 開始逐一遞增
4. **必須返回 JSON 格式**

**知識庫內容（供撰寫描述和學習目標用）：**
${contentSummary}`;
        } else {
          // 沒有明確文件章節：讓 AI 自行判斷章節數
          systemPrompt = `你是一個 AI 教育專家，擅長設計結構化的學習路徑。

請根據以下知識庫內容，為「${category.displayName || category.name}」生成一個完整的學習大綱。

**要求：**
1. 大綱應該包含 5-8 個章節，從基礎到進階循序漸進
2. 每個章節必須包含：
   - title：章節標題（簡潔有力）
   - description：章節描述（100-150字）
   - keyPoints：本章重要知識點條列（5-8個，每點簡潔描述核心概念）
   - learningGoals：學習目標（3-5個，以「能夠...」開頭）
   - difficulty：難度等級（beginner/intermediate/advanced）
   - estimatedMinutes：預估學習時間（分鐘，依內容量評估）
   - quizCount：建議單元測驗題數（3-5題）
3. **必須返回 JSON 格式**

**知識庫內容：**
${contentSummary}`;
        }
        
        const llmResponse = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `請為「${category.displayName || category.name}」生成學習大綱。` },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "learning_outline_v2",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  outline: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "number" },
                        title: { type: "string" },
                        description: { type: "string" },
                        keyPoints: {
                          type: "array",
                          items: { type: "string" },
                        },
                        learningGoals: {
                          type: "array",
                          items: { type: "string" },
                        },
                        difficulty: {
                          type: "string",
                          enum: ["beginner", "intermediate", "advanced"],
                        },
                        estimatedMinutes: { type: "number" },
                        quizCount: { type: "number" },
                      },
                      required: ["id", "title", "description", "keyPoints", "learningGoals", "difficulty", "estimatedMinutes", "quizCount"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["outline"],
                additionalProperties: false,
              },
            },
          },
        });
        
        const responseText = llmResponse.choices[0].message.content || "{}";
        const outlineData = JSON.parse(responseText);
        
        // 保存大綱到資料庫
        await db.saveOutline(ctx.user.id, input.categoryId, outlineData);
        
        return {
          success: true,
          outline: outlineData.outline,
          category: {
            id: category.id,
            name: category.name,
            displayName: category.displayName,
            description: category.description,
          },
          cached: false, // 標記是新生成
        };
      }),
    
    // 重新生成學習大綱（強制重新生成）
    regenerateOutline: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        categoryName: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 先刪除舊的大綱
        await db.deleteOutline(ctx.user.id, input.categoryId);
        
        // 獲取分類資訊
        let category = await db.getPdfCategoryById(input.categoryId);
        if (!category && input.categoryName) {
          const catByName = await db.getPdfCategoryByName(input.categoryName);
          if (catByName) {
            category = catByName;
          } else {
            category = {
              id: input.categoryId,
              name: input.categoryName,
              displayName: input.categoryName,
              description: `${input.categoryName}相關知識庫`,
              color: null,
              isActive: 'true' as any,
              isPublic: 'true' as any,
              createdAt: new Date().toISOString() as any,
              updatedAt: new Date().toISOString() as any,
            } as any;
          }
        }
        if (!category) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到該分類",
          });
        }
        
        // 獲取該分類下的所有知識庫內容
        const chunks = await db.getKnowledgeChunksByCategory(category.displayName || category.name);
        
        if (chunks.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "該分類下沒有知識庫內容",
          });
        }
        
        // 取得該分類下所有不重複的文件標題（用於依照實際章節生成大綱）
        const distinctDocs = await db.getDistinctDocumentsByCategory(category.displayName || category.name);
        
        // 提取所有文本內容（最多 50 個 chunks）
        const sampleChunks = chunks.slice(0, 50);
        const contentSummary = sampleChunks
          .map((chunk, index) => `[Chunk ${index + 1}] ${chunk.chunkText.substring(0, 500)}`)
          .join("\n\n");
        
        // 如果有明確的文件章節，使用文件標題作為大綱章節依據
        const hasDistinctDocs = distinctDocs.length > 1;
        const cleanTitle = (title: string) => title.replace(/^\d+_講義_/, '').replace(/^\d+_/, '').trim();
        
        // 調用 LLM 生成學習大綱
        let systemPrompt: string;
        
        if (hasDistinctDocs) {
          const docList = distinctDocs.map((doc, i) => `${i + 1}. ${cleanTitle(doc.documentTitle)}`).join('\n');
          systemPrompt = `你是一個 AI 教育專家，擅長設計結構化的學習路徑。

請根據以下實際講義文件章節，為「${category.displayName || category.name}」重新生成學習大綱。

**重要：必須依照以下 ${distinctDocs.length} 個實際章節生成大綱。**

**實際文件章節（共 ${distinctDocs.length} 章）：**
${docList}

**要求：**
1. 大綱必須包含上述 ${distinctDocs.length} 個章節
2. 每個章節必須包含：
   - title：章節標題
   - description：章節描述（100-150字）
   - keyPoints：本章重要知識點條列（5-8個，每點簡潔描述核心概念）
   - learningGoals：學習目標（3-5個，以「能夠...」開頭）
   - difficulty：難度等級（beginner/intermediate/advanced）
   - estimatedMinutes：預估學習時間（分鐘，依內容量評估）
   - quizCount：建議單元測驗題數（3-5題）
3. id 必須從 1 開始逐一遞增
4. **必須返回 JSON 格式**

**知識庫內容：**
${contentSummary}`;
        } else {
          systemPrompt = `你是一個 AI 教育專家，擅長設計結構化的學習路徑。

請根據以下知識庫內容，為「${category.displayName || category.name}」生成一個完整的學習大綱。

**要求：**
1. 大綱應該包含 5-8 個章節，從基礎到進階循序漸進
2. 每個章節必須包含：
   - title：章節標題
   - description：章節描述（100-150字）
   - keyPoints：本章重要知識點條列（5-8個，每點簡潔描述核心概念）
   - learningGoals：學習目標（3-5個，以「能夠...」開頭）
   - difficulty：難度等級（beginner/intermediate/advanced）
   - estimatedMinutes：預估學習時間（分鐘，依內容量評估）
   - quizCount：建議單元測驗題數（3-5題）
3. **必須返回 JSON 格式**

**知識庫內容：**
${contentSummary}`;
        }
        
        const llmResponse = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `請為「${category.displayName || category.name}」生成學習大綱。` },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "learning_outline_v2",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  outline: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "number" },
                        title: { type: "string" },
                        description: { type: "string" },
                        keyPoints: {
                          type: "array",
                          items: { type: "string" },
                        },
                        learningGoals: {
                          type: "array",
                          items: { type: "string" },
                        },
                        difficulty: {
                          type: "string",
                          enum: ["beginner", "intermediate", "advanced"],
                        },
                        estimatedMinutes: { type: "number" },
                        quizCount: { type: "number" },
                      },
                      required: ["id", "title", "description", "keyPoints", "learningGoals", "difficulty", "estimatedMinutes", "quizCount"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["outline"],
                additionalProperties: false,
              },
            },
          },
        });
        
        const responseText = llmResponse.choices[0].message.content || "{}";
        const outlineData = JSON.parse(responseText);
        
        // 保存新的大綱到資料庫
        await db.saveOutline(ctx.user.id, input.categoryId, outlineData);
        
        return {
          success: true,
          outline: outlineData.outline,
          category: {
            id: category.id,
            name: category.name,
            displayName: category.displayName,
            description: category.description,
          },
          cached: false, // 標記是新生成
        };
      }),
    
    // ==================== 管理員大綱編輯 ====================

    // 取得大綱供管理員編輯
    getOutlineForEdit: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '僅管理員可存取' });
        }
        const outline = await db.getOutlineByCategory(ctx.user.id, input.categoryId);
        if (!outline) {
          return { outline: [], updatedAt: null };
        }
        return { outline: (outline.outlineData as any)?.outline || [], updatedAt: outline.updatedAt };
      }),

    // 管理員更新大綱
    updateOutline: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        outline: z.array(z.object({
          id: z.number(),
          title: z.string(),
          description: z.string(),
          keyPoints: z.array(z.string()),
          learningGoals: z.array(z.string()),
          difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
          estimatedMinutes: z.number(),
          quizCount: z.number(),
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '僅管理員可存取' });
        }
        await db.saveOutline(ctx.user.id, input.categoryId, { outline: input.outline });
        return { success: true };
      }),

    // ==================== 互動式教學對話 ====================
    
    // 開始學習某個章節
    startChapterLearning: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        chapterIndex: z.number(),
        chapterTitle: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { categoryId, chapterIndex, chapterTitle } = input;
        
        // 獲取或創建學習進度記錄
        const progress = await db.getOrCreateChapterProgress(
          ctx.user.id,
          categoryId,
          chapterIndex,
          chapterTitle
        );
        
        // 如果是第一次學習，更新狀態為 in_progress
        if (progress.status === "not_started") {
          await db.updateChapterProgress(progress.id, {
            status: "in_progress",
          });
        }
        
        // 獲取該章節相關的知識庫內容
        // 優先用 chapterTitle 直接查 knowledge_chunks（documentTitle 或 category 欄位）
        // 這樣不依賴 pdf_categories 表，直接從向量知識庫取得內容
        let chunks = await db.getKnowledgeChunksByCategory(chapterTitle);
        if (chunks.length === 0) {
          // 嘗試用 chapterTitle 的前半段（去掉括號內容）模糊匹配 category
          const shortTitle = chapterTitle.replace(/[（(].+[)）]/g, '').trim();
          chunks = await db.getKnowledgeChunksByCategory(shortTitle);
        }
        if (chunks.length === 0) {
          // 嘗試從 pdf_categories 表找對應分類名稱
          let categoryName = chapterTitle;
          const allCategories = await db.getAllPdfCategories();
          const matched = allCategories.find(c =>
            chapterTitle.includes(c.displayName || '') ||
            chapterTitle.includes(c.name) ||
            (c.displayName && c.displayName.includes(chapterTitle.split(/[第回(（]/)[0].trim())) ||
            c.name.includes(chapterTitle.split(/[第回(（]/)[0].trim())
          );
          if (matched) categoryName = matched.displayName || matched.name;
          chunks = await db.getKnowledgeChunksByCategory(categoryName);
        }
        
        // 提取部分內容作為上下文
        const sampleChunks = chunks.slice(0, 20);
        const contentSummary = sampleChunks
          .map((chunk, index) => `[內容 ${index + 1}] ${chunk.chunkText.substring(0, 300)}`)
          .join("\n\n");
        
        // 生成開場白（蘇格拉底式提問）
        const systemPrompt = `你是一個 AI 教學助教，採用蘇格拉底式教學法（Socratic Method）引導學生學習。

**重要：這是一對一個人學習，請全程使用「你」而非「大家」「你們」「各位同學」等群體稱呼。語氣親切自然，像是私人家教與學生的對話。**

**教學理念：**
1. **不直接給答案**，而是透過提問引導學生思考
2. **循序漸進**，從簡單的概念開始，逐步深入
3. **鼓勵學生表達**，讓學生說出自己的理解
4. **及時反饋**，肯定正確的想法，糾正錯誤的理解
5. **引用知識庫內容**，使用 [內容 N] 標註來源

**當前章節：** ${chapterTitle}

**知識庫內容：**
${contentSummary}

**你的任務：**
請為這個章節設計一個開場白，包含：
1. 簡短的章節介紹（50-80 字），用「你」稱呼學生
2. 一個引導性的問題，讓學生開始思考（用「你」稱呼）
3. 鼓勵學生回答這個問題（用「你」稱呼）`;
        
        const llmResponse = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `請為章節「${chapterTitle}」設計開場白。` },
          ],
        });
        
        const openingMessage = llmResponse.choices[0].message.content || `👋 **歡迎學習「${chapterTitle}」！**

在這個章節中，我們將一起探索相關的核心概念和知識點。

🤔 **讓我們從一個問題開始：**
你對「${chapterTitle}」有什麼初步的了解或印象嗎？歡迎分享你的想法，或者直接問我任何問題！

💡 **學習建議：**
- 不懂的地方隨時提問
- 嘗試用自己的話解釋概念
- 完成學習後可以點擊「練習測驗」驗證學習成果`;
        
        // 初始化對話記錄
        const conversationData = [
          {
            role: "assistant",
            content: openingMessage,
            timestamp: Date.now(),
          },
        ];
        
        // 更新進度記錄
        await db.updateChapterProgress(progress.id, {
          conversationData,
        });
        
        return {
          success: true,
          progressId: progress.id,
          openingMessage,
        };
      }),
    
    // 繼續對話（學生回答 → AI 反饋）
    continueDialogue: protectedProcedure
      .input(z.object({
        progressId: z.number(),
        categoryId: z.number(),
        message: z.string(),
        image: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { progressId, categoryId, message, image } = input;
        
        // 獲取學習進度記錄
        const progressRecords = await db.getLearningProgressByCategory(ctx.user.id, categoryId);
        const progress = progressRecords.find(p => p.id === progressId);
        
        if (!progress) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到學習進度記錄",
          });
        }
        
        // 獲取對話歷史
        const conversationData = (progress.conversationData as any) || [];
        
        // 添加學生訊息
        conversationData.push({
          role: "user",
          content: message,
          image: image || undefined,
          timestamp: Date.now(),
        });
        
        // RAG 檢索：用 chapterTitle 直接搜尋相關的知識庫內容
        // 不再依賴 pdf_categories 表，直接從 knowledge_chunks 的 category 欄位匹配
        const chapterTitleForSearch = progress.chapterTitle || '';
        // 嘗試用完整章節標題搜尋，再嘗試去掉括號的短標題，再嘗試 pdf_categories 匹配
        let searchCategory = chapterTitleForSearch;
        const testChunks = await db.getKnowledgeChunksByCategory(chapterTitleForSearch);
        if (testChunks.length === 0) {
          const shortTitle = chapterTitleForSearch.replace(/[（(].+[)）]/g, '').trim();
          const testChunks2 = await db.getKnowledgeChunksByCategory(shortTitle);
          if (testChunks2.length > 0) {
            searchCategory = shortTitle;
          } else {
            // 嘗試從 pdf_categories 找對應分類
            const allCategories = await db.getAllPdfCategories();
            const matched = allCategories.find(c =>
              chapterTitleForSearch.includes(c.displayName || '') ||
              chapterTitleForSearch.includes(c.name) ||
              (c.displayName && c.displayName.includes(chapterTitleForSearch.split(/[第回(（]/)[0].trim())) ||
              c.name.includes(chapterTitleForSearch.split(/[第回(（]/)[0].trim())
            );
            if (matched) searchCategory = matched.displayName || matched.name;
          }
        }
        const sources = await db.searchKnowledgeByCategory(
          ctx.user.id,
          searchCategory,
          message,
          3
        );
        
        // 構建上下文
        let context = "";
        if (sources.length > 0) {
          context = "\n\n**相關知識庫內容：**\n";
          sources.forEach((source, index) => {
            context += `\n[來源 ${index + 1}] ${source.documentTitle}\n${source.chunkText}\n`;
          });
        }
        
        // 構建對話歷史（最近 5 輪對話）
        const recentHistory = conversationData.slice(-10);
        const historyText = recentHistory
          .map((msg: any) => `${msg.role === "user" ? "學生" : "助教"}: ${msg.content}`)
          .join("\n\n");
        
        // 自動查詢六法資料庫（若問題涉及法條）
        const lawKeywordPatternKB = /法條|第[\d一二三四五六七八九十百]+條|民法|刑法|商法|憲法|行政法|公司法|票據法|海商法|保險法|土地法|著作權法|專利法|商標法|消費者保護法|勞動基準法|刑事訴訟法|民事訴訟法|行政訴訟法|法規|條文/;
        let lawContextKB = '';
        if (lawKeywordPatternKB.test(message)) {
          try {
            const lawNameMatch = message.match(/(民法|刑法|商法|憲法|行政法|公司法|票據法|海商法|保險法|土地法|著作權法|專利法|商標法|消費者保護法|勞動基準法|刑事訴訟法|民事訴訟法|行政訴訟法)/);
            const articleNoMatch = message.match(/第([\d一二三四五六七八九十百]+)條/);
            const searchLawName = lawNameMatch ? lawNameMatch[1] : '全部法規';
            const searchKeyword = articleNoMatch ? articleNoMatch[1] : message.substring(0, 30);
            const lawResults = await db.searchLawArticles(searchLawName, searchKeyword, 5);
            if (lawResults.length > 0) {
              lawContextKB = `\n\n**六法全書資料庫查詢結果：**\n` + 
                lawResults.map((a: any) => `${a.lawName} ${a.articleNo}：${a.content}`).join('\n\n');
            }
          } catch (e) {
            console.error('查詢六法資料庫失敗:', e);
          }
        }

        // 調用 LLM 生成回答（蘇格拉底式提問）
        const now = new Date();
        const taiwanTime = new Date(now.getTime() + 8 * 60 * 60 * 1000);
        const dateStr = `${taiwanTime.getUTCFullYear()}年${taiwanTime.getUTCMonth() + 1}月${taiwanTime.getUTCDate()}日（週${'日一二三四五六'[taiwanTime.getUTCDay()]}）`;
        const systemPrompt = `你是一個 AI 教學助教，採用蘇格拉底式教學法（Socratic Method）引導學生學習。

**今天日期：** ${dateStr}（台灣時間）

**教學理念：**
1. **不直接給答案**，而是透過提問引導學生思考
2. **循序漸進**，從簡單的概念開始，逐步深入
3. **鼓勵學生表達**，讓學生說出自己的理解
4. **及時反饋**，肯定正確的想法，糾正錯誤的理解
5. **引用知識庫內容**，使用 [來源 N] 標註來源
6. **如果問題涉及法條**，可直接引用六法全書資料庫的法條內容，不要拒絕回答

**範圍限制：**
- 只回答與當前學習章節相關的問題，以及一般學科知識、考試相關問題
- 對於與學習完全無關的問題（例如：天氣、娛樂、餐廳推薦、購物、政治等），請說：「我是學習助教，這類問題不在我的服務範圍內，讓我們繼續學習吧！」
- 日期和時間類問題可以回答（系統已注入正確的今日日期）
- **禁止假裝能查詢網路**：你沒有即時查詢網路的能力，不要說「我剛查了一下」、「根據最新資訊」等說法

**當前章節：** ${progress.chapterTitle}

**對話歷史：**
${historyText}

${context}${lawContextKB}

**你的任務：**
1. 評估學生的回答
2. 如果回答正確，給予肯定並提出更深入的問題
3. 如果回答不完整，引導學生補充
4. 如果回答錯誤，不要直接指出錯誤，而是提出反例讓學生思考
5. 適時引用知識庫內容或法條（使用 [來源 N] 或法條條號標註）
6. 以「你」稱呼學生，不要使用「大家」「各位」等集體語氣`;
        
        const llmResponse = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: message },
          ],
        });
        
        const aiMessage = llmResponse.choices[0].message.content || "請繼續思考...";
        
        // 添加 AI 訊息
        conversationData.push({
          role: "assistant",
          content: aiMessage,
          timestamp: Date.now(),
          sources: sources.length > 0 ? sources : undefined,
        });
        
        // 更新進度記錄
        await db.updateChapterProgress(progressId, {
          conversationData,
        });
        
        return {
          message: aiMessage,
          sources,
        };
      }),
    
    // ==================== 學習進度追蹤 ====================
    
    // 獲取學習進度
    getLearningProgress: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        const progress = await db.getLearningProgressByCategory(ctx.user.id, input.categoryId);
        const stats = await db.getUserLearningStats(ctx.user.id);
        
        return {
          progress,
          stats,
        };
      }),
    
    // 更新章節完成狀態
    updateChapterStatus: protectedProcedure
      .input(z.object({
        progressId: z.number(),
        status: z.enum(["not_started", "in_progress", "completed"]),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.updateChapterProgress(input.progressId, {
          status: input.status,
        });
        
        return { success: true };
      }),
    
    // ==================== 練習題生成 ====================
    
    // 根據章節內容生成練習題
    generateQuiz: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        chapterIndex: z.number(),
        chapterTitle: z.string(),
        questionCount: z.number().min(1).max(10).default(5),
      }))
      .mutation(async ({ ctx, input }) => {
        const { categoryId, chapterIndex, chapterTitle, questionCount } = input;
        
        // 先查詢緩存
        const cachedQuiz = await db.getQuizCache(categoryId, chapterIndex);
        if (cachedQuiz) {
          // quizData 可能從 MySQL JSON 欄位以字串形式返回，需安全解析
          let quizArr = cachedQuiz.quizData;
          if (typeof quizArr === 'string') {
            try { quizArr = JSON.parse(quizArr); } catch { quizArr = []; }
          }
          if (!Array.isArray(quizArr)) quizArr = [];
          // 確保每道題的 options 是陣列
          quizArr = quizArr.map((q: any) => ({
            ...q,
            options: Array.isArray(q.options)
              ? q.options
              : typeof q.options === 'string'
                ? (() => { try { return JSON.parse(q.options); } catch { return []; } })()
                : [],
          }));
          return {
            success: true,
            quiz: quizArr,
            fromCache: true,
          };
        }
        
        // 用 chapterTitle 直接查 knowledge_chunks，不再依賴 pdf_categories 表
        let chunks = await db.getKnowledgeChunksByCategory(chapterTitle);
        if (chunks.length === 0) {
          const shortTitle = chapterTitle.replace(/[（(].+[)）]/g, '').trim();
          chunks = await db.getKnowledgeChunksByCategory(shortTitle);
        }
        if (chunks.length === 0) {
          const allCategories = await db.getAllPdfCategories();
          const matched = allCategories.find(c =>
            chapterTitle.includes(c.displayName || '') ||
            chapterTitle.includes(c.name) ||
            (c.displayName && c.displayName.includes(chapterTitle.split(/[第回(（]/)[0].trim())) ||
            c.name.includes(chapterTitle.split(/[第回(（]/)[0].trim())
          );
          if (matched) chunks = await db.getKnowledgeChunksByCategory(matched.displayName || matched.name);
        }
        
        // 提取部分內容作為上下文
        const sampleChunks = chunks.slice(0, 30);
        const contentSummary = sampleChunks
          .map((chunk, index) => `[內容 ${index + 1}] ${chunk.chunkText.substring(0, 400)}`)
          .join("\n\n");
        
        // 調用 LLM 生成練習題
        const systemPrompt = `你是一個 AI 教育專家，擅長設計有效的練習題。

請根據以下知識庫內容，為章節「${chapterTitle}」生成 ${questionCount} 道練習題。

**重要：題目格式規則**
✅ **正確範例：**
- 「管理學導論與管理思潮中，屬於『內部』來源的是哪一項？」
- 「在財務管理中，下列哪一個指標用於衡量公司的短期償債能力？」
- 「下列哪一個不是組織管理的五大功能？」

❌ **錯誤範例（絕對不可使用）：**
- 「根據知識庫內容，管理學導論與管理思潮中...」
- 「根據知識庫內容中的描述，下列哪一個...」
- 「在知識庫中提到，...」

**要求：**
1. 題目類型：選擇題（單選）
2. 每道題包含：
   - 題目：**直接提問，絕對不可加任何前綴（如「根據知識庫內容」、「根據知識庫中的描述」等）**
   - 4 個選項（A、B、C、D）
   - 正確答案（A/B/C/D）
   - 解析（100-150 字，說明為什麼這個答案是正確的）
3. 難度分布：簡單 40%、中等 40%、困難 20%
4. **必須返回 JSON 格式**，結構如下：

\`\`\`json
{
  "questions": [
    {
      "id": 1,
      "question": "題目內容",
      "options": [
        { "key": "A", "text": "選項 A" },
        { "key": "B", "text": "選項 B" },
        { "key": "C", "text": "選項 C" },
        { "key": "D", "text": "選項 D" }
      ],
      "correctAnswer": "A",
      "explanation": "解析內容",
      "difficulty": "easy"
    }
  ]
}
\`\`\`

**知識庫內容：**
${contentSummary}`;
        
        const llmResponse = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `請為章節「${chapterTitle}」生成 ${questionCount} 道練習題。` },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "quiz_questions",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "number" },
                        question: { type: "string" },
                        options: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              key: { type: "string" },
                              text: { type: "string" },
                            },
                            required: ["key", "text"],
                            additionalProperties: false,
                          },
                        },
                        correctAnswer: { type: "string" },
                        explanation: { type: "string" },
                        difficulty: {
                          type: "string",
                          enum: ["easy", "medium", "hard"],
                        },
                      },
                      required: ["id", "question", "options", "correctAnswer", "explanation", "difficulty"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["questions"],
                additionalProperties: false,
              },
            },
          },
        });
        
        const responseText = llmResponse.choices[0].message.content || "{\"questions\": []}";
        const quizData = JSON.parse(responseText);
        
        // 保存到緩存
        await db.saveQuizCache(categoryId, chapterIndex, chapterTitle, quizData.questions);
        
        return {
          success: true,
          quiz: quizData.questions,
          fromCache: false,
        };
      }),
    
    // 提交練習題答案並評分
    submitQuizAnswers: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        chapterIndex: z.number(),
        chapterTitle: z.string(),
        answers: z.array(z.number()), // 用戶選擇的選項索引
      }))
      .mutation(async ({ ctx, input }) => {
        const { categoryId, chapterIndex, chapterTitle, answers } = input;
        
        // 獲取或創建學習進度記錄
        const progress = await db.getOrCreateChapterProgress(
          ctx.user.id,
          categoryId,
          chapterIndex,
          chapterTitle
        );
        
        // 從緩存中獲取題目和正確答案
        const cachedQuiz = await db.getQuizCache(categoryId, chapterIndex);
        if (!cachedQuiz) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到題目緩存，請先進入測驗頁面生成題目",
          });
        }
        
        // quizData 可能從 MySQL JSON 欄位以字串形式返回，需安全解析
        let parsedQuizArr = cachedQuiz.quizData;
        if (typeof parsedQuizArr === 'string') {
          try { parsedQuizArr = JSON.parse(parsedQuizArr); } catch { parsedQuizArr = []; }
        }
        if (!Array.isArray(parsedQuizArr)) parsedQuizArr = [];
        const quizData = { questions: parsedQuizArr };
        
        // 計算分數
        let correctCount = 0;
        const optionKeys = ["A", "B", "C", "D"];
        for (let i = 0; i < answers.length && i < quizData.questions.length; i++) {
          const userAnswerKey = optionKeys[answers[i]]; // 將索引轉換為選項鍵
          const correctAnswerKey = quizData.questions[i].correctAnswer; // 正確答案是選項鍵
          if (userAnswerKey === correctAnswerKey) {
            correctCount++;
          }
        }
        
        const totalCount = answers.length;
        const score = Math.round((correctCount / totalCount) * 100);
        
        // 收集錯題
        const wrongQuestions: Array<{
          questionData: any;
          userAnswer: number;
          correctAnswer: string;
        }> = [];
        
        for (let i = 0; i < answers.length && i < quizData.questions.length; i++) {
          const userAnswerKey = optionKeys[answers[i]];
          const correctAnswerKey = quizData.questions[i].correctAnswer;
          if (userAnswerKey !== correctAnswerKey) {
            // 答錯了，添加到錯題集
            wrongQuestions.push({
              questionData: quizData.questions[i],
              userAnswer: answers[i],
              correctAnswer: correctAnswerKey,
            });
          }
        }
        
        // 保存錯題到資料庫
        if (wrongQuestions.length > 0) {
          await db.addQuizWrongQuestions(
            ctx.user.id,
            categoryId,
            chapterIndex,
            chapterTitle,
            wrongQuestions
          );
        }
        
        // 保存測驗歷史記錄
        await db.addQuizHistory(
          ctx.user.id,
          categoryId,
          chapterIndex,
          chapterTitle,
          score,
          totalCount,
          correctCount,
          {
            questions: quizData.questions.map((q: any, i: number) => ({
              ...q,
              userAnswer: answers[i],
            })),
          }
        );
        
        // 更新學習進度
        await db.updateChapterProgress(progress.id, {
          quizScore: score,
          quizAttempts: (progress.quizAttempts || 0) + 1,
          status: score >= 60 ? "completed" : "in_progress",
        });
        
        return {
          success: true,
          score,
          correctCount,
          totalCount,
          passed: score >= 60,
          questions: quizData.questions, // 返回題目和正確答案用於顯示解析
        };
      }),
    
    // 強制重新生成練習題（刪除緩存）
    regenerateQuiz: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        chapterIndex: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { categoryId, chapterIndex } = input;
        
        // 刪除緩存
        await db.deleteQuizCache(categoryId, chapterIndex);
        
        return {
          success: true,
          message: "緩存已清除，請重新進入測驗頁面",
        };
      }),
    
    // 獲取錯題列表（支援按類科篩選）
    getQuizWrongQuestions: protectedProcedure
      .input(z.object({
        categoryId: z.number().optional(),
      }))
      .query(async ({ ctx, input }) => {
        const wrongQuestions = await db.getQuizWrongQuestionsByUser(
          ctx.user.id,
          input.categoryId
        );
        
        return {
          success: true,
          wrongQuestions,
        };
      }),
    
    // 標記錯題為已學會
    markQuizWrongQuestionMastered: protectedProcedure
      .input(z.object({
        questionId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.markQuizWrongQuestionMastered(input.questionId, ctx.user.id);
        
        return {
          success: true,
          message: "已標記為已學會",
        };
      }),
    
    // 批量標記錯題為已學會
    markMultipleQuestionsMastered: protectedProcedure
      .input(z.object({
        questionIds: z.array(z.number()),
      }))
      .mutation(async ({ ctx, input }) => {
        // 逐一標記每個錯題
        for (const questionId of input.questionIds) {
          await db.markQuizWrongQuestionMastered(questionId, ctx.user.id);
        }
        
        return {
          success: true,
          message: `已標記 ${input.questionIds.length} 題為已學會`,
        };
      }),
    
    // 刪除錯題
    deleteQuizWrongQuestion: protectedProcedure
      .input(z.object({
        questionId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.deleteQuizWrongQuestion(input.questionId, ctx.user.id);
        
        return {
          success: true,
          message: "錯題已刪除",
        };
      }),
    
    // 獲取錯題統計
    getQuizWrongQuestionsStats: protectedProcedure
      .query(async ({ ctx }) => {
        const stats = await db.getQuizWrongQuestionsStats(ctx.user.id);
        
        return {
          success: true,
          stats,
        };
      }),
    
    // 獲取測驗歷史列表（支援按類科篩選）
    getQuizHistory: protectedProcedure
      .input(z.object({
        categoryId: z.number().optional(),
      }))
      .query(async ({ ctx, input }) => {
        const history = await db.getQuizHistoryByUser(
          ctx.user.id,
          input.categoryId
        );
        
        return {
          success: true,
          history,
        };
      }),
    
    // 獲取單次測驗的詳細資訊
    getQuizHistoryDetail: protectedProcedure
      .input(z.object({
        historyId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        const detail = await db.getQuizHistoryDetail(input.historyId, ctx.user.id);
        
        if (!detail) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到測驗記錄",
          });
        }
        
        return {
          success: true,
          detail,
        };
      }),
    
    // 獲取測驗歷史統計
    getQuizHistoryStats: protectedProcedure
      .query(async ({ ctx }) => {
        const stats = await db.getQuizHistoryStats(ctx.user.id);
        
        return {
          success: true,
          stats,
        };
      }),
    
    // ==================== 學習進度管理 ====================
    
    // 刪除單筆學習進度
    deleteLearningProgress: protectedProcedure
      .input(z.object({
        progressId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.deleteLearningProgress(input.progressId, ctx.user.id);
        return { success: true };
      }),
    
    // 批次刪除學習進度
    deleteLearningProgressBatch: protectedProcedure
      .input(z.object({
        progressIds: z.array(z.number()),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.deleteLearningProgressBatch(input.progressIds, ctx.user.id);
        return { success: true, deleted: input.progressIds.length };
      }),
    
    // 清除某分類的所有學習進度
    clearProgressByCategory: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.clearLearningProgressByCategory(ctx.user.id, input.categoryId);
        return { success: true };
      }),

    // ==================== 主題學習進度標記 ====================

    // 標記某主題為已學
    markTopicLearned: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
        topic: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        const dbConn = await getDb();
        // 檢查是否已存在
        const existing = await dbConn.select().from(knowledgeLearningTopics)
          .where(and(
            eq(knowledgeLearningTopics.userId, ctx.user.id),
            eq(knowledgeLearningTopics.categoryId, input.categoryId),
            eq(knowledgeLearningTopics.topic, input.topic),
          )).limit(1);
        if (existing.length === 0) {
          await dbConn.insert(knowledgeLearningTopics).values({
            userId: ctx.user.id,
            categoryId: input.categoryId,
            topic: input.topic,
          });
        }
        return { success: true };
      }),

    // 取得已學主題列表
    getLearnedTopics: protectedProcedure
      .input(z.object({
        categoryId: z.number(),
      }))
      .query(async ({ ctx, input }) => {
        const dbConn = await getDb();
        const rows = await dbConn.select().from(knowledgeLearningTopics)
          .where(and(
            eq(knowledgeLearningTopics.userId, ctx.user.id),
            eq(knowledgeLearningTopics.categoryId, input.categoryId),
          ));
        return { topics: rows.map(r => r.topic) };
      }),

    // 批量查詢多個類科的已學主題數量
    getLearnedTopicsCount: protectedProcedure
      .input(z.object({
        categoryIds: z.array(z.number()),
      }))
      .query(async ({ ctx, input }) => {
        if (input.categoryIds.length === 0) return { counts: {} };
        const dbConn = await getDb();
        const rows = await dbConn.select({
          categoryId: knowledgeLearningTopics.categoryId,
          count: sql<number>`COUNT(*)`
        }).from(knowledgeLearningTopics)
          .where(and(
            eq(knowledgeLearningTopics.userId, ctx.user.id),
            inArray(knowledgeLearningTopics.categoryId, input.categoryIds),
          ))
          .groupBy(knowledgeLearningTopics.categoryId);
        const counts: Record<number, number> = {};
        rows.forEach(r => { counts[r.categoryId] = Number(r.count); });
        return { counts };
      }),

    // 老師端：查詢所有學生的學習記錄（admin only）
    adminGetStudentLearningHistory: adminProcedure
      .input(z.object({
        page: z.number().optional().default(1),
        pageSize: z.number().optional().default(20),
        userId: z.number().optional(), // 篩選特定學生
        categoryId: z.number().optional(), // 篩選特定類科
      }))
      .query(async ({ input }) => {
        const dbConn = await getDb();
        const offset = (input.page - 1) * input.pageSize;

        // 查詢學習 sessions，JOIN users 和 pdfCategories
        const conditions = [];
        if (input.userId) conditions.push(eq(knowledgeLearningSessions.userId, input.userId));
        if (input.categoryId) conditions.push(eq(knowledgeLearningSessions.categoryId, input.categoryId));

        const sessions = await dbConn
          .select({
            sessionId: knowledgeLearningSessions.id,
            userId: knowledgeLearningSessions.userId,
            categoryId: knowledgeLearningSessions.categoryId,
            messageCount: knowledgeLearningSessions.messageCount,
            lastMessage: knowledgeLearningSessions.lastMessage,
            updatedAt: knowledgeLearningSessions.updatedAt,
            createdAt: knowledgeLearningSessions.createdAt,
            userName: users.name,
            userEmail: users.email,
            categoryName: pdfCategories.displayName,
          })
          .from(knowledgeLearningSessions)
          .leftJoin(users, eq(knowledgeLearningSessions.userId, users.id))
          .leftJoin(pdfCategories, eq(knowledgeLearningSessions.categoryId, pdfCategories.id))
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(knowledgeLearningSessions.updatedAt))
          .limit(input.pageSize)
          .offset(offset);

        // 查詢每個 session 的已學主題數量
        const sessionIds = sessions.map(s => s.sessionId);
        const topicCounts: Record<number, number> = {};
        if (sessionIds.length > 0) {
          const topicRows = await dbConn
            .select({
              userId: knowledgeLearningTopics.userId,
              categoryId: knowledgeLearningTopics.categoryId,
              count: sql<number>`COUNT(*)`
            })
            .from(knowledgeLearningTopics)
            .where(inArray(knowledgeLearningTopics.userId, sessions.map(s => s.userId)))
            .groupBy(knowledgeLearningTopics.userId, knowledgeLearningTopics.categoryId);
          topicRows.forEach(r => {
            const key = `${r.userId}_${r.categoryId}`;
            topicCounts[r.userId * 100000 + r.categoryId] = Number(r.count);
          });
        }

        // 查詢總數
        const totalResult = await dbConn
          .select({ count: sql<number>`COUNT(*)` })
          .from(knowledgeLearningSessions)
          .where(conditions.length > 0 ? and(...conditions) : undefined);
        const total = Number(totalResult[0]?.count || 0);

        return {
          sessions: sessions.map(s => ({
            ...s,
            learnedTopicsCount: topicCounts[s.userId * 100000 + s.categoryId] || 0,
          })),
          total,
          page: input.page,
          pageSize: input.pageSize,
          totalPages: Math.ceil(total / input.pageSize),
        };
      }),

    // 老師端：查詢某學生在某類科的對話訊息（admin only）
    adminGetStudentMessages: adminProcedure
      .input(z.object({
        sessionId: z.number(),
        limit: z.number().optional().default(50),
      }))
      .query(async ({ input }) => {
        const dbConn = await getDb();
        const messages = await dbConn
          .select()
          .from(knowledgeLearningMessages)
          .where(eq(knowledgeLearningMessages.sessionId, input.sessionId))
          .orderBy(asc(knowledgeLearningMessages.createdAt))
          .limit(input.limit);
        return { messages };
      }),

    // 老師端：查詢某學生的已學主題（admin only）
    adminGetStudentTopics: adminProcedure
      .input(z.object({
        userId: z.number(),
        categoryId: z.number().optional(),
      }))
      .query(async ({ input }) => {
        const dbConn = await getDb();
        const conditions = [eq(knowledgeLearningTopics.userId, input.userId)];
        if (input.categoryId) conditions.push(eq(knowledgeLearningTopics.categoryId, input.categoryId));
        const topics = await dbConn
          .select()
          .from(knowledgeLearningTopics)
          .where(and(...conditions))
          .orderBy(desc(knowledgeLearningTopics.learnedAt));
        return { topics };
      }),

    // 學生端：查詢自己的學習歷程（所有類科）
    getMyLearningHistory: protectedProcedure
      .query(async ({ ctx }) => {
        const dbConn = await getDb();
        // 查詢所有 sessions
        const sessions = await dbConn
          .select({
            sessionId: knowledgeLearningSessions.id,
            categoryId: knowledgeLearningSessions.categoryId,
            messageCount: knowledgeLearningSessions.messageCount,
            lastMessage: knowledgeLearningSessions.lastMessage,
            updatedAt: knowledgeLearningSessions.updatedAt,
            createdAt: knowledgeLearningSessions.createdAt,
            categoryName: pdfCategories.displayName,
          })
          .from(knowledgeLearningSessions)
          .leftJoin(pdfCategories, eq(knowledgeLearningSessions.categoryId, pdfCategories.id))
          .where(eq(knowledgeLearningSessions.userId, ctx.user.id))
          .orderBy(desc(knowledgeLearningSessions.updatedAt));

        // 查詢每個類科的已學主題
        const categoryIds = sessions.map(s => s.categoryId);
        const topicsMap: Record<number, string[]> = {};
        if (categoryIds.length > 0) {
          const topicRows = await dbConn
            .select()
            .from(knowledgeLearningTopics)
            .where(and(
              eq(knowledgeLearningTopics.userId, ctx.user.id),
              inArray(knowledgeLearningTopics.categoryId, categoryIds),
            ))
            .orderBy(desc(knowledgeLearningTopics.learnedAt));
          topicRows.forEach(r => {
            if (!topicsMap[r.categoryId]) topicsMap[r.categoryId] = [];
            topicsMap[r.categoryId].push(r.topic);
          });
        }

        return {
          sessions: sessions.map(s => ({
            ...s,
            learnedTopics: topicsMap[s.categoryId] || [],
          })),
        };
      }),

    // 學生端：查詢自己在某類科的對話訊息
    getMyMessages: protectedProcedure
      .input(z.object({
        sessionId: z.number(),
        limit: z.number().optional().default(50),
      }))
      .query(async ({ ctx, input }) => {
        const dbConn = await getDb();
        // 先驗證 session 屬於該用戶
        const session = await dbConn
          .select()
          .from(knowledgeLearningSessions)
          .where(and(
            eq(knowledgeLearningSessions.id, input.sessionId),
            eq(knowledgeLearningSessions.userId, ctx.user.id),
          ))
          .limit(1);
        if (!session.length) throw new TRPCError({ code: 'FORBIDDEN', message: '無權限查看此對話' });

        const messages = await dbConn
          .select()
          .from(knowledgeLearningMessages)
          .where(eq(knowledgeLearningMessages.sessionId, input.sessionId))
          .orderBy(asc(knowledgeLearningMessages.createdAt))
          .limit(input.limit);
        return { messages };
      }),
    
  }),
  
  // ==================== 點數系統 ====================
  credits: router({
    // 獲取用戶點數餘額
    getBalance: protectedProcedure
      .query(async ({ ctx }) => {
        if (process.env.NODE_ENV === "development" && ctx.user.openId === "local-dev-admin") {
          return {
            success: true,
            balance: 999,
            permanentCredits: 999,
            dailyCredits: 0,
          };
        }

        const detail = await db.getUserCreditsDetail(ctx.user.id);
        return {
          success: true,
          balance: detail.totalCredits,
          permanentCredits: detail.permanentCredits,
          dailyCredits: detail.dailyCredits,
        };
      }),   
    // 獲取點數交易記錄
    getTransactions: protectedProcedure
      .input(z.object({
        limit: z.number().optional().default(50),
      }))
      .query(async ({ ctx, input }) => {
        const transactions = await db.getUserCreditTransactions(
          ctx.user.id,
          input.limit
        );
        return {
          success: true,
          transactions,
        };
      }),
    
    // 檢查是否已領取首次贈點
    checkInitialGrant: protectedProcedure
      .query(async ({ ctx }) => {
        const hasReceived = await db.hasReceivedInitialGrant(ctx.user.id);
        return { hasReceived };
      }),
    
    // 檢查並發放首次登入贈點
    claimInitialGrant: protectedProcedure
      .mutation(async ({ ctx }) => {
        // 檢查是否已領取
        const hasReceived = await db.hasReceivedInitialGrant(ctx.user.id);
        if (hasReceived) {
          return {
            success: false,
            message: "已經領取過首次贈點",
          };
        }
        
        // 發放 100 點
        await db.addUserCredits(
          ctx.user.id,
          100,
          'initial_grant',
          '首次登入贈送 100 點'
        );
        
        return {
          success: true,
          message: "成功領取 100 點",
          balance: await db.getUserCredits(ctx.user.id),
        };
      }),
    
    // 管理者手動加點
    adminAddCredits: protectedProcedure
      .input(z.object({
        userId: z.number(),
        amount: z.number().min(1),
        description: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查權限（只有管理者可以加點）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以執行此操作",
          });
        }
        
        await db.addUserCredits(
          input.userId,
          input.amount,
          'admin_add',
          input.description || `管理者手動加點 ${input.amount} 點`
        );
        
        return {
          success: true,
          message: `成功為用戶 ${input.userId} 增加 ${input.amount} 點`,
          balance: await db.getUserCredits(input.userId),
        };
      }),
    
    // 每日點數重置（管理者手動觸發或定時任務）
    resetDailyCredits: protectedProcedure
      .mutation(async ({ ctx }) => {
        // 檢查權限（只有管理者可以手動觸發）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以執行此操作",
          });
        }
        
        const affectedRows = await db.resetDailyCreditsForAllUsers();
        
        return {
          success: true,
          message: `成功重置 ${affectedRows} 個用戶的每日點數`,
          affectedRows,
        };
      }),
    
    // 扣除點數（內部使用）
    deductCredits: protectedProcedure
      .input(z.object({
        amount: z.number().min(1),
        type: z.enum(['image_upload', 'ai_analysis', 'learning_screenshot', 'classroom_upload', 'chapter_image_upload', 'regenerate_outline', 'regenerate_quiz', 'web_search', 'exam_screenshot']),
        description: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          if (process.env.NODE_ENV === "development" && ctx.user.openId === "local-dev-admin") {
            console.log('[deductCredits] local-dev-admin development bypass:', {
              amount: input.amount,
              type: input.type,
              description: input.description,
            });
            return {
              success: true,
              balance: 999,
              permanentCredits: 999,
              dailyCredits: 0,
            };
          }

          console.log('[deductCredits] 開始扣點:', { userId: ctx.user.id, amount: input.amount, type: input.type });
          
          const success = await db.deductUserCredits(
            ctx.user.id,
            input.amount,
            input.type,
            input.description
          );
          
          console.log('[deductCredits] 扣點結果:', success);
          
          if (!success) {
            console.log('[deductCredits] 點數不足');
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "點數不足",
            });
          }
          
          const balance = await db.getUserCredits(ctx.user.id);
          console.log('[deductCredits] 扣點成功，當前餘額:', balance);
          
          return {
            success: true,
            balance,
          };
        } catch (error) {
          console.error('[deductCredits] 扣點失敗:', error);
          throw error;
        }
      }),
    
    // 獎勵點數（用於完成特定任務，如貼回筆記）
    addCredits: protectedProcedure
      .input(z.object({
        amount: z.number().min(1).max(10),
        type: z.enum(['exam_note_reward']),
        description: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          await db.addUserCredits(
            ctx.user.id,
            input.amount,
            input.type,
            input.description
          );
          const balance = await db.getUserCredits(ctx.user.id);
          return { success: true, balance };
        } catch (error) {
          console.error('[addCredits] 加點失敗:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '加點失敗' });
        }
      }),
    // 獲取點數統計（按功能分類）
    getStatsByType: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查權限（只有管理者可以查看統計）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以執行此操作",
          });
        }
        
        const stats = await db.getCreditsStatsByType();
        return {
          success: true,
          stats,
        };
      }),
    
    // 獲取點數統計（按日期分類）
    getStatsByDate: protectedProcedure
      .input(z.object({
        days: z.number().optional().default(30),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查權限（只有管理者可以查看統計）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以執行此操作",
          });
        }
        
        const stats = await db.getCreditsStatsByDate(input.days);
        return {
          success: true,
          stats,
        };
      }),
    
    // 獲取用戶活躍度統計
    getUserActivityStats: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查權限（只有管理者可以查看統計）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以執行此操作",
          });
        }
        
        const stats = await db.getUserActivityStats();
        return {
          success: true,
          ...stats,
        };
      }),
    
    // 獲取所有用戶列表（管理者專用）
    getAllUsers: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查權限（只有管理者可以查看所有用戶）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以執行此操作",
          });
        }
        
        const allUsers = await db.getAllUsers();
        
        // 獲取每個用戶的點數詳情
        const usersWithCredits = await Promise.all(
          allUsers.map(async (user) => {
            const creditsDetail = await db.getUserCreditsDetail(user.id);
            return {
              id: user.id,
              openId: user.openId,
              name: user.name,
              nickname: user.nickname,
              email: user.email,
              role: user.role,
              createdAt: user.createdAt,
              totalCredits: creditsDetail.totalCredits,
              permanentCredits: creditsDetail.permanentCredits,
              dailyCredits: creditsDetail.dailyCredits,
            };
          })
        );
        
        return {
          success: true,
          users: usersWithCredits,
        };
      }),

    // 公開查詢購買點數開關狀態（前端用）
    getPurchaseEnabled: publicProcedure
      .query(async () => {
        const settings = await db.getCreditsSystemSettings();
        return { enabled: settings.purchaseEnabled };
      }),

    // 自動發放首次登入贈點和每日贈點（登入時呼叫）
    autoGrant: protectedProcedure
      .mutation(async ({ ctx }) => {
        if (process.env.NODE_ENV === "development" && ctx.user.openId === "local-dev-admin") {
          return {
            success: true,
            initialGranted: false,
            initialAmount: 0,
            dailyGranted: false,
            dailyAmount: 0,
            balance: 999,
            permanentCredits: 999,
            dailyCredits: 0,
          };
        }

        const canGrantCredits = await db.canUseCreditTransactions();
        const [initialResult, dailyResult] = canGrantCredits
          ? await Promise.all([
              db.grantInitialCreditsIfNeeded(ctx.user.id),
              db.grantDailyCreditsIfNeeded(ctx.user.id),
            ])
          : [{ granted: false, amount: 0 }, { granted: false, amount: 0 }];

        if (!canGrantCredits) {
          console.warn("[credits.autoGrant] credit_transactions 缺表，跳過自動贈點");
        }

        const detail = await db.getUserCreditsDetail(ctx.user.id);
        return {
          success: true,
          initialGranted: initialResult.granted,
          initialAmount: initialResult.amount,
          dailyGranted: dailyResult.granted,
          dailyAmount: dailyResult.amount,
          balance: detail.totalCredits,
          permanentCredits: detail.permanentCredits,
          dailyCredits: detail.dailyCredits,
        };
      }),

    // 獲取點數系統設定（管理者）
    getSystemSettings: protectedProcedure
      .query(async ({ ctx }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以查看系統設定' });
        }
        const settings = await db.getCreditsSystemSettings();
        return { success: true, settings };
      }),

    // 更新點數系統設定（管理者）
    updateSystemSettings: protectedProcedure
      .input(z.object({
        initialGrantAmount: z.number().min(0).max(10000).optional(),
        dailyGrantAmount: z.number().min(0).max(1000).optional(),
        purchaseEnabled: z.boolean().optional(),
        smartBookUnlockCredits: z.number().min(0).max(9999).optional(),
        ibrainGrantAmount: z.number().min(0).max(9999).optional(),
        gaodianGrantAmount: z.number().min(0).max(9999).optional(),
        bookBuyerGrantAmount: z.number().min(0).max(9999).optional(),
        trialDailyGrantAmount: z.number().min(0).max(9999).optional(),
        ibrainApiUrl: z.string().optional(),
        gaodianApiUrl: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以修改系統設定' });
        }
        await db.updateCreditsSystemSettings(input);
        const settings = await db.getCreditsSystemSettings();
        return { success: true, settings };
      }),

    // 取得會員身分清單（管理者）
    getMemberIdentityList: protectedProcedure
      .input(z.object({
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(100).default(20),
        identityType: z.enum(['all', 'ibrain', 'gaodian', 'book_buyer', 'trial', 'unset']).default('all'),
        search: z.string().optional(),
      }))
      .query(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以查看' });
        }
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
        const { users: usersTable } = await import('../drizzle/schema');
        const { eq, like, or, desc, sql: sqlFn, and } = await import('drizzle-orm');

        const conditions: any[] = [];
        if (input.identityType !== 'all') {
          conditions.push(eq(usersTable.identityType, input.identityType as any));
        }
        if (input.search) {
          conditions.push(or(
            like(usersTable.name, `%${input.search}%`),
            like(usersTable.email, `%${input.search}%`),
            like(usersTable.nickname, `%${input.search}%`),
            like(usersTable.memberAccount, `%${input.search}%`),
            like(usersTable.watermarkCode as any, `%${input.search}%`),
          ));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const offset = (input.page - 1) * input.pageSize;

        const [rows, countRows] = await Promise.all([
          dbInstance.select({
            id: usersTable.id,
            name: usersTable.name,
            nickname: usersTable.nickname,
            email: usersTable.email,
            identityType: usersTable.identityType,
            memberAccount: usersTable.memberAccount,
            credits: usersTable.credits,
            permanentCredits: usersTable.permanentCredits,
            dailyCredits: usersTable.dailyCredits,
            createdAt: usersTable.createdAt,
            lastSignedIn: usersTable.lastSignedIn,
            watermarkCode: usersTable.watermarkCode,
          }).from(usersTable)
            .where(whereClause)
            .orderBy(desc(usersTable.createdAt))
            .limit(input.pageSize)
            .offset(offset),
          dbInstance.select({ count: sqlFn<number>`count(*)` }).from(usersTable).where(whereClause),
        ]);

        const total = Number(countRows[0]?.count ?? 0);
        return { success: true, members: rows, total, page: input.page, pageSize: input.pageSize };
      }),

    // 管理者修改會員身分
    updateMemberIdentity: protectedProcedure
      .input(z.object({
        userId: z.number(),
        identityType: z.enum(['ibrain', 'gaodian', 'book_buyer', 'trial', 'unset']),
        memberAccount: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以修改' });
        }
        const dbInstance = await db.getDb();
        if (!dbInstance) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
        const { users: usersTable } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        await dbInstance.update(usersTable)
          .set({ identityType: input.identityType as any, memberAccount: input.memberAccount ?? null })
          .where(eq(usersTable.id, input.userId));
        return { success: true };
      }),
  }),
  qaRecords: router({
    // 獲取問答記錄列表
    list: protectedProcedure
      .input(z.object({
        page: z.number().optional().default(1),
        pageSize: z.number().optional().default(20),
        answerSource: z.enum(['standard_answer', 'ai_generated', 'hybrid', 'cache']).optional(),
        isAccurate: z.boolean().optional(),
        userId: z.number().optional(),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查權限（只有管理者可以查看所有記錄）
        if (ctx.user.role !== 'admin' && input.userId !== ctx.user.id) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以查看所有記錄",
          });
        }
        
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
        }
        
        const { qaRecords, users } = await import('../drizzle/schema');
        const { eq, and, desc } = await import('drizzle-orm');
        
        // 構建查詢條件
        const conditions = [];
        if (input.answerSource) {
          conditions.push(eq(qaRecords.answerSource, input.answerSource));
        }
        if (input.isAccurate !== undefined) {
          conditions.push(eq(qaRecords.isAccurate, input.isAccurate));
        }
        if (input.userId) {
          conditions.push(eq(qaRecords.userId, input.userId));
        }
        
        // 查詢總數
        const totalQuery = conditions.length > 0
          ? dbInstance.select().from(qaRecords).where(and(...conditions))
          : dbInstance.select().from(qaRecords);
        const totalRecords = await totalQuery;
        const total = totalRecords.length;
        
        // 查詢分頁資料
        const offset = (input.page - 1) * input.pageSize;
        let query = dbInstance
          .select({
            id: qaRecords.id,
            userId: qaRecords.userId,
            userName: users.name,
            questionText: qaRecords.questionText,
            aiAnswer: qaRecords.aiAnswer,
            answerSource: qaRecords.answerSource,
            isAccurate: qaRecords.isAccurate,
            tokenUsed: qaRecords.tokenUsed,
            responseTime: qaRecords.responseTime,
            createdAt: qaRecords.createdAt,
          })
          .from(qaRecords)
          .leftJoin(users, eq(qaRecords.userId, users.id))
          .orderBy(desc(qaRecords.createdAt))
          .limit(input.pageSize)
          .offset(offset);
        
        if (conditions.length > 0) {
          query = query.where(and(...conditions)) as any;
        }
        
        const records = await query;
        
        return {
          success: true,
          records,
          total,
          page: input.page,
          pageSize: input.pageSize,
          totalPages: Math.ceil(total / input.pageSize),
        };
      }),
    
    // 更新問答記錄（標記準確度、備註）
    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        isAccurate: z.boolean().optional(),
        adminNotes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查權限（只有管理者可以更新）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以執行此操作",
          });
        }
        
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
        }
        
        const { qaRecords } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        
        const updateData: any = {
          verifiedAt: new Date(),
          verifiedBy: ctx.user.id,
        };
        
        if (input.isAccurate !== undefined) {
          updateData.isAccurate = input.isAccurate;
        }
        if (input.adminNotes) {
          updateData.adminNotes = input.adminNotes;
        }
        
        await dbInstance
          .update(qaRecords)
          .set(updateData)
          .where(eq(qaRecords.id, input.id));
        
        return {
          success: true,
          message: "問答記錄已更新",
        };
      }),
    
    // 獲取統計數據
    getStats: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查權限（只有管理者可以查看統計）
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理者可以查看統計",
          });
        }
        
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
        }
        
        const { qaRecords } = await import('../drizzle/schema');
        const { eq, sql } = await import('drizzle-orm');
        
        // 總記錄數
        const totalRecords = await dbInstance.select().from(qaRecords);
        const total = totalRecords.length;
        
        // 按來源分類
        const bySource = await dbInstance
          .select({
            answerSource: qaRecords.answerSource,
            count: sql<number>`count(*)`
          })
          .from(qaRecords)
          .groupBy(qaRecords.answerSource);
        
        // 準確度統計
        const accurateRecords = await dbInstance
          .select()
          .from(qaRecords)
          .where(eq(qaRecords.isAccurate, true));
        const accurateCount = accurateRecords.length;
        
        // 總 token 使用量
        const totalTokens = totalRecords.reduce((sum, record) => sum + (record.tokenUsed || 0), 0);
        
        return {
          success: true,
          stats: {
            total,
            bySource,
            accurateCount,
            accurateRate: total > 0 ? (accurateCount / total * 100).toFixed(2) + '%' : '0%',
            totalTokens,
          },
        };
      }),
  }),
  
  // ==================== 高頻問題管理 ====================
  frequentQuestions: router({
    // 獲取高頻問題 Top 20
    getTopQuestions: protectedProcedure
      .input(z.object({
        category: z.enum(['exam', 'knowledge', 'learning_material', 'chapter', 'general']).optional(),
        timeRange: z.enum(['7days', '30days', 'all']).optional().default('all'),
        limit: z.number().optional().default(20),
      }))
      .query(async ({ input }) => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
        }
        
        const { qaCache } = await import('../drizzle/schema');
        const { eq, and, gte, desc } = await import('drizzle-orm');
        
        // 構建查詢條件
        const conditions = [];
        
        // 按分類篩選
        if (input.category) {
          conditions.push(eq(qaCache.category, input.category));
        }
        
        // 按時間範圍篩選
        if (input.timeRange !== 'all') {
          const now = new Date();
          const daysAgo = input.timeRange === '7days' ? 7 : 30;
          const startDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
          conditions.push(gte(qaCache.createdAt, startDate.toISOString()));
        }
        
        // 查詢高頻問題（按 hitCount 排序）
        let query = dbInstance
          .select({
            id: qaCache.id,
            question: qaCache.question,
            answer: qaCache.answer,
            category: qaCache.category,
            hitCount: qaCache.hitCount,
            qualityScore: qaCache.qualityScore,
            lastHitAt: qaCache.lastHitAt,
            createdAt: qaCache.createdAt,
          })
          .from(qaCache)
          .orderBy(desc(qaCache.hitCount))
          .limit(input.limit);
        
        if (conditions.length > 0) {
          query = query.where(and(...conditions)) as any;
        }
        
        const topQuestions = await query;
        
        return {
          success: true,
          questions: topQuestions,
          total: topQuestions.length,
        };
      }),
    
    // 獲取分類統計
    getCategoryStats: protectedProcedure
      .query(async () => {
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
        }
        
        const { qaCache } = await import('../drizzle/schema');
        const { sql } = await import('drizzle-orm');
        
        // 按分類統計
        const categoryStats = await dbInstance
          .select({
            category: qaCache.category,
            totalQuestions: sql<number>`count(*)`,
            totalHits: sql<number>`sum(${qaCache.hitCount})`,
            avgHitCount: sql<number>`avg(${qaCache.hitCount})`,
          })
          .from(qaCache)
          .groupBy(qaCache.category);
        
        return {
          success: true,
          stats: categoryStats,
        };
      }),
  }),
  
  imageQuality: router({
  /**
   * 檢測圖片品質（題目數量 + 清晰度評分）
   */
  analyzeImage: protectedProcedure
    .input(z.object({
      imageUrl: z.string().url(),
    }))
    .mutation(async ({ input }) => {
      try {
        // 使用 LLM vision 功能識別圖片內容
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一個專業的考試題目計數助手。你的任務是精確計算圖片中的題目數量。計算規則：每一組選項（A、B、C、D 或 (A)(B)(C)(D) 或 ①②③④）就代表一道題目。即使沒有明顯的題號數字，也要透過選項組數來計算題目數量。寧可多算也不要少算。",
            },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `請仔細分析這張圖片，計算其中的題目數量：

【計算方式】
- 主要依據：數一數圖片中有幾組「選項」（每出現一組 A/B/C/D 選項就算一道題）
- 輔助依據：如有題號數字（1、2、3...）也可參考
- 即使題目沒有明顯題號，只要有選項組就算一題
- 寧可多算一題，也不要少算（避免學生規避點數限制）

【回答問題】
1. 圖片中共有幾道題目（依選項組數計算）？
2. 圖片的清晰度如何？（0-100 分）
3. 是否建議用戶重新截圖？（題目數量超過 2 題，或清晰度低於 60 分時，建議重拍）

請以 JSON 格式回答：
{
  "questionCount": 數字,
  "clarity": 數字（0-100）,
  "shouldRetake": 布林値,
  "reason": "建議原因"
}`,
                },
                {
                  type: "image_url",
                  image_url: {
                    url: input.imageUrl,
                    detail: "high",
                  },
                },
              ],
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "image_quality_analysis",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questionCount: {
                    type: "number",
                    description: "圖片中的題目數量",
                  },
                  clarity: {
                    type: "number",
                    description: "圖片清晰度評分（0-100）",
                  },
                  shouldRetake: {
                    type: "boolean",
                    description: "是否建議重新截圖",
                  },
                  reason: {
                    type: "string",
                    description: "建議原因",
                  },
                },
                required: ["questionCount", "clarity", "shouldRetake", "reason"],
                additionalProperties: false,
              },
            },
          },
        });

        const result = JSON.parse(response.choices[0].message.content || "{}");
        // 若 AI 回傳 0（無法辨識），保守起見預設為 3（觸發拒絕），避免學生繞過限制
        const questionCount = result.questionCount > 0 ? result.questionCount : 3;

        return {
          questionCount,
          clarity: result.clarity || 0,
          shouldRetake: result.shouldRetake || (questionCount > 2),
          reason: result.reason || "",
          creditsRequired: Math.max(1, questionCount), // 1題扣 1點，最少 1點
        };
      } catch (error) {
        console.error("[ImageQuality] 圖片品質檢測失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "圖片品質檢測失敗，請稍後再試",
        });
      }
    }),
  }),

  // 辨識圖片題目文字（供確認對話框顯示）
  extractImageText: protectedProcedure
    .input(z.object({
      imageUrl: z.string().url(),
    }))
    .mutation(async ({ input }) => {
      try {
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一個專業的考試題目辨識助手。請將圖片中的題目文字完整、準確地轉錄出來，保留原始格式（包括題號、選項標記 A/B/C/D 等）。不要添加任何解釋或評論，只輸出題目文字本身。",
            },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "請將這張圖片中的題目文字完整轉錄出來，保留原始格式。只輸出題目文字，不要加任何說明。",
                },
                {
                  type: "image_url",
                  image_url: {
                    url: input.imageUrl,
                    detail: "high",
                  },
                },
              ],
            },
          ],
        });

        const extractedText = response.choices[0].message.content || "";
        return { extractedText };
      } catch (error) {
        console.error("[ExtractImageText] 圖片文字辨識失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "圖片文字辨識失敗，請稍後再試",
        });
      }
    }),

  // ==================== 用戶管理 ====================
  user: router({
    // 更新用戶角色（管理員專用）
    updateRole: protectedProcedure
      .input(z.object({
        userId: z.number(),
        role: z.enum(['user', 'admin', 'assistant', 'teacher', 'academic_affairs', 'editor']),
      }))
      .mutation(async ({ ctx, input }) => {
        if (ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理員才能修改用戶角色' });
        }
        if (input.userId === ctx.user.id) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: '無法修改自己的角色' });
        }
        const database = await getDb();
        if (!database) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
        const { users } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        await database.update(users).set({ role: input.role }).where(eq(users.id, input.userId));
        return { success: true };
      }),

    // 批次刪除用戶
    batchDeleteUsers: protectedProcedure
      .input(z.object({ userIds: z.array(z.number()) }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能刪除用戶",
          });
        }

        // 防止刪除自己
        if (input.userIds.includes(ctx.user.id)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "無法刪除自己的帳號",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 刪除用戶相關數據
          await db.batchDeleteUsers(input.userIds);

          return {
            success: true,
            deletedCount: input.userIds.length,
          };
        } catch (error) {
          console.error("[批次刪除用戶] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "刪除用戶失敗，請稍後再試",
          });
        }
      }),
  }),

  // ==================== 標準答案管理 ====================
  standardAnswers: router({
    // 同步標準答案（從 exam_questions 表同步到 standard_answers 表）
    syncFromExamQuestions: protectedProcedure
      .input(z.object({
        questionIds: z.array(z.number()).optional(), // 如果指定 questionIds，只同步這些題目；否則同步所有題目
        overwrite: z.boolean().default(false), // 是否覆蓋已存在的標準答案
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能同步標準答案",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 查詢考題（如果指定 questionIds，只查詢這些題目）
          let questions;
          if (input.questionIds && input.questionIds.length > 0) {
            questions = await database
              .select()
              .from(examQuestions)
              .where(sql`${examQuestions.id} IN (${sql.join(input.questionIds.map(id => sql`${id}`), sql`, `)})`)
              .execute();
          } else {
            // 查詢所有已審核通過的考題
            questions = await database
              .select()
              .from(examQuestions)
              .where(eq(examQuestions.status, 'approved'))
              .execute();
          }

          let syncedCount = 0;
          let skippedCount = 0;
          let errorCount = 0;

          for (const question of questions) {
            try {
              // 檢查是否已存在標準答案
              const existingAnswer = await database
                .select()
                .from(standardAnswers)
                .where(eq(standardAnswers.questionId, question.id))
                .limit(1)
                .execute();

              if (existingAnswer.length > 0 && !input.overwrite) {
                skippedCount++;
                continue;
              }

              // 組合標準答案文字
              const answerParts = [];
              if (question.correctAnswer) {
                answerParts.push(`正確答案：${question.correctAnswer}`);
              }
              if (question.explanation) {
                answerParts.push(`解釋：${question.explanation}`);
              }
              if (question.detailedAnswer) {
                answerParts.push(`詳細答案：${question.detailedAnswer}`);
              }

              const answerText = answerParts.join('\n\n');

              if (!answerText) {
                skippedCount++;
                continue;
              }

              // 如果已存在，更新；否則插入
              if (existingAnswer.length > 0) {
                await database
                  .update(standardAnswers)
                  .set({
                    answerText,
                    analysis: question.questionAnalysis || null,
                    examPointReference: question.examPointReference || null,
                    pdfId: question.pdfId || null,
                    sourceType: 'pdf_extract',
                    confidenceScore: 100,
                    updatedAt: new Date().toISOString(),
                  })
                  .where(eq(standardAnswers.id, existingAnswer[0].id))
                  .execute();
              } else {
                await database
                  .insert(standardAnswers)
                  .values({
                    questionId: question.id,
                    pdfId: question.pdfId || null,
                    answerText,
                    analysis: question.questionAnalysis || null,
                    examPointReference: question.examPointReference || null,
                    sourceType: 'pdf_extract',
                    confidenceScore: 100,
                    isVerified: 0,
                    createdBy: ctx.user.id,
                  })
                  .execute();
              }

              syncedCount++;
            } catch (error) {
              console.error(`[同步標準答案] 題目 ID ${question.id} 同步失敗:`, error);
              errorCount++;
            }
          }

          return {
            success: true,
            syncedCount,
            skippedCount,
            errorCount,
            totalQuestions: questions.length,
          };
        } catch (error) {
          console.error("[同步標準答案] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "同步標準答案失敗，請稍後再試",
          });
        }
      }),

    // 查詢標準答案（根據題目 ID）
    getByQuestionId: publicProcedure
      .input(z.object({
        questionId: z.number(),
      }))
      .query(async ({ input }) => {
        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          const answer = await database
            .select()
            .from(standardAnswers)
            .where(eq(standardAnswers.questionId, input.questionId))
            .limit(1)
            .execute();

          return {
            success: true,
            data: answer[0] || null,
          };
        } catch (error) {
          console.error("[查詢標準答案] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "查詢標準答案失敗",
          });
        }
      }),

    // 獲取標準答案統計
    getStats: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看統計",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 統計標準答案總數
          const totalCount = await database
            .select({ count: sql<number>`count(*)` })
            .from(standardAnswers)
            .execute();

          // 統計已驗證的標準答案數量
          const verifiedCount = await database
            .select({ count: sql<number>`count(*)` })
            .from(standardAnswers)
            .where(eq(standardAnswers.isVerified, 1))
            .execute();

          // 統計不同來源類型的標準答案數量
          const bySourceType = await database
            .select({
              sourceType: standardAnswers.sourceType,
              count: sql<number>`count(*)`,
            })
            .from(standardAnswers)
            .groupBy(standardAnswers.sourceType)
            .execute();

          return {
            success: true,
            totalCount: totalCount[0].count,
            verifiedCount: verifiedCount[0].count,
            bySourceType,
          };
        } catch (error) {
          console.error("[獲取標準答案統計] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取統計失敗",
          });
        }
      }),
  }),

  // qaCacheAdmin router 已在第 142 行註冊，此處為重複定義，已移除
  
  // 測試用端點（如需要可保留）
  testCache: router({
    // 測試快取儲存
    testSave: protectedProcedure
      .input(z.object({
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(100).default(20),
        search: z.string().optional(),
        sortBy: z.enum(['hitCount', 'createdAt', 'updatedAt']).default('hitCount'),
        sortOrder: z.enum(['asc', 'desc']).default('desc'),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看快取列表",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          const { page, pageSize, search, sortBy, sortOrder } = input;
          const offset = (page - 1) * pageSize;

          // 構建查詢條件
          let whereClause = sql`1=1`;
          if (search) {
            whereClause = sql`${qaCache.question} LIKE ${`%${search}%`}`;
          }

          // 構建排序條件
          let orderByClause;
          if (sortBy === 'hitCount') {
            orderByClause = sortOrder === 'desc' ? desc(qaCache.hitCount) : asc(qaCache.hitCount);
          } else if (sortBy === 'createdAt') {
            orderByClause = sortOrder === 'desc' ? desc(qaCache.createdAt) : asc(qaCache.createdAt);
          } else {
            orderByClause = sortOrder === 'desc' ? desc(qaCache.updatedAt) : asc(qaCache.updatedAt);
          }

          // 查詢總數
          const [{ count }] = await database
            .select({ count: sql<number>`count(*)` })
            .from(qaCache)
            .where(whereClause);

          // 查詢快取列表
          const cacheList = await database
            .select({
              id: qaCache.id,
              question: qaCache.question,
              answer: qaCache.answer,
              hitCount: qaCache.hitCount,
              tokensSaved: qaCache.tokensSaved,
              createdAt: qaCache.createdAt,
              updatedAt: qaCache.updatedAt,
            })
            .from(qaCache)
            .where(whereClause)
            .orderBy(orderByClause)
            .limit(pageSize)
            .offset(offset);

          return {
            success: true,
            data: cacheList,
            pagination: {
              page,
              pageSize,
              total: count,
              totalPages: Math.ceil(count / pageSize),
            },
          };
        } catch (error) {
          console.error("[qaCacheAdmin.list] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取快取列表失敗",
          });
        }
      }),

    // 編輯快取內容
    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        question: z.string().min(1),
        answer: z.string().min(1),
        category: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能編輯快取",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 重新生成 Embedding（因為問題內容改變了）
          const qaCacheService = await import('./services/qaCacheService');
          const embedding = await qaCacheService.generateEmbedding(input.question);

          const updateData: any = {
            question: input.question,
            answer: input.answer,
            questionEmbedding: JSON.stringify(embedding),
            updatedAt: new Date(),
          };

          // 如果提供了 category，則更新 category
          if (input.category !== undefined) {
            updateData.category = input.category;
          }

          await database
            .update(qaCache)
            .set(updateData)
            .where(eq(qaCache.id, input.id));

          return {
            success: true,
            message: "快取更新成功",
          };
        } catch (error) {
          console.error("[qaCacheAdmin.update] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "更新快取失敗",
          });
        }
      }),


    // 刪除快取
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能刪除快取",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          await database
            .delete(qaCache)
            .where(eq(qaCache.id, input.id));

          return {
            success: true,
            message: "快取刪除成功",
          };
        } catch (error) {
          console.error("[qaCacheAdmin.delete] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "刪除快取失敗",
          });
        }
      }),

    // 批量刪除快取
    batchDelete: protectedProcedure
      .input(z.object({ ids: z.array(z.number()) }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能批量刪除快取",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          await database
            .delete(qaCache)
            .where(inArray(qaCache.id, input.ids));

          return {
            success: true,
            deletedCount: input.ids.length,
            message: `成功刪除 ${input.ids.length} 個快取`,
          };
        } catch (error) {
          console.error("[qaCacheAdmin.batchDelete] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "批量刪除快取失敗",
          });
        }
      }),

    // 獲取高頻問題排行榜
    getTopQuestions: protectedProcedure
      .input(z.object({
        limit: z.number().min(1).max(100).default(10),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看高頻問題",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          const topQuestions = await database
            .select({
              id: qaCache.id,
              question: qaCache.question,
              hitCount: qaCache.hitCount,
              tokensSaved: qaCache.tokensSaved,
            })
            .from(qaCache)
            .orderBy(desc(qaCache.hitCount))
            .limit(input.limit);

          return {
            success: true,
            data: topQuestions,
          };
        } catch (error) {
          console.error("[qaCacheAdmin.getTopQuestions] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取高頻問題失敗",
          });
        }
      }),

    // 獲取快取統計
    getStats: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看快取統計",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          const [stats] = await database
            .select({
              totalCaches: sql<number>`count(*)`,
              totalHits: sql<number>`sum(${qaCache.hitCount})`,
              totalTokensSaved: sql<number>`sum(${qaCache.tokensSaved})`,
            })
            .from(qaCache);

          return {
            success: true,
            data: {
              totalCaches: stats.totalCaches || 0,
              totalHits: stats.totalHits || 0,
              totalTokensSaved: stats.totalTokensSaved || 0,
            },
          };
        } catch (error) {
          console.error("[qaCacheAdmin.getStats] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取快取統計失敗",
          });
        }
      }),

    // 批量導入快取
    batchImport: protectedProcedure
      .input(z.object({
        items: z.array(z.object({
          question: z.string().min(1),
          answer: z.string().min(1),
          category: z.enum(["exam", "knowledge", "learning_material", "chapter", "general"]).default("general"),
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能批量導入快取",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        let successCount = 0;
        let failureCount = 0;
        const errors: string[] = [];

        // 使用 qaCacheService 來生成 Embedding 並儲存
        const { saveToCache } = await import('./qaCacheService');

        for (const item of input.items) {
          try {
            await saveToCache(
              item.question,
              item.answer,
              item.category,
              undefined, // contextType
              undefined, // contextId
              3, // qualityScore
              ctx.user.id
            );
            successCount++;
          } catch (error) {
            failureCount++;
            errors.push(`問題 "${item.question.substring(0, 20)}..." 導入失敗: ${error instanceof Error ? error.message : '未知錯誤'}`);
            console.error(`[qaCacheAdmin.batchImport] 導入失敗:`, error);
          }
        }

        return {
          success: true,
          data: {
            successCount,
            failureCount,
            errors,
          },
        };
      }),

    // 獲取快取設定
    getSettings: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看快取設定",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 獲取快取相似度閘值設定
          const [setting] = await database
            .select()
            .from(systemSettings)
            .where(eq(systemSettings.key, "qa_cache_similarity_threshold"));

          // 如果沒有設定，返回預設值
          const threshold = setting ? parseFloat(setting.value) : 0.85;

          return {
            success: true,
            data: {
              similarityThreshold: threshold,
            },
          };
        } catch (error) {
          console.error("[qaCacheAdmin.getSettings] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取快取設定失敗",
          });
        }
      }),

    // 更新快取設定
    updateSettings: protectedProcedure
      .input(z.object({
        similarityThreshold: z.number().min(0.7).max(0.95),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能更新快取設定",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 檢查設定是否存在
          const [existing] = await database
            .select()
            .from(systemSettings)
            .where(eq(systemSettings.key, "qa_cache_similarity_threshold"));

          if (existing) {
            // 更新現有設定
            await database
              .update(systemSettings)
              .set({
                value: input.similarityThreshold.toString(),
                updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
              })
              .where(eq(systemSettings.key, "qa_cache_similarity_threshold"));
          } else {
            // 創建新設定
            await database.insert(systemSettings).values({
              key: "qa_cache_similarity_threshold",
              value: input.similarityThreshold.toString(),
              description: "問答快取系統的相似度閘值（範圍：0.7-0.95）",
            });
          }

          return {
            success: true,
            message: "快取設定已更新",
          };
        } catch (error) {
          console.error("[qaCacheAdmin.updateSettings] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "更新快取設定失敗",
          });
        }
      }),

    // 測試快取儲存功能
    testCacheSave: protectedProcedure
      .input(z.object({
        question: z.string(),
        answer: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能使用測試功能",
          });
        }

        try {
          console.log(`[testCacheSave] 開始測試快取儲存...`);
          console.log(`[testCacheSave] 問題: ${input.question}`);
          console.log(`[testCacheSave] 答案長度: ${input.answer.length}`);
          
          const { saveToCache } = await import('./qaCacheService');
          
          const cacheId = await saveToCache(
            input.question,
            input.answer,
            "general",
            undefined, // contextType
            undefined, // contextId
            3, // qualityScore
            ctx.user.id // createdBy
          );
          
          console.log(`[testCacheSave] 快取儲存成功，快取 ID: ${cacheId}`);
          
          return {
            success: true,
            message: `快取儲存成功，快取 ID: ${cacheId}`,
            cacheId,
          };
        } catch (error) {
          console.error("[testCacheSave] 錯誤:", error);
          console.error("[testCacheSave] 錯誤堆疊:", error instanceof Error ? error.stack : error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: `快取儲存失敗: ${error instanceof Error ? error.message : '未知錯誤'}`,
          });
        }
      }),
  }),

  // ==================== Token 統計（管理員專用）====================
  tokenStats: router({
    // 獲取 Token 使用總覽
    getOverview: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看 Token 統計",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 獲取總 Token 使用量（從 userUsageStats 表）
          const [tokenUsage] = await database
            .select({
              totalInputTokens: sql<number>`sum(${userUsageStats.inputTokens})`,
              totalOutputTokens: sql<number>`sum(${userUsageStats.outputTokens})`,
              totalTokens: sql<number>`sum(${userUsageStats.totalTokens})`,
            })
            .from(userUsageStats);

          // 獲取快取節省的 Token（從 qa_cache 表）
          const [cacheStats] = await database
            .select({
              totalTokensSaved: sql<number>`sum(${qaCache.tokensSaved})`,
              totalCacheHits: sql<number>`sum(${qaCache.hitCount})`,
            })
            .from(qaCache);

          const totalTokens = tokenUsage.totalTokens || 0;
          const tokensSaved = cacheStats.totalTokensSaved || 0;
          const cacheHits = cacheStats.totalCacheHits || 0;

          // 計算節省比例
          const savingsRate = totalTokens > 0 ? (tokensSaved / (totalTokens + tokensSaved)) * 100 : 0;

          // 計算快取命中率（假設每次快取命中節省一次 LLM 調用）
          const totalQueries = cacheHits; // 快取命中次數
          const cacheHitRate = totalQueries > 0 ? (cacheHits / totalQueries) * 100 : 0;

          return {
            success: true,
            data: {
              totalTokens,
              totalInputTokens: tokenUsage.totalInputTokens || 0,
              totalOutputTokens: tokenUsage.totalOutputTokens || 0,
              tokensSaved,
              savingsRate: Math.round(savingsRate * 100) / 100,
              cacheHits,
              cacheHitRate: Math.round(cacheHitRate * 100) / 100,
            },
          };
        } catch (error) {
          console.error("[tokenStats.getOverview] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取 Token 統計失敗",
          });
        }
      }),

    // 獲取每日 Token 使用趨勢
    getDailyTrend: protectedProcedure
      .input(z.object({
        days: z.number().min(1).max(90).default(30),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看 Token 趨勢",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 計算開始日期
          const startDate = new Date();
          startDate.setDate(startDate.getDate() - input.days);

          // 查詢每日 Token 使用量（使用原始 SQL）
          const dailyStats = await database.execute(sql`
            SELECT 
              DATE(date) as date,
              SUM(totalTokens) as totalTokens,
              SUM(inputTokens) as inputTokens,
              SUM(outputTokens) as outputTokens
            FROM user_usage_stats
            WHERE date >= ${startDate.toISOString()}
            GROUP BY DATE(date)
            ORDER BY DATE(date)
          `);

          return {
            success: true,
            data: dailyStats,
          };
        } catch (error) {
          console.error("[tokenStats.getDailyTrend] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取每日 Token 趨勢失敗",
          });
        }
      }),

    // 獲取快取命中率趨勢
    getCacheHitTrend: protectedProcedure
      .input(z.object({
        days: z.number().min(1).max(90).default(30),
      }))
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看快取命中率",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 計算開始日期
          const startDate = new Date();
          startDate.setDate(startDate.getDate() - input.days);

          // 查詢每日快取命中次數（使用原始 SQL）
          const dailyCacheHits = await database.execute(sql`
            SELECT 
              DATE(updated_at) as date,
              COUNT(*) as cacheHits,
              SUM(tokens_saved) as tokensSaved
            FROM qa_cache
            WHERE updated_at >= ${startDate.toISOString()}
            GROUP BY DATE(updated_at)
            ORDER BY DATE(updated_at)
          `);

          return {
            success: true,
            data: dailyCacheHits,
          };
        } catch (error) {
          console.error("[tokenStats.getCacheHitTrend] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取快取命中率趨勢失敗",
          });
        }
      }),

    // 獲取按功能分類的 Token 使用統計
    getByFeature: protectedProcedure
      .query(async ({ ctx }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "只有管理員才能查看功能統計",
          });
        }

        const database = await getDb();
        if (!database) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連線失敗",
          });
        }

        try {
          // 查詢不同主題的對話數量
          const conversationStats = await database
            .select({
              subject: conversations.subject,
              conversationCount: sql<number>`count(distinct ${conversations.id})`,
            })
            .from(conversations)
            .where(sql`${conversations.subject} IS NOT NULL`)
            .groupBy(conversations.subject);

          // 轉換主題名稱
          const result = conversationStats.map(stat => ({
            feature: stat.subject || '未知主題',
            conversationCount: stat.conversationCount || 0,
            // TODO: 實際 Token 使用量需要從其他地方獲取
            tokenUsage: 0,
          }));

          return {
            success: true,
            data: result,
          };
        } catch (error) {
          console.error("[tokenStats.getByFeature] 錯誤:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "獲取功能統計失敗",
          });
        }
      }),
  }),

  // =============================================
  // 個人題庫 (Personal Question Bank)
  // =============================================
  personalQuestions: router({
    // 取得自己的題庫列表
    list: protectedProcedure.query(async ({ ctx }) => {
      try {
        const items = await db.getPersonalQuestions(ctx.user.id);
        return { success: true, data: items };
      } catch (error) {
        console.error('[personalQuestions.list] 錯誤:', error);
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '取得題庫失敗' });
      }
    }),

    // 新增題庫（貼入 JSON）
    add: protectedProcedure
      .input(z.object({
        title: z.string().optional(),
        questionsJson: z.array(z.object({
          q: z.string(),
          opts: z.array(z.string()).min(2),
          ans: z.string(),
          explain: z.string().optional().default(''),
        })),
        pdfId: z.number().optional(),
        pageNumber: z.number().optional(),
        chapterId: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          // 只保留題目和四個選項都完整的題目
          const validQuestions = input.questionsJson.filter(
            q => q.q && q.opts && q.opts.length >= 4 && q.ans
          );
          if (validQuestions.length === 0) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: '沒有符合格式的完整題目（需有題目、4個選項、答案）' });
          }
          const item = await db.addPersonalQuestions({
            userId: ctx.user.id,
            title: input.title,
            questionsJson: validQuestions,
            pdfId: input.pdfId,
            pageNumber: input.pageNumber,
            chapterId: input.chapterId,
          });
          return { success: true, data: item, savedCount: validQuestions.length, totalCount: input.questionsJson.length };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[personalQuestions.add] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '儲存題庫失敗' });
        }
      }),

    // 刪除題庫
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        try {
          const ok = await db.deletePersonalQuestion(input.id, ctx.user.id);
          if (!ok) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到題庫或無權限刪除' });
          return { success: true };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[personalQuestions.delete] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '刪除題庫失敗' });
        }
      }),
  }),

  // ─── 題庫集 CRUD ──────────────────────────────────────────────────────────────────────
  questionBanks: router({
    /** 列出使用者所有題庫（可依 bookId 篩選） */
    list: protectedProcedure
      .input(z.object({ bookId: z.number().optional(), source: z.string().optional() }).optional())
      .query(async ({ ctx, input }) => {
      try {
        const banks = await db.getQuestionBanks(ctx.user.id, input?.bookId, input?.source);
        return { success: true, data: banks };
      } catch (error) {
        console.error('[questionBanks.list] 錯誤:', error);
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '載入題庫失敗' });
      }
    }),

    /** 建立新題庫 */
    create: protectedProcedure
      .input(z.object({
        title: z.string().min(1, '請輸入題庫標題'),
        questionType: z.enum(['choice', 'essay']),
        description: z.string().optional(),
        bookId: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          const bank = await db.createQuestionBank({
            userId: ctx.user.id,
            bookId: input.bookId,
            title: input.title,
            questionType: input.questionType,
            description: input.description,
          });
          return { success: true, data: bank };
        } catch (error) {
          console.error('[questionBanks.create] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '建立題庫失敗' });
        }
      }),

    /** 刪除題庫 */
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        try {
          const ok = await db.deleteMyQuestionBank(input.id, ctx.user.id);
          if (!ok) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });
          return { success: true };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[questionBanks.delete] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '刪除題庫失敗' });
        }
      }),

    /** 取得題庫的所有題目 */
    getQuestions: protectedProcedure
      .input(z.object({ bankId: z.number() }))
      .query(async ({ ctx, input }) => {
        try {
          const questions = await db.getBankQuestions(input.bankId, ctx.user.id);
          return { success: true, data: questions };
        } catch (error) {
          console.error('[questionBanks.getQuestions] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '載入題目失敗' });
        }
      }),

    /** 產生一次性匯入驗證碼（綁定 bookId，30分鐘有效） */
    generateImportToken: protectedProcedure
      .input(z.object({ bookId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        try {
          const token = await db.generateImportToken(ctx.user.id, input.bookId);
          return { success: true, token };
        } catch (error) {
          console.error('[questionBanks.generateImportToken] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '產生驗證碼失敗' });
        }
      }),


    /** 產生考古題庫專用一次性匯入驗證碼（不需要 bookId，30分鐘有效） */
    generateExamImportToken: protectedProcedure
      .mutation(async ({ ctx }) => {
        try {
          const token = await db.generateImportToken(ctx.user.id, null, 'exam');
          return { success: true, token };
        } catch (error) {
          console.error('[questionBanks.generateExamImportToken] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '產生驗證碼失敗' });
        }
      }),

    /** 追加題目（選擇題：JSON、申論題：單題），選擇題需帶 importToken 驗證 */ 
    appendQuestions: protectedProcedure
      .input(z.object({
        bankId: z.number(),
        questions: z.array(z.object({
          questionText: z.string(),
          optionsJson: z.array(z.string()).optional(),
          answer: z.string().optional(),
          explanation: z.string().optional(),
          referenceAnswer: z.string().optional(),
        })),
        importToken: z.string().optional(), // 選擇題必填，申論題不需要
        bookId: z.number().optional(),      // 搭配 importToken 使用
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          // 取得題庫資訊，確認題型
          const banks = await db.getQuestionBanks(ctx.user.id);
          const bank = banks.find(b => b.id === input.bankId);
          if (!bank) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });

          // 選擇題必須驗證 importToken（管理者跳過驗證）
          if ((bank as any).questionType === 'choice' && ctx.user.role !== 'admin') {
            if (!input.importToken) {
              throw new TRPCError({ code: 'FORBIDDEN', message: '選擇題需要驗證碼，請從「截圖問 AI」的「📝 測驗模式」取得 Prompt，再請 AI 回傳 JSON' });
            }
            // bookId=0 表示從 token 記錄自行取得 bookId
            // 從 token 表取得實際 bookId，不依賴前端傳入
            const dbConn = await getDb();
            if (!dbConn) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB not available' });
            const { importTokens } = await import('../drizzle/schema');
            const { eq } = await import('drizzle-orm');
            const [tokenRow] = await dbConn.select().from(importTokens).where(eq(importTokens.token, input.importToken));
            if (!tokenRow) throw new TRPCError({ code: 'FORBIDDEN', message: '驗證碼無效' });
            // 驗證 token 來源與題庫來源必須一致
            const bankSource = (bank as any).source || 'book';
            const tokenSource = (tokenRow as any).source || 'book';
            if (bankSource === 'exam' && tokenSource !== 'exam') {
              throw new TRPCError({ code: 'FORBIDDEN', message: '考古題庫只接受考古題專用驗證碼，請在考古題頁面點「選擇題（自創題庫）」並取得新的 Prompt' });
            }
            if (bankSource === 'book' && tokenSource !== 'book') {
              throw new TRPCError({ code: 'FORBIDDEN', message: '智能書本題庫只接受書本專用驗證碼，請在智能書本頁面點「測驗模式」取得 Prompt' });
            }
            const verify = await db.consumeImportToken(input.importToken, ctx.user.id, tokenRow.bookId);
            if (!verify.valid) {
              throw new TRPCError({ code: 'FORBIDDEN', message: verify.reason || '驗證碼無效' });
            }
          }

          const result = await db.appendQuestionsToBank({
            bankId: input.bankId,
            userId: ctx.user.id,
            questions: input.questions,
          });
          return { success: true, ...result };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[questionBanks.appendQuestions] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '新增題目失敗' });
        }
      }),

    /** 刪除單題 */
    deleteQuestion: protectedProcedure
      .input(z.object({ questionId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        try {
          const ok = await db.deleteBankQuestion(input.questionId, ctx.user.id);
          if (!ok) throw new TRPCError({ code: 'NOT_FOUND', message: '題目不存在' });
          return { success: true };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[questionBanks.deleteQuestion] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '刪除題目失敗' });
        }
      }),

    /** 批次刪除多題題目 */
    deleteQuestions: protectedProcedure
      .input(z.object({ questionIds: z.array(z.number()), bankId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        try {
          const deleted = await db.deleteBankQuestions(input.questionIds, ctx.user.id, input.bankId);
          return { deleted };
        } catch (error) {
          console.error('[questionBanks.deleteQuestions] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '批次刪除失敗' });
        }
      }),

    /** 將錯題存入「錯題本」（自動建立如果不存在） */
    saveToWrongBook: protectedProcedure
      .input(z.object({
        bookId: z.number(),
        source: z.enum(['book', 'exam', 'study']).default('book').optional(), // 來源：'exam' 為系統題庫錯題本，'book' 為學生自創
        bankSetTitle: z.string().optional(), // 系統題庫名稱（用於建立對應的錯題本）
        questions: z.array(z.object({
          questionText: z.string(),
          optionsJson: z.array(z.string()).optional(),
          answer: z.string().optional(),
          explanation: z.string().optional(),
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          const source = input.source || 'book';
          // 找到或建立「錯題本」（按 source 區分，避免系統題庫和學生自創混在一起）
          const banks = await db.getQuestionBanks(ctx.user.id);
          // 系統題庫錯題本：標題為「{bankSetTitle} 錯題本」，source='exam'
          // 學生自創錯題本：標題為「錯題本」，source='book'
          const wrongBookTitle = (source === 'exam' && input.bankSetTitle)
            ? `${input.bankSetTitle} 錯題本`
            : '錯題本';
          let wrongBook = banks.find(b =>
            b.title === wrongBookTitle &&
            (b as any).questionType === 'choice' &&
            (b as any).source === source
          );
          if (!wrongBook) {
            wrongBook = await db.createQuestionBank({
              userId: ctx.user.id,
              title: wrongBookTitle,
              questionType: 'choice',
              description: source === 'exam' ? `系統題庫「${input.bankSetTitle || ''}」的錯題本` : '自動儲存答錯的題目',
              source,
            });
          }
          // 去重：取得錯題本現有題目，比對 questionText 避免重複儲存
          const existingQs = await db.getBankQuestions(wrongBook.id, ctx.user.id);
          const existingTexts = new Set(existingQs.map((q: any) => (q.questionText || '').trim()));
          const newQuestions = input.questions.filter(q => !existingTexts.has((q.questionText || '').trim()));
          if (newQuestions.length === 0) {
            return { success: true, bankId: wrongBook.id, bankTitle: wrongBook.title, addedCount: 0, newTotal: existingQs.length, skipped: input.questions.length };
          }
          const result = await db.appendQuestionsToBank({
            bankId: wrongBook.id,
            userId: ctx.user.id,
            questions: newQuestions,
          });
          return { success: true, bankId: wrongBook.id, bankTitle: wrongBook.title, ...result, skipped: input.questions.length - newQuestions.length };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[questionBanks.saveToWrongBook] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '儲存錯題本失敗' });
        }
      }),

    updateQuestion: protectedProcedure
      .input(z.object({
        questionId: z.number(),
        questionText: z.string().min(1),
        optionsJson: z.array(z.string()).nullable().optional(),
        answer: z.string().nullable().optional(),
        explanation: z.string().nullable().optional(),
        referenceAnswer: z.string().nullable().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          const ok = await db.updateBankQuestion({
            questionId: input.questionId,
            userId: ctx.user.id,
            questionText: input.questionText,
            optionsJson: input.optionsJson,
            answer: input.answer,
            explanation: input.explanation,
            referenceAnswer: input.referenceAnswer,
          });
          if (!ok) throw new TRPCError({ code: 'NOT_FOUND', message: '題目不存在或無權限' });
          return { success: true };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[questionBanks.updateQuestion] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '更新題目失敗' });
        }
      }),

    // ─── AI 解析 ──────────────────────────────────────────────────────────────
    getEssayAnalyses: protectedProcedure
      .input(z.object({ questionId: z.number() }))
      .query(async ({ ctx, input }) => {
        try {
          const analyses = await db.getEssayAiAnalyses(input.questionId, ctx.user.id);
          return { data: analyses };
        } catch (error) {
          console.error('[questionBanks.getEssayAnalyses] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '取得解析失敗' });
        }
      }),

    saveEssayAnalysis: protectedProcedure
      .input(z.object({
        questionId: z.number(),
        aiProvider: z.string(),
        aiLabel: z.string(),
        analysisText: z.string().min(1),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          const result = await db.saveEssayAiAnalysis({
            questionId: input.questionId,
            userId: ctx.user.id,
            aiProvider: input.aiProvider,
            aiLabel: input.aiLabel,
            analysisText: input.analysisText,
          });
          return { success: true, id: result.id };
        } catch (error) {
          console.error('[questionBanks.saveEssayAnalysis] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '儲存解析失敗' });
        }
      }),

    deleteEssayAnalysis: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        try {
          await db.deleteEssayAiAnalysis(input.id, ctx.user.id);
          return { success: true };
        } catch (error) {
          console.error('[questionBanks.deleteEssayAnalysis] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '刪除解析失敗' });
        }
      }),

    /** 更新題庫標題 */
    updateBankTitle: protectedProcedure
      .input(z.object({
        bankId: z.number(),
        title: z.string().min(1, '請輸入題庫標題'),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          const ok = await db.updateBankTitle(input.bankId, ctx.user.id, input.title);
          if (!ok) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });
          return { success: true };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[questionBanks.updateBankTitle] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '更新題庫標題失敗' });
        }
      }),

    /** 從截圖問 AI 直接存入題庫（不需要 importToken，帶入書籍+章節來源） */
    /** 綜合練習：取得指定書本的所有選擇題題庫的題目 */
    getAllChoiceQuestions: protectedProcedure
      .input(z.object({ bookId: z.number().optional(), source: z.string().optional() }).optional())
      .query(async ({ ctx, input }) => {
        try {
          const questions = await db.getAllChoiceQuestions(ctx.user.id, input?.bookId, input?.source);
          return { success: true, data: questions };
        } catch (error) {
          console.error('[questionBanks.getAllChoiceQuestions] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '載入綜合題目失敗' });
        }
      }),

    appendFromScreenshot: protectedProcedure
      .input(z.object({
        bankId: z.number().optional(),        // 存入現有題庫（若不填則自動建立）
        newBankTitle: z.string().optional(),  // 若 bankId 未填，自動建立新題庫的標題
        bookId: z.number().optional(),        // 來源書籍 ID
        chapterId: z.number().optional(),     // 來源章節 ID
        chapterTitle: z.string().optional(),  // 來源章節標題（顯示用）
        bookTitle: z.string().optional(),     // 來源書籍標題（顯示用）
        source: z.string().optional(),        // 題庫來源：'book' | 'exam' | 'study'
        questions: z.array(z.object({
          questionText: z.string(),
          optionsJson: z.array(z.string()).optional(),
          answer: z.string().optional(),
          explanation: z.string().optional(),
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          let targetBankId = input.bankId;
          // 若未指定題庫，自動建立新題庫
          if (!targetBankId) {
            const title = input.newBankTitle || (input.bookTitle
              ? `${input.bookTitle}${input.chapterTitle ? ` - ${input.chapterTitle}` : ''} AI 出題`
              : 'AI 截圖出題');
            const bank = await db.createQuestionBank({
              userId: ctx.user.id,
              bookId: input.bookId,
              title,
              questionType: 'choice',
              description: input.chapterTitle ? `來源章節：${input.chapterTitle}` : undefined,
              source: input.source ?? 'book',
            });
            targetBankId = (bank as any).id;
          }
          if (!targetBankId) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '無法取得題庫 ID' });
          const result = await db.appendQuestionsToBank({
            bankId: targetBankId,
            userId: ctx.user.id,
            questions: input.questions,
          });
          return { success: true, bankId: targetBankId, ...result };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          console.error('[questionBanks.appendFromScreenshot] 錯誤:', error);
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '存入題庫失敗' });
        }
      }),
  }),

});

export type AppRouter = typeof appRouter;
