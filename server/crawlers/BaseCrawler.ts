import axios, { AxiosInstance } from "axios";
import * as cheerio from "cheerio";

/**
 * 爬蟲基礎類別
 * 提供通用的爬蟲功能和錯誤處理
 */
export abstract class BaseCrawler {
  protected axiosInstance: AxiosInstance;
  protected source: "ibrain" | "gaodian" | "yuanzhao" | "betamedia";

  constructor(source: "ibrain" | "gaodian" | "yuanzhao" | "betamedia") {
    this.source = source;
    this.axiosInstance = axios.create({
      timeout: 30000,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
      },
    });
  }

  /**
   * 獲取網頁 HTML
   */
  protected async fetchHTML(url: string): Promise<string> {
    try {
      const response = await this.axiosInstance.get(url);
      return response.data;
    } catch (error: any) {
      console.error(`[${this.source}] Failed to fetch ${url}:`, error.message);
      throw new Error(`Failed to fetch ${url}: ${error.message}`);
    }
  }

  /**
   * 解析 HTML
   */
  protected parseHTML(html: string): cheerio.CheerioAPI {
    return cheerio.load(html);
  }

  /**
   * 清理文字（移除多餘空白）
   */
  protected cleanText(text: string): string {
    return text.replace(/\s+/g, " ").trim();
  }

  /**
   * 重試機制
   */
  protected async retry<T>(
    fn: () => Promise<T>,
    maxRetries: number = 3,
    delay: number = 1000
  ): Promise<T> {
    let lastError: Error | null = null;

    for (let i = 0; i < maxRetries; i++) {
      try {
        return await fn();
      } catch (error: any) {
        lastError = error;
        console.warn(`[${this.source}] Retry ${i + 1}/${maxRetries} failed:`, error.message);

        if (i < maxRetries - 1) {
          await this.sleep(delay * (i + 1)); // 指數退避
        }
      }
    }

    throw lastError || new Error("Retry failed");
  }

  /**
   * 延遲執行
   */
  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 抽象方法：爬取資源
   * 子類別必須實現此方法
   */
  abstract crawl(): Promise<Array<{
    type: "course" | "book" | "article" | "event";
    title: string;
    description: string | null;
    link: string;
    imageUrl: string | null;
    category: string | null;
    tags: string[] | null;
    targetExamTypes: string[] | null;
    targetExamTargets: string[] | null;
  }>>;

  /**
   * 驗證資源數據
   */
  protected validateResource(resource: any): boolean {
    if (!resource.title || !resource.link) {
      console.warn(`[${this.source}] Invalid resource:`, resource);
      return false;
    }
    return true;
  }
}
