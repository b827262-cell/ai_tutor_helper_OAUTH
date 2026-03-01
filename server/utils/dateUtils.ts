/**
 * 日期工具函數
 * 
 * 重要說明：資料庫（TiDB）存儲的 timestamp 為台灣時間（UTC+8），
 * 但 Drizzle 以 mode:'string' 讀取時，返回的字串格式為 "YYYY-MM-DD HH:mm:ss"（無時區標記）。
 * 若直接用 new Date() 解析，Node.js 會視為 UTC，導致時間偏差 8 小時，
 * 進而造成「天數差」計算錯誤（例如顯示 -1 天）。
 * 
 * 解決方案：比較日期時，以台灣時間（UTC+8）的「日期」為基準，
 * 而非直接比較毫秒數。
 */

/**
 * 將資料庫時間字串（台灣時間，無時區標記）轉換為台灣時間的日期物件
 * 例如："2026-03-01 23:21:35" → 台灣時間 2026-03-01
 */
function parseDbTimestampAsTaiwanDate(dbTimestamp: string | Date): Date {
  if (dbTimestamp instanceof Date) {
    // 如果已是 Date 物件，加上 8 小時偏移以轉為台灣時間
    return new Date(dbTimestamp.getTime() + 8 * 60 * 60 * 1000);
  }
  // 字串格式：可能是 "2026-03-01 23:21:35" 或 "2026-03-01T23:21:35.000Z"
  const str = dbTimestamp.toString();
  if (str.endsWith('Z') || str.includes('+')) {
    // 已有時區標記（UTC），加上 8 小時轉為台灣時間
    return new Date(new Date(str).getTime() + 8 * 60 * 60 * 1000);
  }
  // 無時區標記，視為台灣時間（UTC+8），直接解析即可
  return new Date(str.replace(' ', 'T'));
}

/**
 * 計算從資料庫時間到現在的天數差（以台灣時間日期為基準）
 * 
 * @param dbTimestamp 資料庫中的時間字串或 Date 物件
 * @returns 天數差（0=今天, 1=昨天, 2=前天, ...）
 */
export function calcDaysSince(dbTimestamp: string | Date): number {
  // 取得台灣時間的「今天日期」
  const nowTaiwan = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const todayTaiwan = new Date(nowTaiwan.getUTCFullYear(), nowTaiwan.getUTCMonth(), nowTaiwan.getUTCDate());

  // 取得資料庫時間的「台灣日期」
  const createdTaiwan = parseDbTimestampAsTaiwanDate(dbTimestamp);
  const createdDate = new Date(createdTaiwan.getUTCFullYear(), createdTaiwan.getUTCMonth(), createdTaiwan.getUTCDate());

  // 計算天數差
  const diffMs = todayTaiwan.getTime() - createdDate.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * 將天數差轉換為中文時間描述
 * 
 * @param daysSince 天數差
 * @returns 中文時間描述（今天/昨天/N天前）
 */
export function formatDaysSince(daysSince: number): string {
  if (daysSince <= 0) return '今天';
  if (daysSince === 1) return '昨天';
  return `${daysSince} 天前`;
}
