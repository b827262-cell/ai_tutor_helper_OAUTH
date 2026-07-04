import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { apiKeys, apiKeyUsageLogs } from "../../drizzle/schema";
import { eq, desc } from "drizzle-orm";
import crypto from "crypto";

// ─── helpers ────────────────────────────────────────────────────────────────

function generateApiKey(): string {
  return "ibrain_" + crypto.randomBytes(24).toString("hex");
}

function hashKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

function getKeyPrefix(key: string): string {
  return key.slice(0, 12);
}

function nowStr(): string {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

/** 重置今日計數（若 lastResetAt 不是今天） */
async function maybeResetDailyCount(keyId: number, lastResetAt: string | null) {
  const today = new Date().toISOString().slice(0, 10);
  const lastReset = lastResetAt ? lastResetAt.slice(0, 10) : null;
  if (lastReset !== today) {
    const database = await getDb();
    if (!database) return;
    await database
      .update(apiKeys)
      .set({ todayCallCount: 0, todayTokenCount: 0, lastResetAt: nowStr() })
      .where(eq(apiKeys.id, keyId));
  }
}

// ─── tRPC router ────────────────────────────────────────────────────────────

export const apiKeyRouter = router({
  /** 列出所有 API Key（管理員） */
  list: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    const database = await getDb();
    if (!database) return [];
    const rows = await database
      .select()
      .from(apiKeys)
      .orderBy(desc(apiKeys.createdAt));
    return rows;
  }),

  /** 建立新 API Key */
  create: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(100),
        expiresAt: z.string().nullable().optional(),
        dailyCallLimit: z.number().int().min(1).default(100),
        dailyTokenLimit: z.number().int().min(1000).default(100000),
        singleCallTokenLimit: z.number().int().min(100).default(5000),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

      const rawKey = generateApiKey();
      const keyHash = hashKey(rawKey);
      const keyPrefix = getKeyPrefix(rawKey);

      await database.insert(apiKeys).values({
        name: input.name,
        keyHash,
        keyPrefix,
        createdBy: ctx.user.id,
        expiresAt: input.expiresAt ?? null,
        dailyCallLimit: input.dailyCallLimit,
        dailyTokenLimit: input.dailyTokenLimit,
        singleCallTokenLimit: input.singleCallTokenLimit,
        notes: input.notes ?? null,
        isActive: 1,
        isAnomalyLocked: 0,
        todayCallCount: 0,
        todayTokenCount: 0,
        totalCallCount: 0,
        totalTokenCount: 0,
      });

      return { rawKey, keyPrefix };
    }),

  /** 撤銷 / 停用 API Key */
  revoke: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await database
        .update(apiKeys)
        .set({ isActive: 0, lockReason: "管理員手動撤銷" })
        .where(eq(apiKeys.id, input.id));
      return { success: true };
    }),

  /** 解鎖（恢復啟用） */
  unlock: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await database
        .update(apiKeys)
        .set({ isActive: 1, isAnomalyLocked: 0, lockReason: null })
        .where(eq(apiKeys.id, input.id));
      return { success: true };
    }),

  /** 刪除 API Key */
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const database = await getDb();
      if (!database) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await database.delete(apiKeyUsageLogs).where(eq(apiKeyUsageLogs.apiKeyId, input.id));
      await database.delete(apiKeys).where(eq(apiKeys.id, input.id));
      return { success: true };
    }),

  /** 取得某 Key 的使用紀錄（最近 100 筆） */
  getLogs: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const database = await getDb();
      if (!database) return [];
      const logs = await database
        .select()
        .from(apiKeyUsageLogs)
        .where(eq(apiKeyUsageLogs.apiKeyId, input.id))
        .orderBy(desc(apiKeyUsageLogs.createdAt))
        .limit(100);
      return logs;
    }),

  /** 取得統計摘要 */
  getStats: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    const database = await getDb();
    if (!database) return { totalKeys: 0, activeKeys: 0, anomalyKeys: 0, todayCalls: 0, todayTokens: 0, totalCalls: 0, totalTokens: 0 };
    const rows = await database.select().from(apiKeys);
    const totalKeys = rows.length;
    const activeKeys = rows.filter((r) => r.isActive === 1).length;
    const anomalyKeys = rows.filter((r) => r.isAnomalyLocked === 1).length;
    const todayCalls = rows.reduce((s, r) => s + (r.todayCallCount ?? 0), 0);
    const todayTokens = rows.reduce((s, r) => s + (r.todayTokenCount ?? 0), 0);
    const totalCalls = rows.reduce((s, r) => s + (r.totalCallCount ?? 0), 0);
    const totalTokens = rows.reduce((s, r) => s + Number(r.totalTokenCount ?? 0), 0);
    return { totalKeys, activeKeys, anomalyKeys, todayCalls, todayTokens, totalCalls, totalTokens };
  }),
});

// ─── Public REST handler ─────────────────────────────────────────────────────

export async function handleExternalChat(req: any, res: any) {
  const startTime = Date.now();
  let apiKeyRow: any = null;
  const callerIp = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown");

  try {
    // 1. 取出 Bearer token
    const authHeader = req.headers["authorization"] || "";
    const rawKey = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    if (!rawKey) {
      return res.status(401).json({ error: "Missing Authorization header (Bearer <api_key>)" });
    }

    const database = await getDb();
    if (!database) return res.status(503).json({ error: "Database unavailable" });

    // 2. 查詢 Key
    const keyHash = hashKey(rawKey);
    const [row] = await database.select().from(apiKeys).where(eq(apiKeys.keyHash, keyHash)).limit(1);
    if (!row) return res.status(401).json({ error: "Invalid API key" });
    apiKeyRow = row;

    // 3. 重置今日計數（如有需要）
    await maybeResetDailyCount(row.id, row.lastResetAt);
    const [freshRow] = await database.select().from(apiKeys).where(eq(apiKeys.id, row.id)).limit(1);
    apiKeyRow = freshRow;

    // 4. 驗證 Key 狀態
    if (!freshRow.isActive) {
      return res.status(403).json({ error: "API key is disabled", reason: freshRow.lockReason });
    }
    if (freshRow.expiresAt && new Date(freshRow.expiresAt) < new Date()) {
      await database.update(apiKeys).set({ isActive: 0, lockReason: "已到期自動停用" }).where(eq(apiKeys.id, freshRow.id));
      return res.status(403).json({ error: "API key has expired" });
    }

    // 5. 每日呼叫次數限制
    if ((freshRow.todayCallCount ?? 0) >= (freshRow.dailyCallLimit ?? 100)) {
      return res.status(429).json({ error: "Daily call limit exceeded", limit: freshRow.dailyCallLimit });
    }

    // 6. 每日 token 限制預檢
    if ((freshRow.todayTokenCount ?? 0) >= (freshRow.dailyTokenLimit ?? 100000)) {
      return res.status(429).json({ error: "Daily token limit exceeded", limit: freshRow.dailyTokenLimit });
    }

    // 7. 解析請求
    const { message, system } = req.body || {};
    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "Request body must include 'message' (string)" });
    }

    // 8. 呼叫 LLM
    const { invokeLLM } = await import("../_core/llm-providers");
    const messages: any[] = [];
    if (system) messages.push({ role: "system", content: system });
    else messages.push({ role: "system", content: "你是 iBrain 智匯 AI 助教，請用繁體中文回答學生的問題。" });
    messages.push({ role: "user", content: message });

    const llmResponse = await invokeLLM({ messages });
    const answer = llmResponse?.choices?.[0]?.message?.content ?? "";
    const usage = llmResponse?.usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
    const totalTokens = usage.total_tokens ?? 0;
    const responseTimeMs = Date.now() - startTime;

    // 9. 異常偵測：單次 token 超過閾值
    const singleLimit = freshRow.singleCallTokenLimit ?? 5000;
    const isAnomaly = totalTokens > singleLimit;
    const anomalyReason = isAnomaly ? `單次 token(${totalTokens}) 超過閾值(${singleLimit})` : null;

    // 10. 更新計數
    const updateData: any = {
      todayCallCount: (freshRow.todayCallCount ?? 0) + 1,
      todayTokenCount: (freshRow.todayTokenCount ?? 0) + totalTokens,
      totalCallCount: (freshRow.totalCallCount ?? 0) + 1,
      totalTokenCount: Number(freshRow.totalTokenCount ?? 0) + totalTokens,
      lastUsedAt: nowStr(),
    };
    if (isAnomaly) {
      updateData.isActive = 0;
      updateData.isAnomalyLocked = 1;
      updateData.lockReason = anomalyReason;
    }
    await database.update(apiKeys).set(updateData).where(eq(apiKeys.id, freshRow.id));

    // 11. 記錄 log
    await database.insert(apiKeyUsageLogs).values({
      apiKeyId: freshRow.id,
      callerIp,
      requestBody: message.slice(0, 500),
      responseStatus: 200,
      promptTokens: usage.prompt_tokens ?? 0,
      completionTokens: usage.completion_tokens ?? 0,
      totalTokens,
      responseTimeMs,
      isAnomaly: isAnomaly ? 1 : 0,
      anomalyReason,
    });

    // 12. 回傳
    return res.status(200).json({
      answer,
      usage: { prompt_tokens: usage.prompt_tokens, completion_tokens: usage.completion_tokens, total_tokens: totalTokens },
      anomaly_locked: isAnomaly,
      warning: isAnomaly
        ? `此次呼叫 token 數(${totalTokens}) 超過單次上限(${singleLimit})，API Key 已被自動暫停，請聯繫管理員解鎖。`
        : undefined,
    });
  } catch (err: any) {
    const responseTimeMs = Date.now() - startTime;
    if (apiKeyRow) {
      const database = await getDb();
      if (database) {
        await database.insert(apiKeyUsageLogs).values({
          apiKeyId: apiKeyRow.id,
          callerIp,
          requestBody: (req.body?.message ?? "").slice(0, 500),
          responseStatus: 500,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          responseTimeMs,
          isAnomaly: 0,
          anomalyReason: null,
        }).catch(() => {});
      }
    }
    console.error("[ExternalChat] Error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err?.message });
  }
}
