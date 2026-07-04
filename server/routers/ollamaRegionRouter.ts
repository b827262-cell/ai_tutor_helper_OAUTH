/**
 * Ollama 區域 IP 對應管理 Router
 * 管理者可設定 IP 範圍 → Ollama 端點的對應規則
 * 
 * 資料庫欄位對應：
 * - ollama_regions: id, name, description, ollama_endpoint, ollama_model, is_enabled, priority
 * - ollama_region_ip_rules: id, region_id, ip_cidr, description, is_enabled
 */
import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { ollamaRegions, ollamaRegionIpRules } from "../../drizzle/schema";
import { eq, asc } from "drizzle-orm";
import { getClientIp, resolveOllamaRegionByIp } from "../ipRegionResolver";

export const ollamaRegionRouter = router({
  // 取得所有區域（含 IP 規則）
  listRegions: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const regions = await db.select().from(ollamaRegions).orderBy(asc(ollamaRegions.priority));
    const rules = await db.select().from(ollamaRegionIpRules).orderBy(asc(ollamaRegionIpRules.id));
    // 統一欄位名稱供前端使用（camelCase 別名）
    return regions.map(r => ({
      id: r.id,
      regionName: r.name,
      description: r.description,
      ollamaEndpoint: r.ollamaEndpoint,
      ollamaModel: r.ollamaModel,
      isActive: r.isEnabled,
      sortOrder: r.priority,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      ipRules: rules
        .filter(rule => rule.regionId === r.id)
        .map(rule => ({
          id: rule.id,
          regionId: rule.regionId,
          cidr: rule.ipCidr,
          description: rule.description,
          isActive: rule.isEnabled,
          createdAt: rule.createdAt,
        })),
    }));
  }),

  // 新增區域
  createRegion: adminProcedure.input(z.object({
    regionName: z.string().min(1),
    ollamaEndpoint: z.string().url(),
    ollamaModel: z.string().default("gemma4:e4b"),
    description: z.string().optional(),
    isActive: z.boolean().default(true),
    sortOrder: z.number().default(100),
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db.insert(ollamaRegions).values({
      name: input.regionName,
      ollamaEndpoint: input.ollamaEndpoint,
      ollamaModel: input.ollamaModel,
      description: input.description ?? null,
      isEnabled: input.isActive ? 1 : 0,
      priority: input.sortOrder,
    });
    return { success: true };
  }),

  // 更新區域
  updateRegion: adminProcedure.input(z.object({
    id: z.number(),
    regionName: z.string().min(1).optional(),
    ollamaEndpoint: z.string().url().optional(),
    ollamaModel: z.string().optional(),
    description: z.string().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().optional(),
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const updateData: any = {};
    if (input.regionName !== undefined) updateData.name = input.regionName;
    if (input.ollamaEndpoint !== undefined) updateData.ollamaEndpoint = input.ollamaEndpoint;
    if (input.ollamaModel !== undefined) updateData.ollamaModel = input.ollamaModel;
    if (input.description !== undefined) updateData.description = input.description;
    if (input.isActive !== undefined) updateData.isEnabled = input.isActive ? 1 : 0;
    if (input.sortOrder !== undefined) updateData.priority = input.sortOrder;
    await db.update(ollamaRegions).set(updateData).where(eq(ollamaRegions.id, input.id));
    return { success: true };
  }),

  // 刪除區域（含所有 IP 規則）
  deleteRegion: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db.delete(ollamaRegionIpRules).where(eq(ollamaRegionIpRules.regionId, input.id));
    await db.delete(ollamaRegions).where(eq(ollamaRegions.id, input.id));
    return { success: true };
  }),

  // 新增 IP 規則
  createIpRule: adminProcedure.input(z.object({
    regionId: z.number(),
    cidr: z.string().min(1),
    description: z.string().optional(),
    isActive: z.boolean().default(true),
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db.insert(ollamaRegionIpRules).values({
      regionId: input.regionId,
      ipCidr: input.cidr,
      description: input.description ?? null,
      isEnabled: input.isActive ? 1 : 0,
    });
    return { success: true };
  }),

  // 刪除 IP 規則
  deleteIpRule: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db.delete(ollamaRegionIpRules).where(eq(ollamaRegionIpRules.id, input.id));
    return { success: true };
  }),

  // 更新 IP 規則
  updateIpRule: adminProcedure.input(z.object({
    id: z.number(),
    cidr: z.string().min(1).optional(),
    description: z.string().optional(),
    isActive: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const updateData: any = {};
    if (input.cidr !== undefined) updateData.ipCidr = input.cidr;
    if (input.description !== undefined) updateData.description = input.description;
    if (input.isActive !== undefined) updateData.isEnabled = input.isActive ? 1 : 0;
    await db.update(ollamaRegionIpRules).set(updateData).where(eq(ollamaRegionIpRules.id, input.id));
    return { success: true };
  }),

  // 偵測指定 Ollama 端點的可用模型清單
  detectModels: adminProcedure.input(z.object({
    ollamaEndpoint: z.string().url(),
  })).mutation(async ({ input }) => {
    try {
      const tagsUrl = input.ollamaEndpoint.replace(/\/$/, "") + "/api/tags";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000); // 8 秒 timeout
      const response = await fetch(tagsUrl, {
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
      }).finally(() => clearTimeout(timeout));
      if (!response.ok) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Ollama 端點回應錯誤: ${response.status} ${response.statusText}` });
      }
      const data = await response.json() as { models?: Array<{ name: string; size?: number; modified_at?: string }> };
      const models = (data.models || []).map(m => ({
        name: m.name,
        size: m.size,
        modifiedAt: m.modified_at,
      }));
      return { success: true, models, endpoint: input.ollamaEndpoint };
    } catch (error: any) {
      if (error?.name === "AbortError" || error?.code === "ABORT_ERR") {
        throw new TRPCError({ code: "TIMEOUT", message: "連線逾時，請確認 Ollama 端點是否可存取" });
      }
      if (error instanceof TRPCError) throw error;
      throw new TRPCError({ code: "BAD_REQUEST", message: `無法連線到 Ollama 端點: ${error?.message || "未知錯誤"}` });
    }
  }),

  // 測試目前連線 IP 對應哪個區域（管理者用）
  testMyIp: adminProcedure.query(async ({ ctx }) => {
    const clientIp = getClientIp(ctx.req as any);
    const region = await resolveOllamaRegionByIp(clientIp);
    return {
      clientIp,
      matchedRegion: region ? {
        regionName: region.regionName,
        ollamaEndpoint: region.ollamaEndpoint,
        ollamaModel: region.ollamaModel,
      } : null,
      isFree: !!region,
    };
  }),
});
