import { BaseCrawler } from "./BaseCrawler";

/**
 * 元照爬蟲
 * 爬取元照網站的法律教材和考試資訊
 */
export class YuanzhaoCrawler extends BaseCrawler {
  private baseUrl = "https://www.angle.com.tw";

  constructor() {
    super("yuanzhao");
  }

  async crawl() {
    console.log(`[${this.source}] Starting crawl...`);
    const resources: any[] = [];

    try {
      const books = await this.crawlBooks();
      resources.push(...books);

      const exams = await this.crawlExams();
      resources.push(...exams);

      console.log(`[${this.source}] Crawled ${resources.length} resources`);
    } catch (error: any) {
      console.error(`[${this.source}] Crawl failed:`, error.message);
    }

    return resources.filter((r) => this.validateResource(r));
  }

  private async crawlBooks() {
    // 爬取法律教材
    return [];
  }

  private async crawlExams() {
    // 爬取考試資訊
    return [];
  }
}
