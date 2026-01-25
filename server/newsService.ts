/**
 * 新聞抓取服務
 * 用於抓取考試相關新聞並儲存到公告表
 */

import * as db from "./db";

interface NewsItem {
  title: string;
  content: string;
  link: string;
  imageUrl?: string;
  publishedAt?: Date;
}

/**
 * 抓取考試相關新聞
 * @param examType 考試類型（如：律師、會計師、公務員等）
 * @param limit 抓取數量限制
 * @returns 新聞列表
 */
export async function fetchExamNews(examType: string = "考試", limit: number = 5): Promise<NewsItem[]> {
  try {
    // 使用 Manus 的 search API 抓取新聞
    // 注意：這裡需要使用實際的搜尋 API，目前先返回模擬數據
    
    // TODO: 實現實際的新聞抓取邏輯
    // 可以使用 Manus 的 search API 或者直接爬取奇摩新聞
    
    const mockNews: NewsItem[] = [
      {
        title: `${examType}考試最新資訊`,
        content: `最新${examType}考試相關資訊，請密切關注考試動態。`,
        link: "https://tw.news.yahoo.com/",
        publishedAt: new Date(),
      },
    ];
    
    return mockNews.slice(0, limit);
  } catch (error) {
    console.error("抓取新聞失敗：", error);
    return [];
  }
}

/**
 * 將新聞儲存為公告
 * @param news 新聞項目
 * @param createdBy 創建者 ID
 * @returns 公告 ID
 */
export async function saveNewsAsAnnouncement(news: NewsItem, createdBy: number): Promise<number> {
  // 將新聞內容和連結合併到 content 欄位
  const content = `${news.content}\n\n閱讀更多：${news.link}`;
  
  const result = await db.createAnnouncement({
    type: "exam_info",
    title: news.title,
    content: content,
    targetAudience: "all",
    targetUserIds: null,
    source: "crawler",
    expiresAt: null, // 無過期時間
    createdBy,
  });
  
  return result.id;
}

/**
 * 批次抓取並儲存考試新聞
 * @param examType 考試類型
 * @param createdBy 創建者 ID
 * @param limit 抓取數量限制
 * @returns 儲存的公告 ID 列表
 */
export async function fetchAndSaveExamNews(
  examType: string,
  createdBy: number,
  limit: number = 5
): Promise<number[]> {
  const news = await fetchExamNews(examType, limit);
  const announcementIds: number[] = [];
  
  for (const item of news) {
    try {
      const id = await saveNewsAsAnnouncement(item, createdBy);
      announcementIds.push(id);
    } catch (error) {
      console.error("儲存新聞失敗：", error);
    }
  }
  
  return announcementIds;
}
