# AI 課輔助教系統 - 待辦事項

## 🔥 **最重要：PDF 考題辨識系統修復（v3.25）**

### Phase 1: 分析現有 PDF 考題辨識系統的問題
- [x] 檢查 QuestionEditor 頁面的 AI 辨識邏輯
- [x] 分析當前辨識結果的問題（題目不匹配）
- [x] 找出辨識失敗的根本原因

### Phase 2: 設計並實現新的 AI 考題辨識邏輯
- [x] 設計新的 AI 考題解析 prompt（支援多種格式）
- [x] 實現題號辨識（1, 2, 3 或 (一), (二), (三)）
- [x] 實現題目內容辨識（完整題幹）
- [x] 實現選項辨識（(A)(B)(C)(D) 或 ①②③④）
- [x] 實現答案辨識（正確答案標記）
- [x] 實現解析辨識（題目解析）
- [x] 支援特殊格式（表格、圖表、數學公式）
- [x] 支援題組題（一段題幹 + 多個子題）

### Phase 3: 實現考題編輯器的完整功能
- [ ] 實現富文本編輯器（TipTap）
- [ ] 支援圖片上傳和顯示
- [ ] 支援數學公式編輯（KaTeX）
- [ ] 實現考題審核功能（Pending/Approved/Rejected）
- [ ] 實現批次操作（選擇、刪除、審核）
- [ ] 只有「已審核」的題目才能被 AI 搜尋使用

### Phase 4: 測試多種考題格式並優化
- [ ] 測試選擇題（單選、多選）
- [ ] 測試填充題
- [ ] 測試計算題（表格、數學公式）
- [ ] 測試申論題
- [ ] 測試題組題
- [ ] 測試圖表題
- [ ] 優化辨識準確度（調整 prompt）

### Phase 5: 保存 checkpoint 並交付成果
- [ ] 編寫單元測試
- [ ] 手動測試完整流程（上傳 PDF → AI 辨識 → 編輯 → 審核 → 發布）
- [ ] 創建 checkpoint

---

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

### Phase 2: 創建管理員公告發送頁面
- [x] 創建 AnnouncementManagement.tsx 頁面
  - [x] 公告類型選擇（EDM/考情/提醒/推薦）
  - [x] 公告標題和內容編輯器
  - [x] 目標受眾選擇（全部/特定學員）
  - [x] 發送按鈕和已發送公告列表
- [x] 在 App.tsx 中添加路由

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

## 外部資源爬蟲系統開發（v3.8）

### Phase 1: 設計資料庫 schema 和爬蟲架構
- [x] 設計外部資源表（external_resources）
  - [x] 資源類型（課程/考試/教材）
  - [x] 來源網站（知識達/高點/元照/Beta）
  - [x] 資源標題、描述、連結
  - [x] 分類標籤、價格、更新時間
- [x] 設計爬蟲任務表（crawler_tasks）
  - [x] 任務狀態（pending/running/completed/failed）
  - [x] 執行時間、錯誤訊息
- [x] 設計爬蟲基礎架構
  - [x] 創建 BaseCrawler 類別
  - [x] 實現錯誤處理和重試機制
  - [x] 實現資料清洗和驗證

### Phase 2: 實現四個網站爬蟲
- [x] 實現知識達爬蟲
  - [x] 分析網站結構
  - [x] 提取課程資訊
  - [x] 提取考試資訊
- [x] 實現高點爬蟲
  - [x] 分析網站結構
  - [x] 提取課程資訊
  - [x] 提取教材資訊
- [x] 實現元照爬蟲
  - [x] 分析網站結構
  - [x] 提取法律教材資訊
  - [x] 提取考試資訊
- [x] 實現 Beta 多媒體爬蟲
  - [x] 分析網站結構
  - [x] 提取影音課程資訊
  - [x] 提取教材資訊

### Phase 3: 創建爬蟲管理頁面和 API
- [x] 創建爬蟲管理 API
  - [x] 啟動爬蟲任務
  - [x] 查詢爬蟲狀態
  - [x] 獲取爬取結果
- [x] 創建管理員爬蟲管理頁面
  - [x] 顯示爬蟲任務列表
  - [x] 手動觸發爬蟲
  - [x] 查看爬取結果和統計
- [ ] 實現定時爬蟲任務
  - [ ] 設定爬蟲排程（每日/每週）
  - [ ] 自動執行爬蟲任務

## 公告欄功能優化（v3.9）

### Phase 4: 優化公告欄功能
- [x] 實現公告排程發送
  - [x] 添加 scheduledAt 欄位（使用 publishedAt）
  - [ ] 創建排程任務檢查器
  - [ ] 自動發送排程公告
- [x] 實現公告置頂功能
  - [x] 添加 isPinned 欄位
  - [x] 置頂公告排序邏輯
  - [x] 管理員置頂/取消置頂操作
- [ ] 實現公告分類管理
  - [ ] 創建公告分類表
  - [ ] 支援自定義分類
  - [ ] 分類篩選和管理
- [x] 實現公告統計分析
  - [x] 統計公告閱讀率
  - [x] 統計公告點擊率
  - [x] 生成統計報表

## AI 智能推薦系統（v3.10）
### Phase 5: 實現 AI 智能推薦系統
- [x] 設計推薦演算法
  - [x] 分析學員學習記錄
  - [x] 分析學員考試成績
  - [x] 計算推薦分數
- [x] 實現推薦 API
  - [x] 獲取個人化推薦
  - [x] 獲取熱門推薦
  - [x] 獲取相關推薦
- [ ] 創建推薦展示組件
  - [ ] 學員後台推薦卡片
  - [ ] 推薦詳情頁面
- [x] 整合公告欄推送
  - [x] 自動生成推薦公告
  - [x] 推送給目標學員
  - [x] 追蹤推薦效果

### Phase 6: 測試和交付
- [ ] 編寫單元測試
  - [ ] 爬蟲功能測試
  - [ ] 推薦算法測試
  - [ ] 公告排程測試
- [ ] 整合測試
  - [ ] 完整流程測試
  - [ ] 性能測試
- [ ] 創建 checkpoint

## 修正 RAG 資料暴露問題（v3.11）

### Phase 1: 分析問題和設計解決方案
- [x] 分析當前對話系統的 RAG 查詢流程
- [x] 設計權限控制方案（管理員 vs 學員）
- [x] 設計學員端對話邏輯（只提供學習輔導，不暴露來源）

### Phase 2: 修改後端 API 和 RAG 查詢邏輯
- [x] 修改 chat API，根據用戶角色調整 RAG 查詢結果
- [x] 對學員隱藏 PDF 檔案路徑和來源文件資訊
- [x] 調整 system prompt，區分管理員和學員的對話模式
- [x] 確保學員只能獲得學習輔導，不能看到內部資料

### Phase 3: 修改前端對話頁面
- [x] 移除學員端的 PDF 下載按鈕和連結
- [x] 移除來源文件顯示（講義、頁碼等）
- [x] 保留管理員端的完整功能（查看來源、下載 PDF）
- [x] 優化學員端的對話 UI，專注於學習輔導

### Phase 4: 測試和驗證
- [ ] 測試學員端對話（確認無法看到 PDF 和來源）
- [ ] 測試管理員端對話（確認可以看到完整資訊）
- [ ] 驗證 RAG 查詢結果的正確性
- [ ] 創建 checkpoint

## 修正 RAG 查詢邏輯和實現串流回應（v3.12）

### Phase 1: 修正 RAG 查詢邏輯，完全禁用學員端的知識庫搜尋
- [x] 在 sendMessage API 中添加角色檢查，學員不執行 RAG 查詢
- [x] 移除學員端 context 中的知識庫內容
- [x] 調整 system prompt，明確區分管理員和學員模式
- [ ] 測試學員端對話，確認不會引用講義內容

### Phase 2: 實現串流回應功能
- [ ] 修改 sendMessage API，支援串流回應（Server-Sent Events）
- [ ] 創建 streamMessage mutation，逐字返回 AI 回答
- [ ] 修改 Chat.tsx，實現串流接收和逐字顯示
- [ ] 測試串流回應功能

### Phase 3: 添加載入動畫和進度指示
- [x] 添加「AI 正在思考...」載入動畫
- [x] 添加「正在搜尋相關資料...」狀態提示（僅管理員）
- [x] 優化用戶體驗

### Phase 4: 測試和驗證
- [ ] 測試學員端對話（確認無 RAG 查詢）
- [ ] 測試管理員端對話（確認 RAG 正常）
- [ ] 測試串流回應速度
- [ ] 創建 checkpoint

## 修復語音功能和對話系統優化（v3.13）

### Phase 1: 診斷和修復語音對話和錄音功能
- [x] 檢查 VoiceRecorder 組件的錯誤
- [x] 檢查錄音功能的錯誤
- [x] 修復 API 調用問題
- [x] 修復前端事件處理

### Phase 2: 測試學員端對話功能
- [ ] 創建學員端對話測試用例
- [ ] 驗證學員無法觸發 RAG 查詢
- [ ] 驗證學員看不到講義引用
- [ ] 驗證載入動畫正常顯示

### Phase 2: 實現串流回應（SSE）
- [ ] 在 llm.ts 中添加 invokeLLMStream 函數
- [ ] 修改 sendMessage API 支援串流模式
- [ ] 修改 Chat.tsx 接收串流數據
- [ ] 實現逐字顯示動畫
- [ ] 測試串流回應功能

### Phase 3: 優化 RAG 搜尋速度
- [ ] 添加記憶體快取（LRU Cache）
- [ ] 快取 TF-IDF 搜尋結果
- [ ] 減少重複查詢
- [ ] 測試快取效果

### Phase 4: 測試和交付
- [ ] 完整測試對話流程
- [ ] 驗證串流回應穩定性
- [ ] 驗證 RAG 快取效果
- [ ] 創建 checkpoint

## 修復手機版 RWD 問題（v3.14）

### Phase 1: 修復手機版對話輸入框被遮住的問題
- [x] 檢查 Chat.tsx 的 CSS 樣式
- [x] 修改輸入框的定位方式（fixed bottom）
- [x] 添加 safe-area-inset-bottom 支援
- [x] 調整訊息列表的 padding-bottom，避免被輸入框遮住
- [ ] 測試不同手機尺寸的顯示效果

### Phase 2: 測試手機版對話功能
- [ ] 測試手機版輸入框是否可見
- [ ] 測試手機版語音功能
- [ ] 測試手機版錄音功能
- [ ] 測試手機版圖片上傳功能

### Phase 3: 保存 checkpoint 並交付
- [ ] 創建 checkpoint

## 改進語音對話功能（v3.15）

### Phase 1: 合併語音功能，移除重複的錄音按鈕
- [x] 移除 Chat.tsx 中的錄音按鈕（麥克風圖標）
- [x] 保留 VoiceRecorder 組件（按住說話）
- [x] 調整 UI 佈局，讓 VoiceRecorder 更明顯

### Phase 2: 實現自動語音回答（TTS）
- [x] 在 Chat.tsx 中添加「語音對話模式」狀態（voiceChatMode, isVoiceInput）
- [x] 當使用語音輸入時，標記該訊息為「需要語音回答」
- [x] AI 回答後，自動調用 TTS API 生成語音
- [x] 自動播放生成的語音（使用 Audio API）
- [x] 添加 base64ToBlob 輔助函數

### Phase 3: 添加語音對話模式開關
- [x] 在對話頁面添加「語音對話模式」開關（Volume2/VolumeX 圖標）
- [x] 啟用後，所有 AI 回答都自動播放語音
- [x] 添加按鈕狀態切換（default/outline variant）
- [x] 添加 Toast 提示（啟用/關閉語音對話模式）

### Phase 4: 測試和交付
- [x] 編寫語音對話功能單元測試（7 個測試用例全部通過）
  - [x] 語音識別測試（Whisper API）
  - [x] 語音合成測試（TTS API，6 種音色）
  - [x] 完整流程整合測試
  - [x] MIME 類型處理測試
- [ ] 手動測試語音輸入 → AI 回答 → 自動播放語音的完整流程
- [ ] 手動測試語音對話模式開關
- [ ] 創建 checkpoint

## 修復電腦版對話輸入框顯示問題（v3.16）

### Phase 1: 診斷電腦版輸入框空白問題
- [x] 檢查 Chat.tsx 中輸入框區域的 CSS 樣式
- [x] 檢查是否有條件渲染導致電腦版不顯示
- [x] 找到問題：`conversationId && conversationQuery.data` 過於嚴格
- [x] 找到問題：缺少載入狀態和錯誤處理

### Phase 2: 修復輸入框 CSS 樣式和響應式佈局
- [x] 修正導致電腦版輸入框空白的樣式問題
  - [x] 將條件改為 `conversationId ? (...) : (...)`
  - [x] 添加載入狀態處理（Loader2 動畫）
  - [x] 添加錯誤狀態處理（錯誤訊息 + 重試按鈕）
  - [x] 添加 conversationQuery.data 的空值檢查（`?.`）
- [x] 確保輸入框在所有設備上都正常顯示
- [x] TypeScript 編譯通過，無錯誤

### Phase 3: 測試不同設備和瀏覽器的顯示效果
- [ ] 手動測試電腦版（桌面瀏覽器）
- [ ] 手動測試 iPad（平板）
- [ ] 手動測試手機版
- [ ] 確認所有設備上輸入框都正常顯示

### Phase 4: 保存 checkpoint 並交付修復結果
- [ ] 創建 checkpoint

## 移除語音回答功能（v3.17）

### Phase 1: 移除語音回答功能（TTS）
- [x] 移除語音對話模式開關按鈕（Volume2/VolumeX）
- [x] 移除 voiceChatMode 狀態
- [x] 移除 isVoiceInput 狀態
- [x] 移除 synthesizeMutation（TTS API 調用）
- [x] 移除 sendMessage 的 onSuccess 中的自動 TTS 邏輯
- [x] 移除 base64ToBlob 函數
- [x] 保留 VoiceRecorder 組件（語音輸入功能）
- [x] TypeScript 編譯通過，無錯誤

### Phase 2: 保存 checkpoint 並交付修復結果
- [ ] 創建 checkpoint

## 修復 AI 思考載入動畫被遮擋問題（v3.18）

### Phase 1: 診斷 AI 思考載入動畫被遮擋的問題
- [x] 查找「AI 正在思考...」載入動畫的位置（第 966-981 行）
- [x] 檢查是否被其他元素遮擋（被輸入框遮擋）
- [x] 檢查是否在可視區域外（padding-bottom 不足）
- [x] 檢查自動滾動邏輯（缺少 isPending 觸發）

### Phase 2: 修復載入動畫的顯示位置和 z-index
- [x] 增加桌面版的 padding-bottom（`pb-[200px] md:pb-4` → `pb-[200px] md:pb-32`）
- [x] 添加當 `sendMessageMutation.isPending` 變化時的自動滾動
- [x] 確保載入動畫在所有設備上都可見
- [x] TypeScript 編譯通過，無錯誤

### Phase 3: 保存 checkpoint 並交付修復結果
- [ ] 創建 checkpoint

## 添加管理員公告管理功能（v3.19）

### Phase 1: 設計公告資料庫 schema 和 API
- [x] 在 drizzle/schema.ts 中創建 announcements 表（已存在）
  - [x] id, title, content, type (edm/exam_info/reminder/recommendation)
  - [x] createdAt, updatedAt, publishedAt
  - [x] priority, isPinned, targetAudience
- [x] 在 server/routers/announcement.ts 中添加公告 API（已存在）
  - [x] announcement.getAllAnnouncements（列出所有公告，管理員專用）
  - [x] announcement.createAnnouncement（創建公告）
  - [x] announcement.updateAnnouncement（更新公告） ← 新增
  - [x] announcement.deleteAnnouncement（刪除公告）
  - [x] announcement.getAnnouncementById（獲取單個公告）
- [x] 在 server/db.ts 中添加 updateAnnouncement 函數 ← 新增

### Phase 2: 實現管理員公告管理頁面
- [x] client/src/pages/AnnouncementManagement.tsx（已存在）
  - [x] 公告列表（Card 顯示，按類型分類）
  - [x] 新增公告表單（標題、內容、類型、目標受眾）
  - [x] 編輯公告功能（Dialog 對話框） ← 新增
  - [x] 刪除公告功能（確認對話框）
- [x] 在 AdminDashboard.tsx 中添加「公告管理」導航按鈕 ← 新增
- [x] 在 App.tsx 中註冊路由 /admin/announcements（已存在）

### Phase 3: 測試公告功能並保存 checkpoint
- [x] 編寫公告 API 的單元測試（已存在，7 個測試全部通過）
  - [x] 創建公告
  - [x] 獲取公告詳情
  - [x] 獲取公告列表
  - [x] 標記已讀
  - [x] 獲取未讀數量
  - [x] 刪除公告
  - [x] 按類型篩選公告
- [ ] 手動測試公告的新增、編輯、刪除功能
- [ ] 手動測試學員後台的公告顯示
- [ ] 創建 checkpoint

## 修復 iPhone 對話輸入框遮擋問題（v3.20）

### Phase 1: 診斷 iPhone 輸入框遮擋問題
- [x] 查看 Chat.tsx 中訊息列表的 padding-bottom 設置（第 856 行）
- [x] 檢查手機版的 padding 是否足夠大（`pb-[200px]` 不足）
- [x] 分析瀏覽器工具列的高度影響（iPhone 工具列佔用額外空間）

### Phase 2: 修復手機版 padding-bottom
- [x] 增加手機版的 padding-bottom（`pb-[200px]` → `pb-[300px]`）
- [x] 確保輸入框在所有手機設備上都可見
- [x] TypeScript 編譯通過

### Phase 3: 測試並保存 checkpoint
- [ ] 手動測試 iPhone 上的輸入框顯示
- [ ] 創建 checkpoint

## 修復 iPhone 輸入框遮擋問題（自動滾動）+ 實現串流回應（v3.21）

### Phase 1: 修復 iPhone 輸入框被鍵盤遮擋問題（自動滾動）
- [x] 在 Chat.tsx 的輸入框添加 onFocus 事件
- [x] 當用戶點擊輸入框時，自動滾動到最底部
- [x] 使用 scrollIntoView API 實現平滑滾動
- [x] 添加 300ms 延遲，確保鍵盤彈出後再滾動
- [x] TypeScript 編譯通過
- [ ] 手動測試 iPhone 上的效果

### Phase 2: 實現串流回應（SSE）
- [x] 在 server/_core/llm.ts 中添加 invokeLLMStream 函數
- [x] 創建 server/streamMessage.ts 串流 handler
- [x] 在 Express 中註冊串流 endpoint（/api/stream/message）
- [x] 在 Chat.tsx 中添加串流狀態（streamingMessage, isStreaming）
- [ ] 在 Chat.tsx 中添加 SSE 客戶端邏輯
- [ ] 修改 handleSendMessage 使用串流模式
- [ ] 實現串流訊息顯示（逐字顯示）
- [ ] 測試串流功能

### Phase 3: 測試並保存 checkpoint
- [ ] 手動測試 iPhone 上的輸入框自動滾動
- [ ] 手動測試串流回應速度和穩定性
- [ ] 創建 checkpoint

## 完成串流回應前端集成（v3.22）

### Phase 1: 實現 SSE 客戶端邏輯
- [x] 在 Chat.tsx 中創建 sendMessageWithStream 函數
- [x] 使用 Fetch API + ReadableStream 讀取串流回應
- [x] 處理 SSE 事件（data, [DONE]）
- [x] 實現串流訊息累積邏輯
- [x] 添加自動滾動到底部

### Phase 2: 修改訊息顯示邏輯支援串流
- [x] 在訊息列表中顯示串流中的訊息
- [x] 添加打字機效果（逐字顯示 + 游標動畫）
- [x] 修改 handleSendMessage 使用串流模式
- [x] TypeScript 編譯通過
- [ ] 添加中斷串流按鈕（可選）

### Phase 3: 測試串流功能並保存 checkpoint
- [ ] 手動測試串流回應速度
- [ ] 測試串流錯誤處理
- [ ] 測試中斷串流功能
- [ ] 創建 checkpoint

## 新公告提醒功能 + 外部資源爬蟲定時任務（v3.23）

### Phase 1: 實現新公告提醒功能
- [x] 在 announcements 表中添加 readBy 欄位（使用 announcementReads 關聯表，已存在）
- [x] 創建 announcement.getUnreadCount API（已存在）
- [x] 創建 announcement.markAsRead API（已存在）
- [x] 在導航欄的「學員後台」按鈕上顯示未讀數量徵章
- [x] AnnouncementList 組件已自動處理標記已讀（點擊查看詳情時）
- [x] TypeScript 編譯通過

### Phase 2: 實現外部資源爬蟲定時任務
- [ ] 創建 server/crawler.ts 爬蟲模組
- [ ] 實現知識達課程資訊爬蟲
- [ ] 實現高點課程資訊爬蟲
- [ ] 實現元照課程資訊爬蟲
- [ ] 實現 Beta 課程資訊爬蟲
- [ ] 創建定時任務（每日執行）
- [ ] 將爬取的資料儲存到知識庫

### Phase 3: 測試並保存 checkpoint
- [ ] 測試新公告提醒功能
- [ ] 測試爬蟲功能
- [ ] 創建 checkpoint

## 修復學員專區 404 + 實現基礎考題系統（v3.24-v3.28）

### Phase 1: 修復 404 問題，創建基礎頁面
- [x] 創建 /student/exam 考試練題頁面（ExamPractice.tsx）
- [x] 創建 /student/stats 學習統計頁面（LearningStats.tsx）
- [x] /student/wrong-questions 錯題本頁面（WrongQuestions.tsx 已存在）
- [x] 在 App.tsx 中註冊路由
- [x] TypeScript 編譯通過
- [x] 創建 v3.24 checkpoint

### Phase 2: 實現基礎考題系統（題庫、練習、統計）
- [ ] 設計 questions 表（題目表）
  - [ ] id, source, examYear, examType, subject
  - [ ] questionType, content, options, answer
  - [ ] explanation, difficulty, tags
  - [ ] createdBy, status, accessControl
- [ ] 設計 exam_sessions 表（考試記錄表）
- [ ] 設計 exam_answers 表（答題記錄表）
- [ ] 創建題庫 API（CRUD）
- [ ] 創建考試 API（開始考試、提交答案、獲取成績）
- [ ] 實現考試練題功能（選擇科目、題數、開始考試）
- [ ] 實現學習統計功能（正確率、進度、趨勢圖）
- [ ] 實現錯題本功能（錯題列表、重新練習）
- [ ] 執行 pnpm db:push 推送資料庫變更

### Phase 3: 實現公告富文本編輯器
- [ ] 安裝 Tiptap 依賴（@tiptap/react, @tiptap/starter-kit）
- [ ] 創建 RichTextEditor 組件
- [ ] 支援圖片上傳（S3）
- [ ] 支援超連結、格式化（粗體、斜體、列表）
- [ ] 在 AnnouncementManagement.tsx 中集成編輯器
- [ ] 在 AnnouncementList.tsx 中顯示富文本內容
- [ ] 測試富文本功能

### Phase 4: 學員專區改進（改名、批次刪除、意見回饋）
- [ ] 將「學員後台」改名為「學員專區」（所有地方）
- [ ] 在 AnnouncementList 中添加批次選擇功能
- [ ] 添加批次刪除按鈕
- [ ] 添加一鍵刪除所有已讀公告按鈕
- [ ] 將意見回饋移到學員專區
- [ ] 添加管理員回覆功能
- [ ] 測試批次刪除和意見回饋功能

### Phase 5: 考古題爬蟲 + AI 解析系統
- [ ] 創建 server/crawler/examCrawler.ts 爬蟲模組
- [ ] 實現考選部考古題爬蟲
- [ ] 實現研究所考古題爬蟲
- [ ] 創建 AI 解析模組（使用 GPT-4o 解析 PDF）
- [ ] 創建管理員考古題管理頁面
- [ ] 添加爬蟲排程功能
- [ ] 添加 AI 解析結果審核功能
- [ ] 測試爬蟲和 AI 解析功能

### Phase 6: 測試並保存 checkpoint
- [ ] 編寫考題系統單元測試
- [ ] 手動測試所有功能
- [ ] 創建 checkpoint

## 🔥 **緊急修復：AI 辨識後無法儲存題目（v3.26）**

### 問題描述
- AI 辨識成功後，顯示「AI 基礎辨識題目 共 X 題」
- 但點擊「進入編輯器」後，顯示「此 PDF 尚未拂解題目」
- 原因：辨識結果只是預覽，沒有儲存到資料庫

### 修復任務
- [x] 在知識庫頁面添加「儲存所有題目」按鈕（QuestionPreviewDialog 組件已存在）
- [x] 創建 saveExtractedQuestions API（批次儲存題目）（已存在）
- [x] 修改前端邏輯，辨識後顯示「儲存」和「取消」按鈕（已存在）
- [x] 修復數據結構不匹配問題（number, question, type 欄位）
- [x] 添加 validationSummary 欄位
- [x] 添加題型轉換函數（AI 類型 -> 資料庫類型）
- [x] 修復 batchExtractQuestions API 的 pdfInfo 欄位問題
- [ ] 測試完整流程（拆解 → 儲存 → 編輯）


## 🔥 **緊急修復：「拆解題目」按鈕缺失（v3.27）**

### 問題描述
- 知識庫頁面的 PDF 列表中沒有「拆解題目」按鈕
- 只有「解析」、「查看內容」、「刪除」按鈕
- 導致無法觸發 AI 辨識功能

### 修復任務
- [ ] 在 PDF 列表的操作欄添加「拆解題目」按鈕
- [ ] 按鈕應該在「已解析」狀態下顯示
- [ ] 點擊按鈕後調用 extractQuestionsMutation
- [ ] 添加載入狀態（拆解中...）
- [ ] 測試完整流程（解析 → 拆解 → 預覽 → 儲存）


## 🔥 **緊急修復：題目預覽對話框不顯示（v3.28）**

### 問題描述
- 點擊「拆解」按鈕後，底部顯示「無法拆 50 道考題（共匯 1 個 PDF），請確認後儲存」
- 但題目預覽對話框沒有彈出
- Console 中沒有 `[batchExtractQuestions]` 日誌，表示 onSuccess 回調沒有被觸發
- 拆解狀態顯示「未拆解」，即使已經拆解過

### 修復任務
- [x] 檢查後端日誌，確認 batchExtractQuestions API 是否被調用（已調用，返回 50 道題目）
- [x] 檢查 API 是否返回錯誤（無錯誤，但缺少 pdfInfo 欄位）
- [x] 修復後端代碼，添加 pdfInfo 欄位
- [x] 重啟開發伺服器以載入修復後的代碼
- [x] 測試修復後的 API 是否返回 pdfInfo 欄位（後端代碼未生效，改用前端修復）
- [x] 修復題目預覽對話框不顯示的問題（前端使用 pdfInfos[0] 代替 pdfInfo）
- [x] 測試完整流程（拆解 → 預覽 → 儲存 → 編輯）（預覽對話框已成功顯示）

### 題目預覽對話框 UI 問題

- [x] 修復標題區域文字擠壓問題（使用 flex-wrap 讓統計信息自動換行）
- [x] 修復內容區域無法滾動問題（添加 maxHeight 和 overflow-y-auto）
- [x] 優化對話框佈局，確保所有元素有足夠的空間（使用 div 代替 ScrollArea）
- [x] 測試修復後的對話框在不同螢幕尺寸下的顯示效果（滾動功能正常，可查看第 49-50 題）

## 緊急問題修復（2026/01/25）

### 對話框和 UI 問題
- [ ] 修復題目預覽對話框位置問題（對話框被移到左側不見）
- [x] 添加「儲存」按鈕到題目預覽對話框底部（已存在）
- [x] 修復單一 PDF 拆解功能（使用 fetch API 代替 curl 命令）

### 對話體驗優化
- [ ] 實現首次對話詢問暱稱功能（後端 API 已完成，前端待實現）
- [ ] 在後續對話中使用暱稱稱呼用戶
- [ ] 實現每日新對話時顯示考情新聞功能（抓取奇摩新聞或考試相關資訊）

### 學生後台功能
- [ ] 設計並實現考試行事曆功能
- [ ] 設計並實現補充資料儲存功能（老師提供的資料）
- [ ] PDF 上傳時增加分類選項（law/裁判資料、journal/期刊、lawdata/月旦知識庫、medical/醫療、education/教育）

### 外部知識庫整合（長期）
- [ ] 研究月旦知識庫 API 整合方案（https://www.lawdata.com.tw 帳:lawdata 密:lawdata123）
- [ ] 研究月旦裁判庫 API 整合方案（https://www.lawwise.com.tw 帳:lawegg 密:lawegglawegg）
- [ ] 研究高等教育知識庫 API 整合方案（https://ericdata.com/tw/）
- [ ] 設計知識庫統一檢索介面
- [ ] 實現跨知識庫搜尋功能

## 品牌更新（2026/01/25）

### 品牌名稱和文案更新
- [x] 更新網站標題為「iBrain 智匯」（已更新 Navbar）
- [x] 更新副標題為「整合智能、知識、學習與備考的全方位平台」（已更新 Home.tsx）
- [x] 更新首頁描述為「匯聚豐沛知識庫與專業師資，整合智能科技、多元知識、高效學習與精準備考，打造您的全方位學習中心」（已更新 Home.tsx）
- [x] 將導航欄「學員後台」改為「智能專區」（已更新 Navbar.tsx 和 StudentPortal.tsx）
- [x] 更新所有相關頁面的品牌名稱引用

## 核心功能開發（2026/01/25）

### 1. 首次對話暱稱詢問功能
- [x] 在對話頁面檢測用戶是否有暱稱
- [x] 首次對話時顯示歡迎訊息並詢問暱稱
- [x] 提供暱稱輸入介面
- [x] 調用後端 API 儲存暱稱
- [ ] 在後續對話中使用暱稱稱呼用戶（待實現）

### 2. 每日考情資訊整合功能
- [ ] 設計考情資訊資料結構
- [ ] 實現新聞抓取功能（奇摩新聞 API 或爬蟲）
- [ ] 根據用戶考試類型過濾相關新聞
- [ ] 在智能專區顯示考情資訊
- [ ] 在對話開始時推送相關考情

### 3. 知識庫整合功能
- [ ] 規劃月旦知識庫、月旦裁判庫、高等教育知識庫的資料結構
- [ ] 為 PDF 上傳增加分類選項（裁判資料、期刊、月旦知識庫）
- [ ] 設計爬蟲架構（月旦知識庫、月旦裁判庫、高等教育知識庫）
- [ ] 實現基礎爬蟲功能
- [ ] 整合到現有知識庫系統

## 新任務（2026/01/25）

### 緊急修復
- [ ] 修復暱稱對話框不顯示的問題

### 知識庫整合
- [ ] 為 PDF 上傳增加「裁判資料」分類選項
- [ ] 為 PDF 上傳增加「期刊」分類選項
- [ ] 為 PDF 上傳增加「月旦知識庫」分類選項
- [ ] 實現月旦知識庫爬蟲（https://www.lawdata.com.tw）
- [ ] 實現月旦裁判庫爬蟲（https://www.lawwise.com.tw）
- [ ] 實現高等教育知識庫爬蟲（https://ericdata.com/tw/）

### 智能專區功能
- [ ] 添加考試行事曆功能
- [ ] 添加補充資料儲存功能
- [ ] 添加考情新聞展示功能
- [ ] 設計智能專區首頁佈局

### 對話體驗優化
- [ ] 在 AI 回應中使用用戶暱稱稱呼用戶

### 首頁優化
- [x] 添加首頁輪播 banner 組件
- [x] 設計 banner 內容和樣式（使用 embla-carousel，支持自動輪播、左右箭頭、指示點）
