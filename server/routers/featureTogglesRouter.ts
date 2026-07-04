import { z } from "zod";
import { router, publicProcedure, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { systemSettings, classVerifications, pdfCategories } from "../../drizzle/schema";
import { eq, sql, gt } from "drizzle-orm";

// 全站學生存取開關 key
const STUDENT_ACCESS_KEY = "system_student_access_enabled";
// 課程免費開放開關 key（開啟後所有學員不需購課即可進入所有課程）
const COURSE_FREE_ACCESS_KEY = "system_course_free_access";
// 允許學生匯出 Word 開關 key
const STUDENT_EXPORT_WORD_KEY = "system_student_export_word_enabled";

// TutorChat Tab 開關 key（智能書本內各分頁）
const TUTOR_TAB_TOGGLE_KEYS = {
  CHAT:          "tutor_tab_chat",          // 智能問答
  CLASSROOM:     "tutor_tab_classroom",     // 智能課堂
  LESSONPOINTS:  "tutor_tab_lessonpoints",  // 智能知識
  CHAPTERS:      "tutor_tab_chapters",      // 智能書本
  LECTURE:       "tutor_tab_lecture",       // 智能影音
  PRACTICE:      "tutor_tab_practice",      // 智能練題
  SOLVE:         "tutor_tab_solve",         // 智能題庫
  NOTES:         "tutor_tab_notes",         // 智能筆記
  DRAWING_NOTES: "tutor_tab_drawing_notes", // 智能手稿
  CALENDAR:      "tutor_tab_calendar",      // 智能考情
} as const;

const VALID_TUTOR_TAB_KEYS = [
  "chat", "classroom", "lessonpoints", "chapters", "lecture",
  "practice", "solve", "notes", "drawing_notes", "calendar",
] as const;

type TutorTabKey = typeof VALID_TUTOR_TAB_KEYS[number];

function isMissingSmartBookSettingsTable(error: unknown) {
  const candidate = error as any;
  return (
    candidate?.code === "ER_NO_SUCH_TABLE" ||
    candidate?.cause?.code === "ER_NO_SUCH_TABLE" ||
    (typeof candidate?.message === "string" && candidate.message.includes("smart_book_settings")) ||
    (typeof candidate?.cause?.sqlMessage === "string" && candidate.cause.sqlMessage.includes("smart_book_settings"))
  );
}

// 功能開關的 key 定義
const FEATURE_TOGGLE_KEYS = {
  STUDENT_PORTAL: "feature_toggle_student_portal",       // 智能專區整體開關
  PRACTICE_SYSTEM: "feature_toggle_practice_system",     // 1. 練題系統
  LEARNING_MATERIALS: "feature_toggle_learning_materials", // 2. 智能題庫
  ESSAY_GRADING: "feature_toggle_essay_grading",         // 3. 申論批改
  SMART_CLASSROOM: "feature_toggle_smart_classroom",     // 4. 智能課堂
  LAW_BOOK: "feature_toggle_law_book",                   // 5. 六法全書
  MATERIAL_QA: "feature_toggle_material_qa",             // 6. 教材Q&A
  AUDITORY_HALL: "feature_toggle_auditory_hall",         // 7. 知識達試聽館
  AI_QUESTION_BANK: "feature_toggle_ai_question_bank",   // 8. 智能題庫練習
  SMART_BOOKS: "feature_toggle_smart_books",             // 9. 智能書本
  ACCOUNTING: "feature_toggle_accounting",               // 10. 會計實務助手
  VIDEO_COURSE: "feature_toggle_video_course",             // 11. 智能影音
  AI_TUTOR_GROUP: "feature_toggle_ai_tutor_group",          // 12. AI 助教群
  AI_NOTE_TOOLS: "feature_toggle_ai_note_tools",
} as const;

// 內部開關 key（管理員測試用）
const INTERNAL_TOGGLE_KEYS = {
  STUDENT_PORTAL: "feature_toggle_student_portal_internal",
  PRACTICE_SYSTEM: "feature_toggle_practice_system_internal",
  LEARNING_MATERIALS: "feature_toggle_learning_materials_internal",
  ESSAY_GRADING: "feature_toggle_essay_grading_internal",
  SMART_CLASSROOM: "feature_toggle_smart_classroom_internal",
  LAW_BOOK: "feature_toggle_law_book_internal",
  MATERIAL_QA: "feature_toggle_material_qa_internal",
  AUDITORY_HALL: "feature_toggle_auditory_hall_internal",
  AI_QUESTION_BANK: "feature_toggle_ai_question_bank_internal",
  SMART_BOOKS: "feature_toggle_smart_books_internal",
  ACCOUNTING: "feature_toggle_accounting_internal",
  VIDEO_COURSE: "feature_toggle_video_course_internal",
  AI_TUTOR_GROUP: "feature_toggle_ai_tutor_group_internal",
  AI_NOTE_TOOLS: "feature_toggle_ai_note_tools_internal",
} as const;

type FeatureToggleKey = typeof FEATURE_TOGGLE_KEYS[keyof typeof FEATURE_TOGGLE_KEYS];
type InternalToggleKey = typeof INTERNAL_TOGGLE_KEYS[keyof typeof INTERNAL_TOGGLE_KEYS];

// TutorChat Tab 預設值（全部開啟）
const DEFAULT_TUTOR_TAB_TOGGLES: Record<string, boolean> = {
  [TUTOR_TAB_TOGGLE_KEYS.CHAT]: true,
  [TUTOR_TAB_TOGGLE_KEYS.CLASSROOM]: true,
  [TUTOR_TAB_TOGGLE_KEYS.LESSONPOINTS]: true,
  [TUTOR_TAB_TOGGLE_KEYS.CHAPTERS]: true,
  [TUTOR_TAB_TOGGLE_KEYS.LECTURE]: true,
  [TUTOR_TAB_TOGGLE_KEYS.PRACTICE]: true,
  [TUTOR_TAB_TOGGLE_KEYS.SOLVE]: true,
  [TUTOR_TAB_TOGGLE_KEYS.NOTES]: true,
  [TUTOR_TAB_TOGGLE_KEYS.DRAWING_NOTES]: true,
  [TUTOR_TAB_TOGGLE_KEYS.CALENDAR]: true,
};

// 預設値（外部全部開啟，內部全部開啟）
const DEFAULT_TOGGLES: Record<string, boolean> = {
  [FEATURE_TOGGLE_KEYS.STUDENT_PORTAL]: true,
  [FEATURE_TOGGLE_KEYS.PRACTICE_SYSTEM]: true,
  [FEATURE_TOGGLE_KEYS.LEARNING_MATERIALS]: true,
  [FEATURE_TOGGLE_KEYS.ESSAY_GRADING]: true,
  [FEATURE_TOGGLE_KEYS.SMART_CLASSROOM]: true,
  [FEATURE_TOGGLE_KEYS.LAW_BOOK]: true,
  [FEATURE_TOGGLE_KEYS.MATERIAL_QA]: true,
  [FEATURE_TOGGLE_KEYS.AUDITORY_HALL]: true,
  [FEATURE_TOGGLE_KEYS.AI_QUESTION_BANK]: false,
  [FEATURE_TOGGLE_KEYS.SMART_BOOKS]: false,
  [FEATURE_TOGGLE_KEYS.ACCOUNTING]: true,
  [FEATURE_TOGGLE_KEYS.VIDEO_COURSE]: false,              // 智能影音預設關閉（需管理員手動開啟）
  [FEATURE_TOGGLE_KEYS.AI_TUTOR_GROUP]: false,             // AI 助教群預設關閉
  [FEATURE_TOGGLE_KEYS.AI_NOTE_TOOLS]: false,              // 截圖問 AI / 貼回 AI 筆記預設關閉
  // 內部預設全部開啟
  [INTERNAL_TOGGLE_KEYS.STUDENT_PORTAL]: true,
  [INTERNAL_TOGGLE_KEYS.PRACTICE_SYSTEM]: true,
  [INTERNAL_TOGGLE_KEYS.LEARNING_MATERIALS]: true,
  [INTERNAL_TOGGLE_KEYS.ESSAY_GRADING]: true,
  [INTERNAL_TOGGLE_KEYS.SMART_CLASSROOM]: true,
  [INTERNAL_TOGGLE_KEYS.LAW_BOOK]: true,
  [INTERNAL_TOGGLE_KEYS.MATERIAL_QA]: true,
  [INTERNAL_TOGGLE_KEYS.AUDITORY_HALL]: true,
  [INTERNAL_TOGGLE_KEYS.AI_QUESTION_BANK]: true,
  [INTERNAL_TOGGLE_KEYS.ACCOUNTING]: true,
  [INTERNAL_TOGGLE_KEYS.VIDEO_COURSE]: true,              // 管理員內部開關預設開啟
  [INTERNAL_TOGGLE_KEYS.AI_TUTOR_GROUP]: true,             // 管理員內部開關預設開啟
  [INTERNAL_TOGGLE_KEYS.AI_NOTE_TOOLS]: false,             // 截圖問 AI / 貼回 AI 筆記內部預設關閉
};

async function getToggleValue(key: string): Promise<boolean> {
  try {
    const database = await getDb();
    if (!database) return DEFAULT_TOGGLES[key] ?? true;
    const rows = await database
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, key));
    if (rows.length === 0) return DEFAULT_TOGGLES[key] ?? true;
    return rows[0].value === "true";
  } catch {
    return DEFAULT_TOGGLES[key] ?? true;
  }
}

async function setToggleValue(key: string, value: boolean): Promise<void> {
  const database = await getDb();
  if (!database) throw new Error("Database not available");
  const existing = await database
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, key));
  if (existing.length > 0) {
    await database
      .update(systemSettings)
      .set({ value: value ? "true" : "false" })
      .where(eq(systemSettings.key, key));
  } else {
    await database.insert(systemSettings).values({
      key,
      value: value ? "true" : "false",
      description: `功能開關: ${key}`,
    });
  }
}

// AI 變化題開關 key
const AI_VARIATION_KEY = "feature_ai_variation_enabled";

// AI 問答面板開關 key（智能書本右側 AI 問答面板）
const AI_CHAT_PANEL_KEY = "feature_ai_chat_panel_enabled";

// 講義章節側欄開關 key（講義書本是否顯示章節目錄側欄）
const HANDOUT_SIDEBAR_KEY = "feature_handout_sidebar_enabled";

const VALID_FEATURE_KEYS = [
  "student_portal",
  "practice_system",
  "learning_materials",
  "essay_grading",
  "smart_classroom",
  "law_book",
  "material_qa",
  "auditory_hall",
  "ai_question_bank",
  "smart_books",
  "accounting",
  "video_course",
  "ai_tutor_group",
  "ai_note_tools",
] as const;

type FeatureKey = typeof VALID_FEATURE_KEYS[number];

function getDefaultFeatureToggles(scope: "external" | "internal" = "external"): Record<string, boolean> {
  const suffix = scope === "internal" ? "_internal" : "";
  return Object.fromEntries(
    VALID_FEATURE_KEYS.map((key) => {
      const fullKey = `feature_toggle_${key}${suffix}`;
      return [key, DEFAULT_TOGGLES[fullKey] ?? true];
    })
  );
}

export const featureTogglesRouter = router({
  // ===== TutorChat Tab 開關（公開查詢，學生端需要） =====
  getTutorTabToggles: publicProcedure
    .input(z.object({ bookId: z.number().optional() }).optional())
    .query(async ({ input }) => {
    try {
      const database = await getDb();
      if (!database) {
        return { toggles: Object.fromEntries(VALID_TUTOR_TAB_KEYS.map(k => [k, true])) };
      }
      const rows = await database.select().from(systemSettings);
      const settingsMap = new Map(rows.map(r => [r.key, r.value]));
      const result: Record<string, boolean> = {};
      for (const key of VALID_TUTOR_TAB_KEYS) {
        const fullKey = `tutor_tab_${key}`;
        result[key] = settingsMap.has(fullKey)
          ? settingsMap.get(fullKey) === "true"
          : (DEFAULT_TUTOR_TAB_TOGGLES[fullKey] ?? true);
      }
      // 若有 bookId，用書本的 tabConfig 覆蓋全站設定
      if (input?.bookId) {
        try {
          const { smartBooks, smartBookSettings } = await import("../../drizzle/schema");
          const { eq } = await import("drizzle-orm");
          const [book] = await database.select({ tabConfig: smartBooks.tabConfig }).from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
          if (book?.tabConfig) {
            const tc = typeof book.tabConfig === 'string' ? JSON.parse(book.tabConfig) : book.tabConfig as Record<string, boolean>;
            // tabConfig 的 key 對應關係
            const keyMap: Record<string, string> = {
              showBook: 'chapters',
              showVideo: 'lecture',
              showQuiz: 'solve',
              showNote: 'notes',
              showHandwriting: 'drawing_notes',
              showPractice: 'practice',
            };
            for (const [tcKey, tabKey] of Object.entries(keyMap)) {
              if (tc[tcKey] === false) result[tabKey] = false;
            }
            // 智能影音不是每本書都有：單本書必須明確開啟 showVideo 才顯示。
            // 舊資料若缺少 showVideo，後台畫面會呈現關閉，學生端也應一致隱藏。
            if (tc.showVideo !== true) result.lecture = false;
          }
          // 從 smart_book_settings 讀取練題子頁簽開關和筆記子功能開關
          const [bookSettings] = await database
            .select({
              quizEnabled: smartBookSettings.quizEnabled,
              essayEnabled: smartBookSettings.essayEnabled,
              practiceBookEnabled: smartBookSettings.practiceBookEnabled,
              practiceMockEnabled: smartBookSettings.practiceMockEnabled,
              practiceWrongbookEnabled: smartBookSettings.practiceWrongbookEnabled,
              practiceLinkedExamEnabled: smartBookSettings.practiceLinkedExamEnabled,
              noteAskTeacherEnabled: smartBookSettings.noteAskTeacherEnabled,
              enableAnswerMask: smartBookSettings.enableAnswerMask,
              enableChapterSummaryBtn: smartBookSettings.enableChapterSummaryBtn,
            })
            .from(smartBookSettings)
            .where(eq(smartBookSettings.bookId, input.bookId))
            .limit(1);
          if (bookSettings) {
            // quizEnabled = 0 時隱藏智能練題 Tab
            if (bookSettings.quizEnabled === 0) result['practice'] = false;
            // essayEnabled = 0 時隱藏申論題按鈕
            result['essay'] = bookSettings.essayEnabled !== 0;
            // 練題子頁簼開關（預設全開）
            result['practice_book'] = bookSettings.practiceBookEnabled !== 0;
            result['practice_mock'] = bookSettings.practiceMockEnabled !== 0;
            result['practice_wrongbook'] = bookSettings.practiceWrongbookEnabled !== 0;
            result['practice_linked_exam'] = bookSettings.practiceLinkedExamEnabled !== 0;
            // 筆記子功能開關
            result['note_ask_teacher'] = bookSettings.noteAskTeacherEnabled !== 0;
            // PDF 學習功能開關
            result['enable_answer_mask'] = bookSettings.enableAnswerMask !== 0;
            result['enable_chapter_summary_btn'] = bookSettings.enableChapterSummaryBtn !== 0;
          }
        } catch (e) {
          if (isMissingSmartBookSettingsTable(e)) {
            console.warn('[getTutorTabToggles] smart_book_settings 缺表，改用預設設定');
          } else {
            console.error('[getTutorTabToggles] 讀取書本設定失敗:', e);
          }
        }
      }
      return { toggles: result };
    } catch {
      return { toggles: Object.fromEntries(VALID_TUTOR_TAB_KEYS.map(k => [k, true])) };
    }
  }),

  // 管理員更新 TutorChat Tab 開關
  updateTutorTab: adminProcedure
    .input(z.object({ key: z.enum(VALID_TUTOR_TAB_KEYS), enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        const fullKey = `tutor_tab_${input.key}`;
        await setToggleValue(fullKey, input.enabled);
        return { success: true };
      } catch (error) {
        console.error("[featureToggles.updateTutorTab] 錯誤:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "更新 Tab 開關失敗" });
      }
    }),

  // ===== 全站學生存取開關 =====
  // 公開查詢：學生端需要知道是否可以存取
  getStudentAccess: publicProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { enabled: true }; // 預設開放
      const rows = await database
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, STUDENT_ACCESS_KEY));
      if (rows.length === 0) return { enabled: true }; // 預設開放
      return { enabled: rows[0].value === "true" };
    } catch {
      return { enabled: true }; // 出錯時預設開放
    }
  }),

  // 查詢課程免費開放開關（學生端需要）
  getCourseFreeAccess: publicProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { enabled: false };
      const rows = await database
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, COURSE_FREE_ACCESS_KEY));
      if (rows.length === 0) return { enabled: false };
      return { enabled: rows[0].value === "true" };
    } catch {
      return { enabled: false };
    }
  }),

  // 管理員設定課程免費開放開關
  setCourseFreeAccess: adminProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        await setToggleValue(COURSE_FREE_ACCESS_KEY, input.enabled);
        return { success: true };
      } catch (error) {
        console.error("[featureToggles.setCourseFreeAccess] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "更新課程免費開放開關失敗",
        });
      }
    }),

  // 查詢是否允許學生匯出 Word（學生端需要）
  getStudentExportWord: publicProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { enabled: false }; // 預設關閉（只有管理員可匯出）
      const rows = await database
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, STUDENT_EXPORT_WORD_KEY));
      if (rows.length === 0) return { enabled: false };
      return { enabled: rows[0].value === "true" };
    } catch {
      return { enabled: false };
    }
  }),

  // 管理員設定是否允許學生匯出 Word
  setStudentExportWord: adminProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        await setToggleValue(STUDENT_EXPORT_WORD_KEY, input.enabled);
        return { success: true };
      } catch (error) {
        console.error("[featureToggles.setStudentExportWord] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "更新學生匯出 Word 開關失敗",
        });
      }
    }),

  // 管理員設定全站學生存取開關
  setStudentAccess: adminProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        await setToggleValue(STUDENT_ACCESS_KEY, input.enabled);
        return { success: true };
      } catch (error) {
        console.error("[featureToggles.setStudentAccess] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "更新學生存取開關失敗",
        });
      }
    }),

  // 公開查詢（學生端需要）- 只回傳外部開關
  getAll: publicProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) {
        return {
          success: true,
          toggles: getDefaultFeatureToggles(),
        };
      }
      const rows = await database.select().from(systemSettings);
      const settingsMap = new Map(rows.map(r => [r.key, r.value]));

      const result: Record<string, boolean> = {};
      for (const key of VALID_FEATURE_KEYS) {
        const fullKey = `feature_toggle_${key}`;
        result[key] = settingsMap.has(fullKey)
          ? settingsMap.get(fullKey) === "true"
          : (DEFAULT_TOGGLES[fullKey] ?? true);
      }
      return { success: true, toggles: result };
    } catch (error) {
      console.error("[featureToggles.getAll] 錯誤:", error);
      return {
        success: true,
        toggles: getDefaultFeatureToggles(),
      };
    }
  }),

  // 管理員查詢（含內部/外部雙層開關）
  getAllAdmin: adminProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) {
        return {
          success: true,
          external: getDefaultFeatureToggles("external"),
          internal: getDefaultFeatureToggles("internal"),
        };
      }
      const rows = await database.select().from(systemSettings);
      const settingsMap = new Map(rows.map(r => [r.key, r.value]));

      const external: Record<string, boolean> = {};
      const internal: Record<string, boolean> = {};

      for (const key of VALID_FEATURE_KEYS) {
        const extKey = `feature_toggle_${key}`;
        const intKey = `feature_toggle_${key}_internal`;
        external[key] = settingsMap.has(extKey)
          ? settingsMap.get(extKey) === "true"
          : (DEFAULT_TOGGLES[extKey] ?? true);
        internal[key] = settingsMap.has(intKey)
          ? settingsMap.get(intKey) === "true"
          : (DEFAULT_TOGGLES[intKey] ?? true);
      }
      return { success: true, external, internal };
    } catch (error) {
      console.error("[featureToggles.getAllAdmin] 錯誤:", error);
      return {
        success: true,
        external: getDefaultFeatureToggles("external"),
        internal: getDefaultFeatureToggles("internal"),
      };
    }
  }),

  // 管理員更新外部開關
  update: adminProcedure
    .input(
      z.object({
        key: z.enum(VALID_FEATURE_KEYS),
        enabled: z.boolean(),
        scope: z.enum(["external", "internal"]).default("external"),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const suffix = input.scope === "internal" ? "_internal" : "";
        const fullKey = `feature_toggle_${input.key}${suffix}`;
        await setToggleValue(fullKey, input.enabled);
        return { success: true };
      } catch (error) {
        console.error("[featureToggles.update] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "更新功能開關失敗",
        });
      }
    }),

  // ===== 智能課堂：取得所有科目清單（用於勾選隱藏） =====
  listAllSubjects: adminProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { subjects: [] };
      // 從 pdfCategories 取得所有科目（與 listCategories 使用相同資料來源，確保名稱一致）
      const cats = await database.select().from(pdfCategories).orderBy(pdfCategories.displayOrder, pdfCategories.id);
      // 返回 name 和 displayName 的配對，前端顯示 displayName，儲存時使用 name 和 displayName 兩個都存
      const subjects = cats.map((c: any) => ({
        name: c.name,
        displayName: c.displayName || c.name,
        isActive: c.isActive,
      }));
      return { subjects };
    } catch {
      return { subjects: [] };
    }
  }),
  // 取得目前隱藏的科目清單
  getHiddenSubjects: protectedProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { hiddenSubjects: [] };
      const rows = await database
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, 'smart_classroom_hidden_subjects'));
      if (rows.length === 0) return { hiddenSubjects: [] };
      try {
        return { hiddenSubjects: JSON.parse(rows[0].value) as string[] };
      } catch {
        return { hiddenSubjects: [] };
      }
    } catch {
      return { hiddenSubjects: [] };
    }
  }),
  // 設定隱藏的科目清單
  setHiddenSubjects: adminProcedure
    .input(z.object({ hiddenSubjects: z.array(z.string()) }))
    .mutation(async ({ input }) => {
      try {
        const database = await getDb();
        if (!database) throw new Error('Database not available');
        const value = JSON.stringify(input.hiddenSubjects);
        const existing = await database.select().from(systemSettings).where(eq(systemSettings.key, 'smart_classroom_hidden_subjects'));
        if (existing.length > 0) {
          await database.update(systemSettings).set({ value }).where(eq(systemSettings.key, 'smart_classroom_hidden_subjects'));
        } else {
          await database.insert(systemSettings).values({ key: 'smart_classroom_hidden_subjects', value, description: '智能課堂隱藏科目清單' });
        }
        return { success: true };
      } catch (error) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '更新隱藏科目失敗' });
      }
    }),

  // ===== 智能課堂：是否排除智能題庫向量化的科目 =====
  getSmartClassroomExcludeLearningMaterial: protectedProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { enabled: false };
      const rows = await database
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, 'smart_classroom_exclude_learning_material'));
      if (rows.length === 0) return { enabled: false }; // 預設不排除
      return { enabled: rows[0].value === 'true' };
    } catch {
      return { enabled: false };
    }
  }),
  setSmartClassroomExcludeLearningMaterial: adminProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        await setToggleValue('smart_classroom_exclude_learning_material', input.enabled);
        return { success: true };
      } catch (error) {
        console.error('[featureToggles.setSmartClassroomExcludeLearningMaterial] 錯誤:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: '更新智能課堂設定失敗',
        });
      }
    }),

  // 檢查用戶是否已有任一班內生驗證記錄（全域通過）
  checkGlobalClassVerification: protectedProcedure.query(async ({ ctx }) => {
    try {
      const db = await getDb();
      if (!db) return { verified: false };
      // 管理員永遠通過
      if (ctx.user.role === 'admin') return { verified: true };
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      // 查詢該用戶是否有任一有效的班內生驗證記錄
      const [record] = await db.select().from(classVerifications)
        .where(eq(classVerifications.userId, ctx.user.id))
        .limit(1);
      if (!record) return { verified: false };
      // 檢查是否在有效期內
      const expiresAt = new Date(record.expiresAt);
      const isValid = expiresAt > new Date();
      return { verified: isValid, expiresAt: record.expiresAt };
    } catch {
      return { verified: false };
    }
  }),

  // ===== 功能密碼保護（外部訪客需輸入密碼才能使用） =====
  // 取得指定功能的密碼（管理員用）
  getFeaturePassword: adminProcedure
    .input(z.object({ feature: z.enum(['smart_books', 'video_course', 'smart_classroom', 'practice_system', 'learning_materials', 'essay_grading', 'law_book', 'material_qa', 'auditory_hall', 'ai_question_bank', 'accounting']) }))
    .query(async ({ input }) => {
      try {
        const database = await getDb();
        if (!database) return { password: '' };
        const key = `feature_password_${input.feature}`;
        const rows = await database.select().from(systemSettings).where(eq(systemSettings.key, key));
        return { password: rows.length > 0 ? rows[0].value : '' };
      } catch {
        return { password: '' };
      }
    }),
  // 設定指定功能的密碼（管理員用）
  setFeaturePassword: adminProcedure
    .input(z.object({ feature: z.enum(['smart_books', 'video_course', 'smart_classroom', 'practice_system', 'learning_materials', 'essay_grading', 'law_book', 'material_qa', 'auditory_hall', 'ai_question_bank', 'accounting']), password: z.string() }))
    .mutation(async ({ input }) => {
      try {
        const database = await getDb();
        if (!database) throw new Error('Database not available');
        const key = `feature_password_${input.feature}`;
        const existing = await database.select().from(systemSettings).where(eq(systemSettings.key, key));
        if (existing.length > 0) {
          await database.update(systemSettings).set({ value: input.password }).where(eq(systemSettings.key, key));
        } else {
          await database.insert(systemSettings).values({ key, value: input.password, description: `功能密碼: ${input.feature}` });
        }
        return { success: true };
      } catch (error) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '設定密碼失敗' });
      }
    }),
  // 驗證功能密碼（公開 procedure，外部使用者用）
  verifyFeaturePassword: publicProcedure
    .input(z.object({ feature: z.enum(['smart_books', 'video_course', 'smart_classroom', 'practice_system', 'learning_materials', 'essay_grading', 'law_book', 'material_qa', 'auditory_hall', 'ai_question_bank', 'accounting']), password: z.string() }))
    .mutation(async ({ input }) => {
      try {
        const database = await getDb();
        if (!database) return { valid: false };
        const key = `feature_password_${input.feature}`;
        const rows = await database.select().from(systemSettings).where(eq(systemSettings.key, key));
        // 若未設定密碼，直接放行
        if (rows.length === 0 || rows[0].value === '') return { valid: true };
        return { valid: rows[0].value === input.password };
      } catch {
        return { valid: false };
      }
    }),
  // 檢查功能是否需要密碼（公開 procedure）
  checkFeaturePasswordRequired: publicProcedure
    .input(z.object({ feature: z.enum(['smart_books', 'video_course', 'smart_classroom', 'practice_system', 'learning_materials', 'essay_grading', 'law_book', 'material_qa', 'auditory_hall', 'ai_question_bank', 'accounting']) }))
    .query(async ({ input }) => {
      try {
        const database = await getDb();
        if (!database) return { required: false };
        const key = `feature_password_${input.feature}`;
        const rows = await database.select().from(systemSettings).where(eq(systemSettings.key, key));
        return { required: rows.length > 0 && rows[0].value !== '' };
      } catch {
        return { required: false };
      }
    }),

  // 查詢 AI 問答面板開關（學生端需要）
  getAiChatPanel: publicProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { enabled: true }; // 預設開啟
      const rows = await database
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, AI_CHAT_PANEL_KEY));
      if (rows.length === 0) return { enabled: true }; // 預設開啟
      return { enabled: rows[0].value === 'true' };
    } catch {
      return { enabled: true };
    }
  }),

  // 管理員設定 AI 問答面板開關
  setAiChatPanel: adminProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        await setToggleValue(AI_CHAT_PANEL_KEY, input.enabled);
        return { success: true };
      } catch (error) {
        console.error('[featureToggles.setAiChatPanel] 錯誤:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: '更新 AI 問答面板開關失敗',
        });
      }
    }),

  // 查詢 AI 變化題開關（學生端需要）
  getAiVariation: publicProcedure.query(async () => {
    try {
      return { enabled: await getToggleValue(AI_VARIATION_KEY) };
    } catch {
      return { enabled: true }; // 預設開啟
    }
  }),

  // 管理員設定 AI 變化題開關
  setAiVariation: adminProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        await setToggleValue(AI_VARIATION_KEY, input.enabled);
        return { success: true };
      } catch (error) {
        console.error("[featureToggles.setAiVariation] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "更新 AI 變化題開關失敗",
        });
      }
    }),

  updateAll: adminProcedure
    .input(
      z.object({
        toggles: z.record(z.boolean()),
        scope: z.enum(["external", "internal"]).default("external"),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const suffix = input.scope === "internal" ? "_internal" : "";
        for (const [key, value] of Object.entries(input.toggles)) {
          if ((VALID_FEATURE_KEYS as readonly string[]).includes(key)) {
            const fullKey = `feature_toggle_${key}${suffix}`;
            await setToggleValue(fullKey, value);
          }
        }
        return { success: true };
      } catch (error) {
        console.error("[featureToggles.updateAll] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "批量更新功能開關失敗",
        });
      }
    }),

  // 查詢講義章節側欄開關（公開，學生端需要）
  getHandoutSidebar: publicProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) return { enabled: false };
      const rows = await database
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, HANDOUT_SIDEBAR_KEY));
      if (rows.length === 0) return { enabled: false };
      return { enabled: rows[0].value === 'true' };
    } catch {
      return { enabled: false };
    }
  }),

  // 管理員設定講義章節側欄開關
  setHandoutSidebar: adminProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ input }) => {
      try {
        await setToggleValue(HANDOUT_SIDEBAR_KEY, input.enabled);
        return { success: true };
      } catch (error) {
        console.error('[featureToggles.setHandoutSidebar] 錯誤:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: '更新講義章節側欄開關失敗',
        });
      }
    }),
});
