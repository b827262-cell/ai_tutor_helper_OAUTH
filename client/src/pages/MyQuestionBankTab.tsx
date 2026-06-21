import React, { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { BookOpen, Trash2, Play, Plus, ChevronDown, ChevronUp, Info } from "lucide-react";

// 題目格式
interface QuizQuestion {
  q: string;
  opts: string[];
  ans: string;
  explain: string;
}

// 個人題庫項目
interface PersonalQuestionItem {
  id: number;
  title: string | null;
  questionsJson: QuizQuestion[];
  questionCount: number | null;
  createdAt: string;
}

// ─── 互動測驗元件 ─────────────────────────────────────────────────────────────
function QuizPlayer({ questions, onClose, shuffleOptions }: { questions: QuizQuestion[]; onClose: () => void; shuffleOptions: boolean }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [shuffledOpts, setShuffledOpts] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [wrongList, setWrongList] = useState<number[]>([]);

  // 初始化：依 shuffleOptions 決定是否打亂選項
  React.useEffect(() => {
    if (questions.length === 0) return;
    const q = questions[currentIndex];
    const opts = shuffleOptions ? [...q.opts].sort(() => Math.random() - 0.5) : [...q.opts];
    setShuffledOpts(opts);
    setSelected(null);
    setShowResult(false);
  }, [currentIndex, questions, shuffleOptions]);

  if (questions.length === 0) return null;

  const q = questions[currentIndex];

  // 判斷選擇的選項是否正確（比對原始選項文字對應的原始字母）
  const isCorrect = (opt: string) => {
    const ansLetter = q.ans.trim().toUpperCase();
    // 找出這個 opt 在原始 opts 中的索引，再比對對應字母
    const origIdx = q.opts.findIndex(o => o === opt);
    if (origIdx !== -1 && ansLetter.length === 1 && "ABCD".includes(ansLetter)) {
      const origLetter = String.fromCharCode(65 + origIdx); // 0->A, 1->B...
      return origLetter === ansLetter;
    }
    // fallback: 比對完整文字
    return opt.trim() === q.ans.trim();
  };

  const handleSelect = (opt: string) => {
    if (showResult) return;
    setSelected(opt);
    setShowResult(true);
    if (isCorrect(opt)) {
      setScore(s => s + 1);
    } else {
      setWrongList(w => [...w, currentIndex]);
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 >= questions.length) {
      setFinished(true);
    } else {
      setCurrentIndex(i => i + 1);
    }
  };

  if (finished) {
    const total = questions.length;
    const pct = Math.round((score / total) * 100);
    return (
      <div className="flex flex-col items-center justify-center gap-6 py-10 px-4">
        <div className="text-5xl">{pct >= 80 ? "🎉" : pct >= 60 ? "😊" : "📚"}</div>
        <div className="text-2xl font-bold text-foreground">測驗完成！</div>
        <div className="text-lg text-muted-foreground">
          答對 <span className="text-primary font-bold text-2xl">{score}</span> / {total} 題
          （{pct}%）
        </div>
        {wrongList.length > 0 && (
          <div className="w-full max-w-md bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl p-4">
            <div className="text-sm font-medium text-red-700 dark:text-red-300 mb-2">答錯的題目：</div>
            {wrongList.map(idx => (
              <div key={idx} className="text-sm text-red-600 dark:text-red-400 mb-1">
                第 {idx + 1} 題：{questions[idx].q.slice(0, 40)}...
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-3">
          <button
            className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
            onClick={() => { setCurrentIndex(0); setScore(0); setFinished(false); setWrongList([]); }}
          >
            再做一次
          </button>
          <button
            className="px-5 py-2 rounded-lg bg-muted text-muted-foreground text-sm font-medium hover:bg-muted/80 transition-colors"
            onClick={onClose}
          >
            返回題庫
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 py-4 px-2 max-w-2xl mx-auto">
      {/* 進度 */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>第 {currentIndex + 1} 題 / 共 {questions.length} 題</span>
        <span className="text-primary font-medium">答對 {score} 題</span>
      </div>
      <div className="w-full bg-muted rounded-full h-1.5">
        <div
          className="bg-primary h-1.5 rounded-full transition-all"
          style={{ width: `${((currentIndex) / questions.length) * 100}%` }}
        />
      </div>

      {/* 題目 */}
      <div className="bg-card border border-border rounded-xl p-5">
        <p className="text-base font-medium text-foreground leading-relaxed whitespace-pre-wrap">{q.q}</p>
      </div>

      {/* 選項 */}
      <div className="flex flex-col gap-2">
        {shuffledOpts.map((opt, i) => {
          const correct = isCorrect(opt);
          const isSelected = selected === opt;
          const newLabel = String.fromCharCode(65 + i); // 打亂後重新編號 A/B/C/D
          // 將選項文字中的原始 (A)/(B)/(C)/(D) 或 A. B. 前置字母去除，改用新標籤
          const optText = opt.replace(/^[A-Da-d][.)]\.?\s*/, '').replace(/^\([A-Da-d]\)\s*/, '');
          let cls = "w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-all ";
          if (!showResult) {
            cls += "border-border bg-card hover:border-primary hover:bg-primary/5 text-foreground";
          } else if (correct) {
            cls += "border-green-500 bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300";
          } else if (isSelected) {
            cls += "border-red-500 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300";
          } else {
            cls += "border-border bg-muted/30 text-muted-foreground";
          }
          return (
            <button key={i} className={cls} onClick={() => handleSelect(opt)}>
              <span className="font-bold mr-2">{newLabel}.</span>
              {showResult && correct && <span className="mr-1">✅</span>}
              {showResult && isSelected && !correct && <span className="mr-1">❌</span>}
              {optText}
            </button>
          );
        })}
      </div>

      {/* 解析 */}
      {showResult && (() => {
        // 找出正確選項在打亂後的新標籤
        const correctOptText = q.opts.find((_, idx) => String.fromCharCode(65 + idx) === q.ans.trim().toUpperCase());
        const correctNewIdx = correctOptText ? shuffledOpts.findIndex(o => o === correctOptText) : -1;
        const correctNewLabel = correctNewIdx !== -1 ? String.fromCharCode(65 + correctNewIdx) : q.ans;
        return (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 text-sm">
            <div className="font-medium text-amber-700 dark:text-amber-300 mb-1">
              {isCorrect(selected!) ? "✅ 答對了！" : `❌ 答錯了，正確答案是 ${correctNewLabel}`}
            </div>
            {q.explain && (
              <p className="text-amber-600 dark:text-amber-400 leading-relaxed whitespace-pre-wrap">{q.explain}</p>
            )}
          </div>
        );
      })()}

      {/* 下一題按鈕 */}
      {showResult && (
        <button
          className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors"
          onClick={handleNext}
        >
          {currentIndex + 1 >= questions.length ? "查看結果" : "下一題 →"}
        </button>
      )}
    </div>
  );
}

// ─── 主元件 ─────────────────────────────────────────────────────────────────────────────────
export function MyQuestionBankTab() {
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.personalQuestions.list.useQuery();
  const addMutation = trpc.personalQuestions.add.useMutation({
    onSuccess: (res) => {
      utils.personalQuestions.list.invalidate();
      const saved = res.savedCount ?? 0;
      const total = res.totalCount ?? 0;
      if (saved < total) {
        toast.success(`已儲存 ${saved} 題（${total - saved} 題格式不完整已略過）`);
      } else {
        toast.success(`成功儲存 ${saved} 題！`);
      }
      setJsonInput("");
      setTitleInput("");
      setShowAddForm(false);
    },
    onError: (err) => {
      toast.error(err.message || "儲存失敗");
    },
  });
  const deleteMutation = trpc.personalQuestions.delete.useMutation({
    onSuccess: () => {
      utils.personalQuestions.list.invalidate();
      toast.success("已刪除題庫");
    },
    onError: () => toast.error("刪除失敗"),
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [jsonInput, setJsonInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [shuffleOptions, setShuffleOptions] = useState(false); // 預設保持原選項順序

  const items: PersonalQuestionItem[] = (data?.data as any[]) || [];

  // 正在測驗的題目
  const playingItem = items.find(i => i.id === playingId);

  const handleAdd = () => {
    let parsed: QuizQuestion[];
    try {
      parsed = JSON.parse(jsonInput.trim());
      if (!Array.isArray(parsed)) throw new Error("需要是陣列格式");
    } catch {
      toast.error("JSON 格式錯誤，請確認格式正確");
      return;
    }
    addMutation.mutate({
      title: titleInput.trim() || undefined,
      questionsJson: parsed,
    });
  };

  // 如果正在測驗，顯示測驗介面
  if (playingId !== null && playingItem) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-background/95 backdrop-blur sticky top-0 z-10">
          <button
            className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
            onClick={() => setPlayingId(null)}
          >
            ← 返回題庫
          </button>
          <span className="text-sm font-medium text-foreground flex-1 truncate">
            {playingItem.title || "未命名題組"}
          </span>
          {/* 選項順序切換 */}
          <button
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors ${
              shuffleOptions
                ? 'bg-emerald-500 text-white border-emerald-500'
                : 'bg-card text-muted-foreground border-border hover:border-primary hover:text-primary'
            }`}
            onClick={() => setShuffleOptions(v => !v)}
            title="切換選項順序"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>
            {shuffleOptions ? '🎲 隨機順序' : '📊 原始順序'}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          <QuizPlayer
            questions={(playingItem.questionsJson as QuizQuestion[]) || []}
            onClose={() => setPlayingId(null)}
            shuffleOptions={shuffleOptions}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
        <div className="max-w-4xl mx-auto w-full px-4 py-6 flex flex-col gap-5">

        {/* 標題列 */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-bold text-foreground">我的題庫</h2>
            {items.length > 0 && (
              <span className="text-xs bg-primary/10 text-primary rounded-full px-2 py-0.5 font-medium">
                {items.reduce((sum, i) => sum + (i.questionCount || 0), 0)} 題
              </span>
            )}
          </div>
          <button
            className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
            onClick={() => setShowAddForm(v => !v)}
          >
            <Plus className="w-4 h-4" />
            新增題庫
          </button>
        </div>

        {/* 新增題庫表單 */}
        {showAddForm && (
          <div className="bg-card border border-border rounded-xl p-4 flex flex-col gap-3">
            <div className="text-sm font-medium text-foreground">貼入 AI 回傳的 JSON</div>

            {/* 建庫說明 */}
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-300 flex flex-col gap-1.5">
              <div className="font-medium flex items-center gap-1.5"><Info className="w-3.5 h-3.5" />如何建立個人題庫？</div>
              <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                <li>在「智能書本」頁面截圖選擇題</li>
                <li>點「📝 生成測驗 Prompt」複製 Prompt</li>
                <li>開啟任一 AI（ChatGPT、Claude 等），貼上 Prompt 後再貼上截圖圖片</li>
                <li>AI 回傳 JSON 後，複製貼到下方輸入框</li>
                <li>填寫題組標題（可選），點「儲存」</li>
              </ol>
            </div>

            <input
              className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/40"
              placeholder="題組標題（選填，如：第三章 刑法總則）"
              value={titleInput}
              onChange={e => setTitleInput(e.target.value)}
            />
            <textarea
              className="w-full h-48 text-xs font-mono px-3 py-2 rounded-lg border border-border bg-background resize-none focus:outline-none focus:ring-2 focus:ring-primary/40"
              placeholder={`貼入 AI 回傳的 JSON，格式如下：\n[{"q":"題目文字","opts":["A. 選項一","B. 選項二","C. 選項三","D. 選項四"],"ans":"A","explain":"解析說明"}]`}
              value={jsonInput}
              onChange={e => setJsonInput(e.target.value)}
            />
            <div className="flex gap-2 justify-end">
              <button
                className="text-sm px-4 py-2 rounded-lg border border-border text-muted-foreground hover:bg-muted/50 transition-colors"
                onClick={() => { setShowAddForm(false); setJsonInput(""); setTitleInput(""); }}
              >
                取消
              </button>
              <button
                className="text-sm px-4 py-2 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
                onClick={handleAdd}
                disabled={!jsonInput.trim() || addMutation.isPending}
              >
                {addMutation.isPending ? "儲存中..." : "儲存題庫"}
              </button>
            </div>
          </div>
        )}

        {/* 載入中 */}
        {isLoading && (
          <div className="flex items-center justify-center py-16 text-muted-foreground text-sm gap-2">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            載入中...
          </div>
        )}

        {/* 空狀態 */}
        {!isLoading && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 gap-5 text-center">
            <div className="text-6xl">📚</div>
            <div className="text-lg font-bold text-foreground">尚未有個人題庫</div>
            <div className="text-sm text-muted-foreground max-w-sm leading-relaxed">
              個人題庫讓你把截圖中的選擇題，透過外部 AI 轉成可互動練習的題目，完全不消耗自家 Token！
            </div>
            <div className="bg-muted/50 rounded-xl p-4 text-sm text-left max-w-sm w-full">
              <div className="font-medium text-foreground mb-2">📋 建庫步驟：</div>
              <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground leading-relaxed">
                <li>在「智能書本」截圖選擇題</li>
                <li>點「📝 生成測驗 Prompt」</li>
                <li>貼到 ChatGPT / Claude 等 AI</li>
                <li>複製 AI 回傳的 JSON</li>
                <li>點上方「新增題庫」貼入儲存</li>
              </ol>
            </div>
            <button
              className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
              onClick={() => setShowAddForm(true)}
            >
              <Plus className="w-4 h-4" />
              立即新增第一組題庫
            </button>
          </div>
        )}

        {/* 題庫列表 */}
        {!isLoading && items.length > 0 && (
          <div className="flex flex-col gap-3">
            {items.map(item => {
              const isExpanded = expandedId === item.id;
              const questions = (item.questionsJson as QuizQuestion[]) || [];
              return (
                <div key={item.id} className="bg-card border border-border rounded-xl overflow-hidden">
                  <div className="flex items-center gap-3 p-4">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-foreground text-sm truncate">
                        {item.title || "未命名題組"}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {item.questionCount || questions.length} 題 ·{" "}
                        {new Date(item.createdAt).toLocaleDateString("zh-TW")}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {/* 展開預覽 */}
                      <button
                        className="text-xs px-2.5 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted/50 transition-colors flex items-center gap-1"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        預覽
                      </button>
                      {/* 開始測驗 */}
                      <button
                        className="text-xs px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors flex items-center gap-1"
                        onClick={() => setPlayingId(item.id)}
                      >
                        <Play className="w-3.5 h-3.5" />
                        開始測驗
                      </button>
                      {/* 刪除 */}
                      <button
                        className="text-xs p-1.5 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        onClick={() => {
                          if (confirm(`確定要刪除「${item.title || "未命名題組"}」？`)) {
                            deleteMutation.mutate({ id: item.id });
                          }
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {/* 展開預覽 */}
                  {isExpanded && (
                    <div className="border-t border-border px-4 py-3 bg-muted/20">
                      <div className="text-xs text-muted-foreground mb-2">題目預覽（共 {questions.length} 題）：</div>
                      <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                        {questions.map((q, idx) => (
                          <div key={idx} className="text-xs text-foreground bg-background border border-border rounded-lg px-3 py-2">
                            <span className="text-muted-foreground mr-1">{idx + 1}.</span>
                            {q.q.slice(0, 80)}{q.q.length > 80 ? "..." : ""}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
