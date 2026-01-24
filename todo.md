# AI 課輔助教系統 - 待辦事項

## 語音對話功能開發（v3.6）

### Phase 1: 實現語音識別功能（Whisper API）
- [x] 檢查 OpenAI API Key 是否已配置
- [x] 創建 voice.ts 模組（transcribeAudio 函數）
- [x] 創建後端 API：voice.transcribe（語音轉文字）
  - 接收 Base64 編碼的音頻檔案
  - 調用 OpenAI Whisper API
  - 返回識別結果
- [ ] 測試語音識別 API

### Phase 2: 實現語音合成功能（OpenAI TTS API）
- [x] 創建 voice.ts 模組（synthesizeSpeech 函數）
- [x] 創建後端 API：voice.synthesize（文字轉語音）
  - 接收文字內容和音色選擇
  - 調用 OpenAI TTS API
  - 返回 Base64 編碼的音頻檔案
- [ ] 測試語音合成 API

### Phase 3: 創建語音對話 UI 組件
- [x] 創建 VoiceRecorder 組件
  - 錄音按鈕（按住說話）
  - 錄音狀態顯示
  - 音頻波形動畫
- [x] 創建 AudioPlayer 組件（已整合在 VoiceRecorder 中）
  - 播放 AI 語音回答
  - 播放進度條
  - 播放/暫停按鈕
- [x] 創建 VoiceChat 組件（已整合在 VoiceRecorder 中）
  - 整合 VoiceRecorder 和 AudioPlayer
  - 顯示對話記錄（語音轉文字）
  - 顯示 AI 回答

### Phase 4: 集成到對話頁面並測試
- [x] 在對話頁面添加「語音對話」按鈕
- [x] 點擊按鈕切換到語音對話模式
- [ ] 測試完整的語音對話流程
  - 錄音 → 語音識別 → AI 回答 → 語音合成 → 播放
- [ ] 優化用戶體驗（載入狀態、錯誤提示）

### Phase 5: 實現公告欄系統
- [ ] 創建管理員公告發送頁面
  - 公告類型選擇（EDM/考情/提醒/推薦）
  - 公告內容編輯器
  - 目標學員選擇（全部/特定考試類型）
  - 發送按鈕
- [ ] 創建學員端公告欄組件
  - 顯示公告列表
  - 未讀標記
  - 點擊查看公告詳情
- [ ] 集成到學員後台頁面

### Phase 6: 測試完整流程並創建 checkpoint
- [ ] 測試語音對話功能
- [ ] 測試公告欄系統
- [ ] 創建 checkpoint

---

## 已完成功能

### 題目編輯器（v3.3）
- [x] 創建全屏分欄題目編輯器頁面
- [x] 優化題目卡片 UI
- [x] 實現在線編輯和儲存功能
- [x] 測試完整流程

### 系統架構重新設計（v3.5）
- [x] 重新設計導覽列（學員端：首頁、對話、學員後台）
- [x] 創建學員後台入口頁面
- [x] 修復對話框輸入框被遮住的問題
- [x] 修復手機版導覽列無法辨識功能的問題

### 公告欄系統資料庫設計（v3.5.1）
- [x] 設計 announcements 表（公告表）
- [x] 設計 announcement_reads 表（公告已讀記錄表）
- [x] 設計 external_resources 表（外部資源表）
- [x] 設計 recommendation_logs 表（推薦記錄表）
- [x] 在 users 表中添加 examType, examTarget, studentStatus 欄位
- [x] 執行資料庫遷移（pnpm db:push）
- [x] 完成知識達網站結構分析
- [x] 調研阿里雲百煉語音對話功能

## 公告欄系統開發（v3.7）

### Phase 1: 創建後端 API 和資料庫操作
- [x] 創建 announcement.ts 路由模組
  - [x] createAnnouncement（創建公告）
  - [x] getAnnouncements（獲取公告列表）
  - [x] getAnnouncementById（獲取公告詳情）
  - [x] markAsRead（標記為已讀）
  - [x] getUnreadCount（獲取未讀數量）
  - [x] deleteAnnouncement（刪除公告）
- [x] 在 routers.ts 中註冊 announcement 路由

### Phase### Phase 2: 創建管理員公告發送頁面
- [x] 創建 AnnouncementManagement.tsx 頁面
  - [x] 公告類型選擇（EDM/考情/提醒/推薦）
  - [x] 公告標題和內容編輯器
  - [x] 目標受眾選擇（全部/特定學員）
  - [x] 發送按鈕和已發送公告列表
- [x] 在 App.tsx 中添加路由由

### Phase 3: 創建學員端公告欄組件
- [x] 創建 AnnouncementList.tsx 組件
  - [x] 顯示公告列表（按類型分類）
  - [x] 未讀標記（紅點或數字徽章）
  - [x] 點擊查看公告詳情
  - [x] 標記已讀功能
- [x] 創建 AnnouncementDetail.tsx 組件（已整合在 AnnouncementList 中）
  - [x] 顯示公告完整內容
  - [x] 顯示發送時間
  - [x] 自動標記為已讀

### Phase 4: 集成到學員後台並測試
- [x] 在 StudentPortal.tsx 中添加公告欄區域
- [x] 顯示未讀數量徽章
- [x] 測試完整流程
  - [x] 管理員創建公告
  - [x] 學員查看公告
  - [x] 標記已讀功能
  - [ ] 未讀數量更新
- [ ] 創建 checkpoint
