import { z } from "zod";
import { router, publicProcedure, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { systemSettings } from "../../drizzle/schema";
import { eq } from "drizzle-orm";

// 功能開關的 key 定義
const FEATURE_TOGGLE_KEYS = {
  STUDENT_PORTAL: "feature_toggle_student_portal",       // 智能專區整體開關
  PRACTICE_SYSTEM: "feature_toggle_practice_system",     // 1. 練題系統
  LEARNING_MATERIALS: "feature_toggle_learning_materials", // 2. 學習資料
  ESSAY_GRADING: "feature_toggle_essay_grading",         // 3. 申論批改
  SMART_CLASSROOM: "feature_toggle_smart_classroom",     // 4. 智能課堂
  LAW_BOOK: "feature_toggle_law_book",                   // 5. 六法全書
  MATERIAL_QA: "feature_toggle_material_qa",             // 6. 教材Q&A
} as const;

type FeatureToggleKey = typeof FEATURE_TOGGLE_KEYS[keyof typeof FEATURE_TOGGLE_KEYS];

// 預設值（全部開啟）
const DEFAULT_TOGGLES: Record<FeatureToggleKey, boolean> = {
  [FEATURE_TOGGLE_KEYS.STUDENT_PORTAL]: true,
  [FEATURE_TOGGLE_KEYS.PRACTICE_SYSTEM]: true,
  [FEATURE_TOGGLE_KEYS.LEARNING_MATERIALS]: true,
  [FEATURE_TOGGLE_KEYS.ESSAY_GRADING]: true,
  [FEATURE_TOGGLE_KEYS.SMART_CLASSROOM]: true,
  [FEATURE_TOGGLE_KEYS.LAW_BOOK]: true,
  [FEATURE_TOGGLE_KEYS.MATERIAL_QA]: true,
};

async function getToggleValue(key: FeatureToggleKey): Promise<boolean> {
  try {
    const database = await getDb();
    if (!database) return DEFAULT_TOGGLES[key];
    const rows = await database
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, key));
    if (rows.length === 0) return DEFAULT_TOGGLES[key];
    return rows[0].value === "true";
  } catch {
    return DEFAULT_TOGGLES[key];
  }
}

async function setToggleValue(key: FeatureToggleKey, value: boolean): Promise<void> {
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

export const featureTogglesRouter = router({
  // 公開查詢（學生端需要）
  getAll: publicProcedure.query(async () => {
    try {
      const database = await getDb();
      if (!database) {
        return {
          success: true,
          toggles: {
            student_portal: true,
            practice_system: true,
            learning_materials: true,
            essay_grading: true,
            smart_classroom: true,
            law_book: true,
            material_qa: true,
          },
        };
      }
      const allKeys = Object.values(FEATURE_TOGGLE_KEYS) as FeatureToggleKey[];
      const rows = await database.select().from(systemSettings);
      const settingsMap = new Map(rows.map(r => [r.key, r.value]));

      const result: Record<string, boolean> = {};
      for (const key of allKeys) {
        const shortKey = key.replace("feature_toggle_", "");
        result[shortKey] = settingsMap.has(key)
          ? settingsMap.get(key) === "true"
          : DEFAULT_TOGGLES[key as FeatureToggleKey];
      }
      return { success: true, toggles: result };
    } catch (error) {
      console.error("[featureToggles.getAll] 錯誤:", error);
      // 出錯時返回全部開啟的預設值
      return {
        success: true,
        toggles: {
          student_portal: true,
          practice_system: true,
          learning_materials: true,
          essay_grading: true,
          smart_classroom: true,
          law_book: true,
          material_qa: true,
        },
      };
    }
  }),

  // 管理員更新開關
  update: adminProcedure
    .input(
      z.object({
        key: z.enum([
          "student_portal",
          "practice_system",
          "learning_materials",
          "essay_grading",
          "smart_classroom",
          "law_book",
          "material_qa",
        ]),
        enabled: z.boolean(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const fullKey = `feature_toggle_${input.key}` as FeatureToggleKey;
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

  // 管理員批量更新
  updateAll: adminProcedure
    .input(
      z.object({
        toggles: z.record(z.boolean()),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const validKeys = [
          "student_portal",
          "practice_system",
          "learning_materials",
          "essay_grading",
          "smart_classroom",
          "law_book",
          "material_qa",
        ];
        for (const [key, value] of Object.entries(input.toggles)) {
          if (validKeys.includes(key)) {
            const fullKey = `feature_toggle_${key}` as FeatureToggleKey;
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
});
