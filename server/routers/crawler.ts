import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import * as db from "../db";
import { IBrainCrawler } from "../crawlers/IBrainCrawler";
import { GaodianCrawler } from "../crawlers/GaodianCrawler";
import { YuanzhaoCrawler } from "../crawlers/YuanzhaoCrawler";
import { BetamediaCrawler } from "../crawlers/BetamediaCrawler";

/**
 * 爬蟲管理路由
 * 提供爬蟲任務的啟動、查詢、統計等功能
 */
export const crawlerRouter = router({
  /**
   * 啟動爬蟲任務
   * 只有管理員可以執行
   */
  startCrawl: protectedProcedure
    .input(
      z.object({
        source: z.enum(["ibrain", "gaodian", "yuanzhao", "betamedia", "all"]),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new Error("Only admin can start crawl tasks");
      }

      const sources = input.source === "all" 
        ? ["ibrain", "gaodian", "yuanzhao", "betamedia"] as const
        : [input.source] as const;

      const results: any[] = [];

      for (const source of sources) {
        try {
          console.log(`Starting crawl for ${source}...`);

          let crawler;
          switch (source) {
            case "ibrain":
              crawler = new IBrainCrawler();
              break;
            case "gaodian":
              crawler = new GaodianCrawler();
              break;
            case "yuanzhao":
              crawler = new YuanzhaoCrawler();
              break;
            case "betamedia":
              crawler = new BetamediaCrawler();
              break;
          }

          const resources = await crawler.crawl();
          const saved = await db.saveExternalResources(resources);

          results.push({
            source,
            success: true,
            resourceCount: saved.length,
          });

          console.log(`Crawl completed for ${source}: ${saved.length} resources saved`);
        } catch (error: any) {
          console.error(`Crawl failed for ${source}:`, error.message);
          results.push({
            source,
            success: false,
            error: error.message,
          });
        }
      }

      return {
        success: true,
        results,
      };
    }),

  /**
   * 獲取外部資源列表
   */
  getResources: publicProcedure
    .input(
      z.object({
        source: z.enum(["ibrain", "gaodian", "yuanzhao", "betamedia"]).optional(),
        type: z.enum(["course", "book", "article", "event"]).optional(),
        category: z.string().optional(),
        limit: z.number().default(20),
        offset: z.number().default(0),
      })
    )
    .query(async ({ input }) => {
      const resources = await db.getExternalResources({
        source: input.source,
        type: input.type,
        category: input.category,
        limit: input.limit,
        offset: input.offset,
      });

      return resources;
    }),

  /**
   * 獲取外部資源詳情
   */
  getResourceById: publicProcedure
    .input(
      z.object({
        id: z.number(),
      })
    )
    .query(async ({ input }) => {
      const resource = await db.getExternalResourceById(input.id);

      if (!resource) {
        throw new Error("Resource not found");
      }

      return resource;
    }),

  /**
   * 刪除外部資源
   * 只有管理員可以執行
   */
  deleteResource: protectedProcedure
    .input(
      z.object({
        id: z.number(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new Error("Only admin can delete resources");
      }

      await db.deleteExternalResource(input.id);

      return {
        success: true,
      };
    }),

  /**
   * 獲取爬蟲統計
   */
  getStats: publicProcedure.query(async () => {
    const stats = await db.getExternalResourceStats();
    return stats;
  }),
});
