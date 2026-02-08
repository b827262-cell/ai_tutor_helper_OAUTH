/**
 * 添加預設的外部搜尋按鈕
 * 執行方式：node --loader tsx server/seed-external-search-buttons.ts
 */

import * as db from "./db";

const defaultButtons = [
  {
    name: "月旦知識庫",
    icon: "📚",
    urlTemplate: "https://publish.get.com.tw/search.asp?Col=3&keyword={query}",
    order: 1,
    isActive: "true" as const,
  },
  {
    name: "高點書店",
    icon: "📖",
    urlTemplate: "https://www.get.com.tw/search/default.aspx?Search={query}",
    order: 2,
    isActive: "true" as const,
  },
  {
    name: "知識達課程",
    icon: "🎥",
    urlTemplate: "https://www.ibrain.com.tw/search?keyword={query}",
    order: 3,
    isActive: "true" as const,
  },
  {
    name: "研究所考古題",
    icon: "📝",
    urlTemplate: "https://exams.tw/search?q={query}",
    order: 4,
    isActive: "true" as const,
  },
];

async function seed() {
  console.log("開始添加預設搜尋按鈕...");

  for (const button of defaultButtons) {
    try {
      await db.createExternalSearchButton(button);
      console.log(`✓ 已添加：${button.name}`);
    } catch (error) {
      console.error(`✗ 添加失敗：${button.name}`, error);
    }
  }

  console.log("完成！");
  process.exit(0);
}

seed();
