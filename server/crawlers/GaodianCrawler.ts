import { BaseCrawler } from "./BaseCrawler";

/**
 * 高點爬蟲
 * 爬取高點網站的課程和教材資訊
 */
export class GaodianCrawler extends BaseCrawler {
  private baseUrl = "https://www.get.com.tw";

  constructor() {
    super("gaodian");
  }

  async crawl() {
    console.log(`[${this.source}] Starting crawl...`);
    const resources: any[] = [];

    try {
      const courses = await this.crawlCourses();
      resources.push(...courses);

      const books = await this.crawlBooks();
      resources.push(...books);

      console.log(`[${this.source}] Crawled ${resources.length} resources`);
    } catch (error: any) {
      console.error(`[${this.source}] Crawl failed:`, error.message);
    }

    return resources.filter((r) => this.validateResource(r));
  }

  private async crawlCourses() {
    // 實現邏輯與 IBrainCrawler 類似
    // 根據高點網站的實際結構調整選擇器
    return [];
  }

  private async crawlBooks() {
    // 爬取教材資訊
    return [];
  }
}
