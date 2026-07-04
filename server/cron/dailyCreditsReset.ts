import cron from 'node-cron';
import * as db from '../db';

/**
 * 每日點數重置定時任務
 * 每天凌晨 12:00 (00:00) 執行
 */
export function startDailyCreditsResetCron() {
  // Cron 表達式：秒 分 時 日 月 週
  // '0 0 0 * * *' = 每天凌晨 12:00
  cron.schedule('0 0 0 * * *', async () => {
    try {
      console.log('[Cron] 開始執行每日點數重置...');
      const affectedRows = await db.resetDailyCreditsForAllUsers();
      console.log(`[Cron] 成功重置 ${affectedRows} 個用戶的每日點數`);
    } catch (error) {
      console.error('[Cron] 每日點數重置失敗:', error);
    }
  }, {
    timezone: 'Asia/Taipei' // 使用台北時區
  });
  
  console.log('[Cron] 每日點數重置定時任務已啟動（每天凌晨 12:00）');
}
