# AI 課輔助教系統 - 待辦事項

## 公告欄系統和智能推薦系統（v4.0）

### Phase 1: 設計資料庫 schema
- [x] 設計 announcements 表（公告表）
  - id, type (edm/exam_info/reminder/recommendation), title, content, link, imageUrl, priority, targetAudience (all/specific), targetUserIds, source (manual/ai/crawler), publishedAt, expiresAt, createdBy, createdAt
- [x] 設計 announcement_reads 表（公告已讀記錄表）
  - id, announcementId, userId, readAt
- [x] 設計 external_resources 表（外部資源表）
  - id, source (ibrain/gaodian/yuanzhao/betamedia), type (course/book/article/event), title, description, link, imageUrl, category, tags, targetExamTypes, targetExamTargets, crawledAt, createdAt
- [x] 設計 recommendation_logs 表（推薦記錄表）
  - id, userId, resourceId, reason, score, status (pending/approved/rejected/sent), reviewedBy, reviewedAt, sentAt, createdAt
- [x] 在 users 表中添加 examType, examTarget, studentStatus 欄位
- [x] 執行資料庫遷移（pnpm db:push）

### Phase 2: 實現外部資源爬蟲系統
- [ ] 創建 crawler/ibrain.ts（知識達爬蟲）
  - 抓取新課試聽資訊
  - 抓取課程上架通知
  - 抓取優惠活動
- [ ] 創建 crawler/gaodian.ts（高點網路書店爬蟲）
  - 抓取新書上架資訊
  - 抓取好書推薦
  - 抓取折扣活動
- [ ] 創建 crawler/yuanzhao.ts（元照爬蟲）
  - 抓取法律學習資訊
  - 抓取考試用書推薦
  - 抓取學習資源
- [ ] 創建 crawler/betamedia.ts（Beta多媒體爬蟲）
  - 抓取英文學習資源
  - 抓取課程資訊
  - 抓取學習活動
- [ ] 創建後端 API：crawler.runAll（執行所有爬蟲）
- [ ] 創建後端 API：crawler.getResources（查詢外部資源）
- [ ] 創建定時任務：每天自動執行爬蟲
- [ ] 測試爬蟲功能

### Phase 3: 實現 AI 智能匹配系統
- [ ] 創建 AI 學員畫像分析邏輯：
  - 分析正在練習的科目
  - 分析錯題分布（薄弱環節）
  - 分析考試成績趨勢
  - 分析學習頻率
- [ ] 創建 AI 智能匹配邏輯：
  - 學員練習「法律」→ 推薦元照的法律學習資訊
  - 學員「英文」成績下降 → 推薦知識達的英文課程
  - 學員錯題本有「公民」錯題 → 推薦高點的公民參考書
- [ ] 創建後端 API：recommendation.generate（AI 生成推薦列表）
- [ ] 創建後端 API：recommendation.list（查詢推薦列表）
- [ ] 測試 AI 匹配邏輯

### Phase 4: 實現管理員審核和發送功能
- [ ] 創建 AdminRecommendations.tsx 組件（管理員推薦審核頁面）
  - 顯示 AI 生成的推薦列表
  - 顯示推薦理由和匹配分數
  - 支援批次審核（通過/拒絕）
  - 支援編輯推薦內容
  - 支援批次發送
- [ ] 創建後端 API：recommendation.approve（審核通過）
- [ ] 創建後端 API：recommendation.reject（審核拒絕）
- [ ] 創建後端 API：recommendation.send（發送推薦）
- [ ] 創建後端 API：announcements.create（創建公告）
- [ ] 創建後端 API：announcements.list（查詢公告列表）
- [ ] 創建後端 API：announcements.markAsRead（標記已讀）
- [ ] 測試管理員審核和發送功能

### Phase 5: 實現學員端公告欄顯示
- [ ] 在 StudentPortal 頁面添加公告欄區域
- [ ] 創建 AnnouncementList.tsx 組件（公告列表）
  - 顯示公告標題、內容、圖片
  - 顯示公告類型圖標（EDM/考情/提醒/推薦）
  - 支援點擊查看詳情
  - 支援標記已讀
  - 顯示未讀數量徽章
- [ ] 創建 AnnouncementDetail.tsx 組件（公告詳情）
  - 顯示完整內容
  - 支援點擊連結跳轉
  - 自動標記已讀
- [ ] 實現 AI 智能提醒邏輯：
  - 檢測學員 3 天未登入 → 發送學習提醒
  - 檢測錯題本有 10+ 題 → 發送複習提醒
  - 檢測考試成績下降 → 發送鼓勵訊息
- [ ] 測試學員端公告欄顯示

### Phase 6: 測試完整流程並創建 checkpoint
- [ ] 測試爬蟲抓取外部資源
- [ ] 測試 AI 生成推薦列表
- [ ] 測試管理員審核和發送
- [ ] 測試學員端公告欄顯示
- [ ] 測試 AI 智能提醒
- [ ] 創建 checkpoint（v4.0）

## 已完成功能（v3.5）
- [x] 重新設計導覽列（只保留首頁、對話、學員後台）
- [x] 創建學員後台入口頁面
- [x] 設計三大功能卡片（考試練題、學習統計、錯題本）
- [x] 顯示快速統計數據

### Phase 5: 集成阿里雲百煉語音對話功能
- [ ] 研究 RealTimeDialog API 文檔
- [ ] 創建後端 API：voice.startConversation（開始語音對話）
- [ ] 創建後端 API：voice.sendAudio（發送音頻）
- [ ] 創建後端 API：voice.receiveAudio（接收音頻）
- [ ] 創建前端語音對話組件
  - 錄音按鈕
  - 音頻播放器
  - 實時轉寫顯示
- [ ] 集成到對話頁面
- [ ] 測試語音對話功能
