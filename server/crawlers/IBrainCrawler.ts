import { BaseCrawler } from "./BaseCrawler";

/**
 * 知識達爬蟲
 * 爬取知識達網站的課程和考試資訊
 */
export class IBrainCrawler extends BaseCrawler {
  private baseUrl = "https://www.ibrain.com.tw";

  constructor() {
    super("ibrain");
  }

  /**
   * 爬取資源
   */
  async crawl() {
    console.log(`[${this.source}] Starting crawl...`);

    const resources: Array<{
      type: "course" | "book" | "article" | "event";
      title: string;
      description: string | null;
      link: string;
      imageUrl: string | null;
      category: string | null;
      tags: string[] | null;
      targetExamTypes: string[] | null;
      targetExamTargets: string[] | null;
    }> = [];

    try {
      // 爬取課程列表
      const courses = await this.crawlCourses();
      resources.push(...courses);

      // 爬取考試資訊
      const exams = await this.crawlExams();
      resources.push(...exams);

      console.log(`[${this.source}] Crawled ${resources.length} resources`);
    } catch (error: any) {
      console.error(`[${this.source}] Crawl failed:`, error.message);
      throw error;
    }

    return resources.filter((r) => this.validateResource(r));
  }

  /**
   * 爬取課程列表
   */
  private async crawlCourses() {
    const resources: any[] = [];

    try {
      // 示例：爬取課程列表頁面
      // 實際 URL 需要根據網站結構調整
      const coursesUrl = `${this.baseUrl}/courses`;
      const html = await this.retry(() => this.fetchHTML(coursesUrl));
      const $ = this.parseHTML(html);

      // 示例選擇器，需要根據實際網站結構調整
      $(".course-item").each((_, element) => {
        const $el = $(element);

        const title = this.cleanText($el.find(".course-title").text());
        const description = this.cleanText($el.find(".course-description").text());
        const link = $el.find("a").attr("href") || "";
        const imageUrl = $el.find("img").attr("src") || null;
        const category = this.cleanText($el.find(".course-category").text()) || null;

        // 提取標籤
        const tags: string[] = [];
        $el.find(".course-tag").each((_, tagEl) => {
          tags.push(this.cleanText($(tagEl).text()));
        });

        // 提取考試類型（從標題或標籤中推斷）
        const targetExamTypes = this.extractExamTypes(title + " " + tags.join(" "));
        const targetExamTargets = this.extractExamTargets(title + " " + tags.join(" "));

        if (title && link) {
          resources.push({
            type: "course" as const,
            title,
            description: description || null,
            link: link.startsWith("http") ? link : `${this.baseUrl}${link}`,
            imageUrl: imageUrl ? (imageUrl.startsWith("http") ? imageUrl : `${this.baseUrl}${imageUrl}`) : null,
            category,
            tags: tags.length > 0 ? tags : null,
            targetExamTypes: targetExamTypes.length > 0 ? targetExamTypes : null,
            targetExamTargets: targetExamTargets.length > 0 ? targetExamTargets : null,
          });
        }
      });

      console.log(`[${this.source}] Crawled ${resources.length} courses`);
    } catch (error: any) {
      console.error(`[${this.source}] Failed to crawl courses:`, error.message);
    }

    return resources;
  }

  /**
   * 爬取考試資訊
   */
  private async crawlExams() {
    const resources: any[] = [];

    try {
      // 示例：爬取考試資訊頁面
      const examsUrl = `${this.baseUrl}/exams`;
      const html = await this.retry(() => this.fetchHTML(examsUrl));
      const $ = this.parseHTML(html);

      // 示例選擇器，需要根據實際網站結構調整
      $(".exam-item").each((_, element) => {
        const $el = $(element);

        const title = this.cleanText($el.find(".exam-title").text());
        const description = this.cleanText($el.find(".exam-description").text());
        const link = $el.find("a").attr("href") || "";
        const imageUrl = $el.find("img").attr("src") || null;

        const targetExamTypes = this.extractExamTypes(title);
        const targetExamTargets = this.extractExamTargets(title);

        if (title && link) {
          resources.push({
            type: "event" as const,
            title,
            description: description || null,
            link: link.startsWith("http") ? link : `${this.baseUrl}${link}`,
            imageUrl: imageUrl ? (imageUrl.startsWith("http") ? imageUrl : `${this.baseUrl}${imageUrl}`) : null,
            category: "考試資訊",
            tags: null,
            targetExamTypes: targetExamTypes.length > 0 ? targetExamTypes : null,
            targetExamTargets: targetExamTargets.length > 0 ? targetExamTargets : null,
          });
        }
      });

      console.log(`[${this.source}] Crawled ${resources.length} exams`);
    } catch (error: any) {
      console.error(`[${this.source}] Failed to crawl exams:`, error.message);
    }

    return resources;
  }

  /**
   * 從文字中提取考試類型
   */
  private extractExamTypes(text: string): string[] {
    const examTypes: string[] = [];
    const keywords = ["高考", "普考", "特考", "司法特考", "地方特考", "初等考試"];

    keywords.forEach((keyword) => {
      if (text.includes(keyword)) {
        examTypes.push(keyword);
      }
    });

    return Array.from(new Set(examTypes)); // 去重
  }

  /**
   * 從文字中提取考試目標
   */
  private extractExamTargets(text: string): string[] {
    const examTargets: string[] = [];
    const keywords = ["律師", "會計師", "司法官", "書記官", "法警", "執達員"];

    keywords.forEach((keyword) => {
      if (text.includes(keyword)) {
        examTargets.push(keyword);
      }
    });

    return Array.from(new Set(examTargets)); // 去重
  }
}
