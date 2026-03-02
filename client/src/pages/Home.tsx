import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Brain, MessageSquare, HelpCircle, X } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useState } from "react";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { cleanMarkdown } from "@/lib/markdownCleaner";

const guideContent = `
# 👋 歡迎使用 iBrain 智匯

**iBrain 智匯**是一個專注於大學以上高等教育的智能學習平台，整合 AI 智能、知識庫、學習資源與考試備考，幫助大學生、研究生、博士生更有效率地學習和研究。

---

## ✨ 系統亮點

### 🤖 AI 智能助教
- **簡潔直接的回答風格**：不再有冗長的開場白，直接進入正題，節省您的時間
- **樂觀更新機制**：用戶輸入訊息後立即顯示，不需等待，使用體驗更流暢
- **平滑串流回應**：回答完成後平滑過渡，不會有閃爛現象

### 🎯 考試練題系統
- **精簡的交互設計**：移除不必要的按鈕，只保留「出類似題」功能，讓介面更清爽
- **寬大易讀的對話框**：支援 Markdown 格式，讓學習內容更清晰
- **智能學習建議**：根據您的答題情況，AI 會提供個人化的學習建議

### 📚 學習資料
- **互動式學習**：左側 PDF 閱讀器，右側 AI 對話框，隨時提問
- **截圖快速提問**：截取 PDF 內容直接請教 AI，學習更高效

---

## 📚 主要功能

### 1️⃣ 智能對話

**功能介紹：**
- 使用 AI 助教進行問答，支援文字和圖片輸入
- 可以上傳截圖或照片，讓 AI 識別題目並提供解答
- 支援多輪對話，可以持續追問

**使用步驟：**
1. 點擊首頁的「立即開始」按鈕，進入對話頁面
2. 在輸入框中輸入問題，或點擊左下角的上傳按鈕（向上箭頭圖示）
3. 按下 Enter 或點擊發送按鈕，AI 會立即回答
4. 可以繼續追問，進行多輪對話

---

### 2️⃣ 考試練題系統

**功能介紹：**
- 提供歷屆考題練習，支援計時、標記、練錯題功能
- 每道題目都可以請 AI 學習助教幫忙分析
- 支援按年度、科目篩選試卷

**使用步驟：**
1. 點擊導航列的「智能專區」，進入學生門戶
2. 點擊「考試練題系統」卡片，選擇要練習的試卷
3. 開始作答，選擇答案後會自動保存
4. 遇到不懂的題目，點擊「詢問 AI」按鈕，讓 AI 學習助教幫忙分析
5. 完成後點擊「交卷」，查看成績和詳細解析

**AI 學習助教功能：**
- **精簡的交互設計**：移除不必要的按鈕，只保留「出類似題」功能，讓介面更清爽
- **寬大易讀的對話框**：支援 Markdown 格式，讓學習內容更清晰
- **複製與保存**：可以複製 AI 回答內容，也可以保存對話記錄供後續查閱
- **智能學習建議**：根據您的答題情況，AI 會提供個人化的學習建議

---

### 3️⃣ 教材學習專區

**功能介紹：**
- 依老師、科目選擇教材，與 AI 進行對話式學習
- 支援快捷按鈕快速提問，AI 會根據教材內容回答

**使用步驟：**
1. 點擊導航列的「對話」，選擇「教材學習專區」
2. 若曾學習過，頁面上方會顯示**近期學習**卡片，點擊可直接進入，無需重新選擇
3. 首次使用請依序選擇老師和教材，點擊「進入學習專區」
4. 在對話框中輸入問題，AI 會根據該老師的講義內容回答

**快捷功能按鈕：**
- **來個小測驗**：AI 從教材中出 3 道選擇題，先作答後再顯示解析
- **舉個實例**：AI 針對教材內容舉出具體例子
- **深入解釋**：AI 對教材重點進行深入說明
- **相關概念**：AI 列出與教材相關的延伸概念

**小測驗互動流程：**
1. 點擊「來個小測驗」，AI 出題（不含答案）
2. 每題點選 A/B/C/D 選項作答
3. 全部作答完畢後，點擊「提交答案」
4. 系統顯示每題對錯（✅/❌）與詳細解析，並統計得分

**收藏與管理：**
- **收藏回答**：每則 AI 回覆下方有星星圖示，點擊可收藏重要回答
- **查看收藏**：點擊左側「收藏」按鈕，切換顯示收藏清單
- **清除對話**：點擊對話框右上角垃圾桶圖示，可清除所有對話記錄，重新開始

**AI 思考動畫：**
- 送出問題後，對話框會顯示三個跳動藍色圓點與「AI 思考中…」提示
- 回覆到達後動畫自動消失

**實用技巧：**
- **Windows 截圖快捷鍵**：按下 Win + Shift + S，螢幕變暗後滑鼠選取要截圖的範圍，圖片會暫存於剪貼簿，可按 Ctrl + V 貼上

---

### 4️⃣ 學習資料（PDF）

**功能介紹：**
- 管理者可以上傳 PDF 講義、考題、課程文件
- 學生可以查看 PDF 並與 AI 進行互動式學習
- 左側顯示 PDF 閱讀器，右側是 AI 對話框

**使用步驟：**
1. 點擊導航列的「智能專區」，進入學生門戶
2. 點擊「學習資料」卡片，查看可用的 PDF 文件
3. 點擊任意 PDF 進入學習頁面
4. 左側可以翻閱 PDF，右側可以與 AI 對話
5. 可以截圖左側 PDF 內容，貼到右側對話框請教 AI
6. 對話記錄會自動保存，可以在「學習筆記」中查閱

**實用技巧：**
- **PDF 翻頁快捷鍵**：使用鍵盤左右箭頭鍵快速切換頁面

---

### 5️⃣ 知識庫學習

提供系統化的知識學習路徑，包含章節學習與測驗功能。

---

## ❓ 常見問題

**Q: AI 回答不清楚或錯誤怎麼辦？**
A: 可以繼續追問，請 AI 更詳細地解釋或重新回答。

**Q: 如何上傳圖片？**
A: 在對話框左下角點擊上傳按鈕（向上箭頭圖示），或直接將截圖貼上。

**Q: 如何快速截圖？**
A: Windows 用戶可以按 Win + Shift + S 進行區域截圖，然後按 Ctrl + V 貼到對話框。

**Q: PDF 如何快速翻頁？**
A: 在學習資料頁面，可以使用鍵盤左右箭頭鍵快速切換 PDF 頁面。

**Q: 可以查看之前的對話記錄嗎？**
A: 可以！在導航列點擊「對話」，即可查看所有歷史對話。

**Q: 如何聯繫管理員？**
A: 如有任何問題或建議，請聯繫系統管理員。

---

🚀 **立即開始使用 iBrain 智匯，讓學習更輕鬆！**
`;

export default function Home() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();
  const createConversationMutation = trpc.conversation.create.useMutation();
  const [showGuide, setShowGuide] = useState(false);

  const handleStartChat = async () => {
    try {
      const result = await createConversationMutation.mutateAsync({});
      setLocation(`/chat/${result.conversationId}`);
    } catch (error) {
      toast.error("創建對話失敗，請稍後再試");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted overflow-x-hidden">

      {/* 主要內容 */}
      <main className="container mx-auto px-4 py-16">
        {/* Hero區域 */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-primary/10 mb-6">
            <Brain className="w-10 h-10 text-primary" />
          </div>
          <h2 className="text-4xl md:text-5xl font-bold mb-6">
            iBrain 智匯
          </h2>
          <p className="text-lg text-muted-foreground max-w-3xl mx-auto mb-4">
            您的24小時隨身助教，快速解決您80%的課業問題
          </p>
          {/* 隱藏副說明文字 */}
          {/* <p className="text-base text-muted-foreground max-w-3xl mx-auto mb-8">
            匯聚豐湧知識庫與專業師資，整合智能科技、多元知識、高效學習與精準備考的智能學習中心。
          </p> */}
          <div className="flex items-center justify-center gap-4">
            <Button size="lg" onClick={handleStartChat} disabled={createConversationMutation.isPending}>
              <MessageSquare className="w-5 h-5 mr-2" />
              立即開始
            </Button>
            {/* 操作說明按鈕 - 暫時隱藏 */}
            {/* <Button size="lg" variant="outline" onClick={() => setShowGuide(true)}>
              <HelpCircle className="w-5 h-5 mr-2" />
              操作說明
            </Button> */}
          </div>
        </div>



        {/* 使用流程 */}
        <div className="max-w-4xl mx-auto">
          <h3 className="text-2xl font-bold text-center mb-8">簡單三步驟</h3>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                1
              </div>
              <h4 className="font-semibold mb-2">建立對話</h4>
              <p className="text-sm text-muted-foreground">
                點擊「新對話」開始，選擇AI模式
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                2
              </div>
              <h4 className="font-semibold mb-2">上傳題目</h4>
              <p className="text-sm text-muted-foreground">
                上傳圖片或文件，或直接輸入問題
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                3
              </div>
              <h4 className="font-semibold mb-2">獲得解答</h4>
              <p className="text-sm text-muted-foreground">
                AI提供詳細解題步驟和說明
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* 操作說明對話框 */}
      {showGuide && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col">
            {/* 對話框標題 */}
            <div className="p-6 border-b border-border flex items-center justify-between">
              <h3 className="text-2xl font-bold text-foreground flex items-center gap-2">
                <HelpCircle className="w-6 h-6 text-primary" />
                iBrain 智匯 - 操作說明
              </h3>
              <button
                onClick={() => setShowGuide(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* 說明內容 */}
            <div className="flex-1 overflow-y-auto p-6">
              <div className="prose prose-sm max-w-none">
                <MarkdownRenderer>{cleanMarkdown(guideContent)}</MarkdownRenderer>
              </div>
            </div>

            {/* 關閉按鈕 */}
            <div className="p-6 border-t border-border">
              <Button className="w-full" onClick={() => setShowGuide(false)}>
                我知道了
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 頁尾 */}
      <footer className="border-t border-border mt-16">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
          <p>AI課輔助教系統 - 讓學習更輕鬆，(AI的回答可能會有錯誤，若有任何疑問請於意見回饋留下您的意見，謝謝!)</p>
        </div>
      </footer>
    </div>
  );
}
