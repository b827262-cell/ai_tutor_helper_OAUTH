import { useState, useEffect, useMemo, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { Streamdown } from "streamdown";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { EXTERNAL_AIS } from "@/lib/externalAIs";

// ─── 型別 ─────────────────────────────────────────────────────────────────────
interface QuestionBank {
  id: number;
  title: string;
  questionType: 'choice' | 'essay';
  description?: string | null;
  questionCount: number;
  createdAt: string;
}

interface BankQuestion {
  id: number;
  bankId: number;
  seqNo: number;
  questionText: string;
  optionsJson?: string[] | null;
  answer?: string | null;
  explanation?: string | null;
  referenceAnswer?: string | null;
  createdAt: string;
}

// ─── 選擇題 JSON 解析（AI 回傳格式） ────────────────────────────────────────
interface RawChoiceQ {
  q?: string; question?: string; questionText?: string;
  opts?: string[]; options?: string[]; choices?: string[];
  ans?: string; answer?: string;
  explain?: string; explanation?: string; analysis?: string;
}

function parseChoiceJson(raw: string): Array<{
  questionText: string; optionsJson: string[]; answer: string; explanation: string;
}> {
  const parsed: RawChoiceQ[] = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('JSON 必須是陣列');
  // 自動去除選項前綴（如 A. B. C. D. 或 (A) (B) (C) (D)）
  const stripOptPrefix = (s: string) => s.replace(/^\s*[A-Da-d][.)\uff09]\s*/, '').trim();
  const normalizeOpts = (opts: any): string[] => {
    if (Array.isArray(opts)) return opts.map(stripOptPrefix);
    if (opts && typeof opts === 'object') return ['A','B','C','D'].map(k => opts[k] || opts[k.toLowerCase()] || '').filter(Boolean);
    return [];
  };
  return parsed.map((item, i) => {
    const q = item.q || item.question || item.questionText || `第 ${i + 1} 題`;
    const opts = normalizeOpts(item.opts || item.options || item.choices);
    const ans = item.ans || item.answer || '';
    const exp = item.explain || item.explanation || item.analysis || '';
    return { questionText: q, optionsJson: opts, answer: ans, explanation: exp };
  });
}

// ─── HTML 安全渲染 ────────────────────────────────────────────────────────────
function HtmlContent({ html, className = '', inline = false }: { html: string; className?: string; inline?: boolean }) {
  // inline 模式（選項文字）：直接 dangerouslySetInnerHTML 避免 Streamdown 的 block 包裝層
  if (inline) {
    const isHtml = /<[a-z][\s\S]*>/i.test(html);
    if (isHtml) return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
    return <span className={className}>{html}</span>;
  }
  // 含 HTML 標籤（表格、標題等）：使用 Streamdown 渲染
  const isHtml = /<[a-z][\s\S]*>/i.test(html);
  if (isHtml) {
    return <Streamdown className={className} controls={false}>{html}</Streamdown>;
  }
  // 純文字（含空格排版的表格）：保留空白和換行
  return <div className={`${className} whitespace-pre-wrap font-mono text-sm leading-relaxed`}>{html}</div>;
}

// ─── 選擇題練習設定元件 ─────────────────────────────────────────────────────────
interface QuizSettings {
  questionCount: number;
  randomOrder: boolean;
  shuffleOptions: boolean;
  timerMinutes: number;
}

function QuizSettingsScreen({
  totalCount,
  onStart,
  onClose,
}: {
  totalCount: number;
  onStart: (s: QuizSettings) => void;
  onClose: () => void;
}) {
  const [questionCount, setQuestionCount] = useState(0);
  const [countInput, setCountInput] = useState('');
  const [randomOrder, setRandomOrder] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(0);
  const effectiveCount = questionCount === 0 ? totalCount : Math.min(questionCount, totalCount);

  return (
    <div className="p-6 max-w-lg mx-auto">
      <div className="mb-5">
        <h2 className="text-xl font-bold text-foreground mb-1">練習設定</h2>
        <p className="text-sm text-muted-foreground">題庫共 {totalCount} 題</p>
      </div>
      <div className="space-y-4">
        {/* 出題數量 */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="font-medium text-sm text-foreground mb-3">出題數量</div>
          <div className="flex gap-2">
            <button
              className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                questionCount === 0 ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary'
              }`}
              onClick={() => { setQuestionCount(0); setCountInput(''); }}
            >全部 ({totalCount} 題)</button>
            <input
              type="number" min={1} max={totalCount}
              placeholder={`自訂 1–${totalCount}`}
              value={countInput}
              onChange={e => {
                setCountInput(e.target.value);
                const v = parseInt(e.target.value);
                setQuestionCount(!isNaN(v) && v > 0 ? v : 0);
              }}
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          {questionCount > 0 && <p className="text-xs text-muted-foreground mt-1.5">將出 {effectiveCount} 題</p>}
        </div>
        {/* 出題順序 */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="font-medium text-sm text-foreground mb-3">出題順序</div>
          <div className="flex gap-2">
            <button className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${!randomOrder ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary'}`} onClick={() => setRandomOrder(false)}>📊 依序出題</button>
            <button className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${randomOrder ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary'}`} onClick={() => setRandomOrder(true)}>🎲 隨機出題</button>
          </div>
        </div>
        {/* 選項順序 */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="font-medium text-sm text-foreground mb-3">選項順序</div>
          <div className="flex gap-2">
            <button className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${!shuffleOptions ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary'}`} onClick={() => setShuffleOptions(false)}>📊 保持原順序</button>
            <button className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${shuffleOptions ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary'}`} onClick={() => setShuffleOptions(true)}>🎲 隨機打亂</button>
          </div>
        </div>
        {/* 計時 */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="font-medium text-sm text-foreground mb-3">計時作答</div>
          <div className="flex gap-2 flex-wrap">
            {[0, 10, 20, 30, 45, 60].map(m => (
              <button key={m} className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${timerMinutes === m ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:border-primary'}`} onClick={() => setTimerMinutes(m)}>
                {m === 0 ? '不計時' : `${m} 分鐘`}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="flex gap-3 mt-6">
        <button className="flex-1 py-3 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-muted transition-colors" onClick={onClose}>返回題庫</button>
        <button className="flex-[2] py-3 rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:bg-primary/90 transition-colors" onClick={() => onStart({ questionCount: effectiveCount, randomOrder, shuffleOptions, timerMinutes })}>▶ 開始練習（{effectiveCount} 題）</button>
      </div>
    </div>
  );
}

// ─── 選擇題測驗元件 ──────────────────────────────────────────────────────────
function ChoiceQuizPlayer({
  questions,
  settings,
  onClose,
  onSaveWrong,
  onRemoveFromWrongBook,
}: {
  questions: BankQuestion[];
  settings: QuizSettings;
  onClose: () => void;
  onSaveWrong?: (wrongQuestions: BankQuestion[]) => void;
  onRemoveFromWrongBook?: (questionId: number) => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [wrongList, setWrongList] = useState<number[]>([]);
  // 計時器：剩餘秒數
  const totalSeconds = settings.timerMinutes * 60;
  const [timeLeft, setTimeLeft] = useState(totalSeconds);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 計時器效果
  useEffect(() => {
    if (settings.timerMinutes <= 0 || finished) return;
    timerRef.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) {
          clearInterval(timerRef.current!);
          setFinished(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const q = questions[currentIndex];

  // 打亂選項（依 settings.shuffleOptions）
  const shuffledOpts = useMemo(() => {
    if (!q?.optionsJson) return [];
    if (!settings.shuffleOptions) return q.optionsJson;
    return [...q.optionsJson].sort(() => Math.random() - 0.5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, settings.shuffleOptions, q?.id]);

  // 正確答案字母 → 對應 shuffledOpts 中的文字
  const correctOptText = useMemo(() => {
    if (!q?.optionsJson || !q.answer) return null;
    const origIdx = q.answer.trim().toUpperCase().charCodeAt(0) - 65;
    return q.optionsJson[origIdx] ?? null;
  }, [q]);

  const correctNewLabel = useMemo(() => {
    if (!correctOptText) return q?.answer ?? '';
    const idx = shuffledOpts.findIndex(o => o === correctOptText);
    return idx !== -1 ? String.fromCharCode(65 + idx) : (q?.answer ?? '');
  }, [shuffledOpts, correctOptText, q]);

  const isCorrect = (sel: string) => {
    const selText = shuffledOpts[sel.charCodeAt(0) - 65];
    return selText === correctOptText;
  };

  const handleSelect = (label: string) => {
    if (showResult) return;
    setSelected(label);
    setShowResult(true);
    if (isCorrect(label)) {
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
      setSelected(null);
      setShowResult(false);
    }
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setSelected(null);
    setShowResult(false);
    setScore(0);
    setFinished(false);
    setWrongList([]);
    setTimeLeft(totalSeconds);
    // 重新啟動計時器
    if (timerRef.current) clearInterval(timerRef.current);
    if (settings.timerMinutes > 0) {
      timerRef.current = setInterval(() => {
        setTimeLeft(t => {
          if (t <= 1) {
            clearInterval(timerRef.current!);
            setFinished(true);
            return 0;
          }
          return t - 1;
        });
      }, 1000);
    }
  };

  if (finished) {
    const wrongQuestions = wrongList.map(idx => questions[idx]);
    const pct = questions.length > 0 ? Math.round(score / questions.length * 100) : 0;
    const timeUsed = settings.timerMinutes > 0 ? totalSeconds - timeLeft : null;
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="text-center mb-6">
          <div className="text-5xl mb-3">{pct === 100 ? '🎉' : pct >= 60 ? '👍' : '📚'}</div>
          <h2 className="text-2xl font-bold text-foreground mb-1">練習完成！</h2>
          <p className="text-muted-foreground">答對 {score} / {questions.length} 題</p>
          <div className="mt-3 text-3xl font-bold text-primary">{pct}分</div>
          {timeUsed !== null && (
            <p className="text-xs text-muted-foreground mt-2">用時 {formatTime(timeUsed)}</p>
          )}
        </div>
        {wrongQuestions.length > 0 && (
          <div className="mb-5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-red-700 dark:text-red-300">答錯的題目（{wrongQuestions.length} 題）</h3>
              {onSaveWrong && (
                <button
                  className="text-xs px-3 py-1.5 rounded-lg bg-orange-500 text-white font-medium hover:bg-orange-600 transition-colors"
                  onClick={() => onSaveWrong(wrongQuestions)}
                >
                  📚 加入錯題本
                </button>
              )}
            </div>
            <div className="space-y-3">
              {wrongQuestions.map((wq, i) => {
                const origIdx = (wq.answer ?? '').trim().toUpperCase().charCodeAt(0) - 65;
                const correctText = wq.optionsJson?.[origIdx] ?? wq.answer ?? '';
                return (
                  <div key={i} className="text-sm">
                    <div className="font-medium text-red-800 dark:text-red-200 mb-1">第 {wq.seqNo} 題</div>
                    <HtmlContent html={wq.questionText} className="text-red-700 dark:text-red-300 text-xs mb-1" />
                    <div className="text-green-700 dark:text-green-300 text-xs">
                      ✅ 正確答案：{wq.answer}. <HtmlContent html={correctText} className="" inline />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div className="flex gap-3">
          <button className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors" onClick={handleRestart}>再做一次</button>
          <button className="flex-1 py-3 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-muted transition-colors" onClick={onClose}>返回題庫</button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* 進度列 */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>第 {currentIndex + 1} 題 / 共 {questions.length} 題</span>
        <div className="flex items-center gap-3">
          <span>答對 {score} 題</span>
          {settings.timerMinutes > 0 && (
            <span className={`text-xs font-mono font-bold px-2.5 py-1 rounded-lg border ${
              timeLeft <= 60 ? 'text-red-500 border-red-400 bg-red-50 dark:bg-red-950/30' : 'text-foreground border-border bg-card'
            }`}>⏱ {formatTime(timeLeft)}</span>
          )}
        </div>
      </div>
      <div className="w-full bg-muted rounded-full h-1.5">
        <div
          className="bg-primary h-1.5 rounded-full transition-all"
          style={{ width: `${((currentIndex) / questions.length) * 100}%` }}
        />
      </div>

      {/* 題目 */}
      <div className="bg-card border border-border rounded-xl p-4">
        <div className="text-xs text-muted-foreground mb-2">第 {q.seqNo} 題</div>
        <HtmlContent html={q.questionText} className="text-foreground text-sm leading-relaxed" />
      </div>

      {/* 選項 */}
      <div className="space-y-2">
        {shuffledOpts.map((opt, idx) => {
          const label = String.fromCharCode(65 + idx);
          let btnClass = 'w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors ';
          if (!showResult) {
            btnClass += 'border-border bg-card text-foreground hover:border-primary hover:bg-primary/5 cursor-pointer';
          } else if (label === correctNewLabel) {
            btnClass += 'border-green-500 bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300';
          } else if (label === selected) {
            btnClass += 'border-red-500 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300';
          } else {
            btnClass += 'border-border bg-card text-muted-foreground opacity-60';
          }
          return (
            <button key={idx} className={btnClass} onClick={() => handleSelect(label)}>
              <span className="font-semibold mr-2">{label}.</span>
              <HtmlContent html={opt} className="" inline />
            </button>
          );
        })}
      </div>

      {/* 解析 */}
      {showResult && (() => {
        return (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 text-sm">
            <div className="font-medium text-amber-700 dark:text-amber-300 mb-2">
              {selected && isCorrect(selected) ? '✅ 答對了！' : `❌ 答錯了，正確答案是 ${correctNewLabel}`}
            </div>
            {q.explanation && (
              <HtmlContent html={q.explanation} className="text-amber-600 dark:text-amber-400 leading-relaxed" />
            )}
            {/* 錯題本：我學會了按鈕 */}
            {onRemoveFromWrongBook && (
              <button
                className="mt-3 w-full py-2 rounded-lg bg-emerald-500 text-white text-xs font-medium hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1"
                onClick={() => onRemoveFromWrongBook(q.id)}
              >
                ✓ 我學會了，移出錯題本
              </button>
            )}
          </div>
        );
      })()}

      {/* 下一題 */}
      {showResult && (
        <button
          className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors"
          onClick={handleNext}
        >
          {currentIndex + 1 >= questions.length ? '查看結果' : '下一題 →'}
        </button>
      )}
    </div>
  );
}

// ─── 申論題複習元件 ──────────────────────────────────────────────────────────
// ─── 單題 AI 解析區塊 ──────────────────────────────────────────────────────────
function EssayQuestionAnalysis({ q }: { q: BankQuestion }) {
  const utils = trpc.useUtils();
  const { data: analysesData } = trpc.questionBanks.getEssayAnalyses.useQuery({ questionId: q.id });
  const analyses = (analysesData?.data as any[]) || [];
  const [activeTab, setActiveTab] = useState<number | null>(null);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [showSavePanel, setShowSavePanel] = useState(false);
  const [saveText, setSaveText] = useState('');
  const [saveProvider, setSaveProvider] = useState('grok');

  const saveMutation = trpc.questionBanks.saveEssayAnalysis.useMutation({
    onSuccess: (res) => {
      toast.success('解析已儲存！');
      utils.questionBanks.getEssayAnalyses.invalidate({ questionId: q.id });
      setShowSavePanel(false);
      setSaveText('');
      setActiveTab(res.id);
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteMutation = trpc.questionBanks.deleteEssayAnalysis.useMutation({
    onSuccess: () => {
      toast.success('解析已刪除');
      utils.questionBanks.getEssayAnalyses.invalidate({ questionId: q.id });
      setActiveTab(null);
    },
    onError: (e) => toast.error(e.message),
  });

  // Prompt 模式：精簡 or 詳細
  const [promptMode, setPromptMode] = useState<'brief' | 'detail'>('detail');

  // 組成 AI 解析 Prompt（題目 + 參考解答）
  const buildAnalysisPrompt = (mode: 'brief' | 'detail' = promptMode) => {
    const qText = q.questionText.replace(/<[^>]+>/g, '').trim();
    const aText = q.referenceAnswer ? q.referenceAnswer.replace(/<[^>]+>/g, '').trim() : '';
    if (mode === 'brief') {
      let prompt = `請精簡解析以下申論題，直接給出各小題答案與關鍵計算步驟，不需要長篇說明。\n\n【題目】\n${qText}`;
      if (aText) prompt += `\n\n【參考解答】\n${aText}`;
      prompt += `\n\n請用繁體中文，條列式精簡回答。`;
      return prompt;
    } else {
      let prompt = `請對以下申論題進行詳細解析，包含：解題思路、各小題計算過程、關鍵會計原則說明。\n\n【題目】\n${qText}`;
      if (aText) prompt += `\n\n【參考解答】\n${aText}`;
      prompt += `\n\n請用繁體中文，條理清晰地解析每個步驟。`;
      return prompt;
    }
  };

  const essayAIs = EXTERNAL_AIS.filter(ai => ['grok', 'claude', 'chatgpt'].includes(ai.key));
  const activeAnalysis = analyses.find((a: any) => a.id === activeTab);

  return (
    <div className="border-t border-border">
      {/* AI 解析標籤列 */}
      <div className="px-4 pt-3 pb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium text-muted-foreground">🤖 AI 解析：</span>
          {analyses.map((a: any) => (
            <button
              key={a.id}
              onClick={() => setActiveTab(activeTab === a.id ? null : a.id)}
              className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                activeTab === a.id
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'border-border text-muted-foreground hover:border-primary hover:text-primary'
              }`}
            >
              {a.aiLabel}
            </button>
          ))}
          <button
            onClick={() => { setShowAiPanel(!showAiPanel); setShowSavePanel(false); }}
            className="text-xs px-2.5 py-1 rounded-full border border-dashed border-primary/50 text-primary hover:bg-primary/10 transition-colors"
          >
            + 請 AI 解析
          </button>
          <button
            onClick={() => { setShowSavePanel(!showSavePanel); setShowAiPanel(false); }}
            className="text-xs px-2.5 py-1 rounded-full border border-dashed border-emerald-500/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
          >
            📋 貼入解析
          </button>
        </div>
      </div>

      {/* 請 AI 解析面板 */}
      {showAiPanel && (
        <div className="mx-4 mb-3 bg-muted/50 border border-border rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-medium text-foreground">⭐ 複製 Prompt 後，選擇 AI 開始解析</div>
            {/* 精簡/詳細切換 */}
            <div className="flex rounded-lg border border-border overflow-hidden text-[10px] font-medium">
              <button
                onClick={() => setPromptMode('brief')}
                className={`px-2.5 py-1 transition-colors ${
                  promptMode === 'brief' ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'
                }`}
              >精簡</button>
              <button
                onClick={() => setPromptMode('detail')}
                className={`px-2.5 py-1 transition-colors ${
                  promptMode === 'detail' ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'
                }`}
              >詳細</button>
            </div>
          </div>
          <div className="bg-background border border-border rounded-lg p-2 mb-2 max-h-24 overflow-y-auto">
            <pre className="text-[10px] text-muted-foreground whitespace-pre-wrap">{buildAnalysisPrompt()}</pre>
          </div>
          <div className="flex gap-2 mb-2">
            <button
              onClick={() => { navigator.clipboard.writeText(buildAnalysisPrompt()); toast.success('Prompt 已複製！'); }}
              className="flex-1 text-xs py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              📋 複製 Prompt
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {essayAIs.map(ai => (
              <button
                key={ai.key}
                onClick={() => {
                  const prompt = buildAnalysisPrompt();
                  navigator.clipboard.writeText(prompt);
                  // Grok 永遠用首頁開啟（避免 URL 過長 HTTP 431 錯誤）
                  const openUrl = ai.key === 'grok' ? ai.baseUrl : ai.url(prompt);
                  window.open(openUrl, '_blank');
                  if (ai.key === 'grok') {
                    toast.success('Prompt 已複製！請在 Grok 對話框貼上 📋', { duration: 3500 });
                  }
                }}
                className={`flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg font-medium text-white ${ai.color} ${ai.hoverColor} transition-colors`}
              >
                <svg viewBox="0 0 24 24" className="w-3 h-3 fill-current flex-shrink-0">
                  <path d={ai.icon} />
                </svg>
                {ai.label}
              </button>
            ))}
          </div>
          {/* Grok 說明 */}
          <div className="mt-2 text-[10px] text-muted-foreground space-y-0.5">
            <div>AI 解析完後，點「📋 貼入解析」儲存結果</div>
            <div className="text-amber-600 dark:text-amber-400">⚠️ Grok：點擊後會開啟首頁，請在對話框手動貼上已複製的 Prompt</div>
          </div>
        </div>
      )}

      {/* 貼入解析面板 */}
      {showSavePanel && (
        <div className="mx-4 mb-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3">
          <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300 mb-2">📋 貼入 AI 解析結果</div>
          <div className="mb-2">
            <label className="text-xs text-muted-foreground mb-1 block">選擇 AI</label>
            <div className="flex flex-wrap gap-1.5">
              {essayAIs.map(ai => (
                <button
                  key={ai.key}
                  onClick={() => setSaveProvider(ai.key)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    saveProvider === ai.key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border text-muted-foreground hover:border-primary'
                  }`}
                >
                  {ai.label}
                </button>
              ))}
              <button
                onClick={() => setSaveProvider('other')}
                className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                  saveProvider === 'other'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border text-muted-foreground hover:border-primary'
                }`}
              >
                其他
              </button>
            </div>
          </div>
          <textarea
            className="w-full h-32 bg-background border border-border rounded-lg p-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/40 mb-2"
            placeholder="貼入 AI 回傳的解析文字..."
            value={saveText}
            onChange={e => setSaveText(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              onClick={() => {
                if (!saveText.trim()) { toast.error('請貼入解析文字'); return; }
                const ai = EXTERNAL_AIS.find(a => a.key === saveProvider);
                saveMutation.mutate({
                  questionId: q.id,
                  aiProvider: saveProvider,
                  aiLabel: ai?.label || '其他 AI',
                  analysisText: saveText.trim(),
                });
              }}
              disabled={saveMutation.isPending}
              className="flex-1 text-xs py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              {saveMutation.isPending ? '儲存中...' : '✅ 儲存解析'}
            </button>
            <button
              onClick={() => { setShowSavePanel(false); setSaveText(''); }}
              className="text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* 顯示選中的解析內容 */}
      {activeAnalysis && (
        <div className="mx-4 mb-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">🤖 {activeAnalysis.aiLabel} 解析</div>
            <button
              onClick={() => { if (confirm('確定刪除此解析？')) deleteMutation.mutate({ id: activeAnalysis.id }); }}
              className="text-xs text-red-400 hover:text-red-600 transition-colors"
            >
              刪除
            </button>
          </div>
          <div className="essay-answer">
            <Streamdown className="text-amber-800 dark:text-amber-200 text-sm leading-relaxed" controls={false}>{activeAnalysis.analysisText}</Streamdown>
          </div>
        </div>
      )}
    </div>
  );
}

function EssayReviewPlayer({
  questions,
  onClose,
}: {
  questions: BankQuestion[];
  onClose: () => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const q = questions[currentIndex];
  const total = questions.length;

  // 切換題目時重置展開狀態
  const goTo = (idx: number) => {
    setCurrentIndex(idx);
    setShowAnswer(false);
  };

  if (!q) return null;

  return (
    <div className="flex flex-col h-full">
      {/* 頂部導航列 */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card sticky top-0 z-10">
        <button
          onClick={onClose}
          className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
        >
          ← 返回題庫
        </button>
        <div className="flex items-center gap-3">
          <button
            onClick={() => goTo(currentIndex - 1)}
            disabled={currentIndex === 0}
            className="w-8 h-8 rounded-full border border-border flex items-center justify-center text-sm disabled:opacity-30 hover:bg-muted transition-colors"
          >‹</button>
          <span className="text-sm font-medium text-foreground">
            第 <span className="text-primary font-bold">{currentIndex + 1}</span> 題
            <span className="text-muted-foreground text-xs ml-1">/ 共 {total} 題</span>
          </span>
          <button
            onClick={() => goTo(currentIndex + 1)}
            disabled={currentIndex === total - 1}
            className="w-8 h-8 rounded-full border border-border flex items-center justify-center text-sm disabled:opacity-30 hover:bg-muted transition-colors"
          >›</button>
        </div>
        <div className="text-xs text-muted-foreground">申論題</div>
      </div>

      {/* 題目內容 */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 max-w-3xl mx-auto space-y-4">
          {/* 題目區塊 */}
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="p-4 border-b border-border">
              <div className="text-xs text-muted-foreground mb-3">第 {q.seqNo} 題</div>
              <HtmlContent html={q.questionText} className="text-foreground text-sm leading-relaxed" />
            </div>

            {/* 參考解答區塊 */}
            <div className="p-3">
              <button
                className="text-sm text-primary hover:underline font-medium"
                onClick={() => setShowAnswer(s => !s)}
              >
                {showAnswer ? '▲ 收起解答' : '▼ 展開解答'}
              </button>
              {showAnswer && q.referenceAnswer && (
                <div className="mt-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-5">
                  <div className="text-xs font-semibold text-blue-700 dark:text-blue-300 mb-3 flex items-center gap-1.5">
                    <span className="w-1 h-3.5 bg-blue-400 rounded-full inline-block" />
                    參考解答
                  </div>
                  <div className="essay-answer prose max-w-none text-blue-800 dark:text-blue-200">
                    <HtmlContent html={q.referenceAnswer} className="text-blue-800 dark:text-blue-200 text-sm leading-loose" />
                  </div>
                </div>
              )}
            </div>

            {/* AI 解析區塊 */}
            <EssayQuestionAnalysis q={q} />
          </div>

          {/* 底部切題按鈕 */}
          <div className="flex items-center justify-between pt-2 pb-6">
            <button
              onClick={() => goTo(currentIndex - 1)}
              disabled={currentIndex === 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium disabled:opacity-30 hover:bg-muted transition-colors"
            >‹ 上一題</button>
            <span className="text-xs text-muted-foreground">{currentIndex + 1} / {total}</span>
            <button
              onClick={() => goTo(currentIndex + 1)}
              disabled={currentIndex === total - 1}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium disabled:opacity-30 hover:bg-muted transition-colors"
            >下一題 ›</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── 追加題目對話框 ──────────────────────────────────────────────────────────
function AppendQuestionsModal({
  bank,
  onClose,
  onSuccess,
}: {
  bank: QuestionBank;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const utils = trpc.useUtils();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [jsonInput, setJsonInput] = useState('');
  const [essayQ, setEssayQ] = useState('');
  const [essayA, setEssayA] = useState('');
  const [parseError, setParseError] = useState('');
  const [promptCopied, setPromptCopied] = useState(false);

  const genTokenMutation = trpc.questionBanks.generateExamImportToken.useMutation({
    onSuccess: (res) => {
      const token = res.token;
      const prompt = `【教育用途】這是台灣國家考試考古題的選擇題練習材料，用於學生自我學習。請仔細辨識截圖中的選擇題，並轉換成以下 JSON 格式供學習系統使用。

要求：
1. 每道題目包含：q（題目文字）、opts（選項陣列，每個選項含字母前綴如 "A. 選項內容"）、ans（正確答案字母，如 "A"）、explain（考古題解析說明，這是學習重點，若截圖中有解析內容則必須完整辨識並填入，否則填空字串）
2. 所有題目放在同一個 JSON 陣列中
3. 每道題目都必須加入 "_token": "${token}" 這個欄位
4. 若某道題目在截圖中不完整（題目文字或選項被截斷），請根據法學知識補全，並在 q 欄位開頭加上「⚠️【題目不完整，已補全】」標記
5. 只輸出 JSON，不要有其他說明文字

輸出格式範例：
[
  {
    "q": "題目文字",
    "opts": ["A. 選項一", "B. 選項二", "C. 選項三", "D. 選項四"],
    "ans": "A",
    "explain": "解析說明",
    "_token": "${token}"
  }
]`;
      navigator.clipboard.writeText(prompt).then(() => {
        setPromptCopied(true);
        toast.success('✅ AI 指引 Prompt 已複製！請貼給 ChatGPT / Claude + 截圖');
        setTimeout(() => setPromptCopied(false), 4000);
      }).catch(() => {
        toast.error('複製失敗，請手動複製');
      });
    },
    onError: (e) => toast.error('產生驗證碼失敗：' + e.message),
  });

  const appendMutation = trpc.questionBanks.appendQuestions.useMutation({
    onSuccess: (res) => {
      const skipMsg = res.skippedCount > 0 ? `（跳過 ${res.skippedCount} 題重複）` : '';
      toast.success(`已新增 ${res.addedCount} 題${skipMsg}，題庫共 ${res.newTotal} 題`);
      utils.questionBanks.list.invalidate();
      utils.questionBanks.getQuestions.invalidate({ bankId: bank.id });
      onSuccess();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmitChoice = () => {
    setParseError('');
    try {
      const rawParsed = JSON.parse(jsonInput.trim());
      if (!Array.isArray(rawParsed) || rawParsed.length === 0) throw new Error('JSON 必須是陣列');
      // 提取 _token（從第一題取）；管理者不需要驗證碼
      const importToken: string | undefined = rawParsed[0]?._token;
      if (!isAdmin && !importToken) {
        throw new Error('缺少驗證碼！請從「截圖問 AI」的「📝 測驗模式」取得 Prompt，再請 AI 回傳 JSON。');
      }
      const questions = parseChoiceJson(jsonInput.trim());
      if (questions.length === 0) throw new Error('未解析到任何題目');
      // 管理者不帶 importToken，後端也已跳過驗證
      appendMutation.mutate({ bankId: bank.id, questions, importToken: isAdmin ? undefined : importToken, bookId: 0 });
    } catch (e: any) {
      setParseError(e.message || 'JSON 格式錯誤');
    }
  };

  const handleSubmitEssay = () => {
    if (!essayQ.trim()) { toast.error('請輸入題目'); return; }
    appendMutation.mutate({
      bankId: bank.id,
      questions: [{ questionText: essayQ.trim(), referenceAnswer: essayA.trim() || undefined }],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-background border border-border rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h3 className="font-semibold text-foreground">加入題目</h3>
            <p className="text-xs text-muted-foreground mt-0.5">題庫：{bank.title}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-xl leading-none">×</button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {bank.questionType === 'choice' ? (
            <>
              <div className="text-sm text-muted-foreground bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                <p className="font-medium text-blue-700 dark:text-blue-300 mb-1">📋 選擇題 JSON 格式</p>
                <p className="text-xs mb-2">貼入 AI 回傳的 JSON 陣列，每題包含 question（題目）、options（選項）、answer（答案）、explanation（解析）</p>
                <div className="text-xs text-blue-600 dark:text-blue-400 space-y-1 border-t border-blue-200 dark:border-blue-700 pt-2">
                  <p className="font-medium">💡 操作步驟：</p>
                  <p>1️⃣ 在「智能書本」截圖或框選書本內容，點「出題」模式複製 Prompt</p>
                  <p>2️⃣ 建議依序嘗試：<span className="font-medium">Google AI → ChatGPT → Claude → Gemini</span>（免費額度較多）</p>
                  <p>3️⃣ 複製 AI 回傳的 JSON，貼入下方框內</p>
                  <p>4️⃣ 點「解析並加入題庫」完成！</p>
                </div>
                <button
                  onClick={() => genTokenMutation.mutate()}
                  disabled={genTokenMutation.isPending}
                  className="mt-2 w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {genTokenMutation.isPending ? (
                    <>⏳ 產生中...</>
                  ) : promptCopied ? (
                    <>✅ Prompt 已複製！請貼給 AI + 截圖</>
                  ) : (
                    <>📋 複製 AI 指引 Prompt（從書本截圖或框選文字後使用）</>
                  )}
                </button>
              </div>
              <textarea
                className="w-full h-52 bg-muted border border-border rounded-xl p-3 text-sm font-mono resize-none focus:outline-none focus:ring-2 focus:ring-primary/40"
                placeholder={'[\n  {\n    "question_number": 1,\n    "question": "題目內容",\n    "options": {"A": "選項一", "B": "選項二", "C": "選項三", "D": "選項四"},\n    "answer": "A",\n    "explanation": "解析",\n    "source_page": 1\n  }\n]'}
                value={jsonInput}
                onChange={e => setJsonInput(e.target.value)}
              />
              {parseError && <p className="text-red-500 text-xs">{parseError}</p>}
              <button
                className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 disabled:opacity-50 transition-colors"
                onClick={handleSubmitChoice}
                disabled={!jsonInput.trim() || appendMutation.isPending}
              >
                {appendMutation.isPending ? '新增中...' : '✅ 解析並加入題庫'}
              </button>
            </>
          ) : (
            <>
              <div className="text-sm text-muted-foreground bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-lg p-3">
                <p className="font-medium text-purple-700 dark:text-purple-300 mb-1">📝 申論題輸入</p>
                <p className="text-xs">題目與解答均支援 HTML 格式（可含表格、粗體等）</p>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">題目 <span className="text-red-500">*</span></label>
                <div className="text-xs text-muted-foreground mb-1.5">💡 截圖題目區選「📝 申論題（辨識文字）」模式，AI 回傳文字後複製貼入此處（可繼續編輯）</div>
                <textarea
                  className="w-full h-32 bg-muted border border-border rounded-xl p-3 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/40"
                  placeholder="貼入 AI 辨識的題目文字（支援 HTML 格式）"
                  value={essayQ}
                  onChange={e => setEssayQ(e.target.value)}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">參考解答</label>
                <div className="text-xs text-muted-foreground mb-1.5">💡 截圖解答區選「📝 申論題（辨識文字）」模式，AI 回傳文字後複製貼入此處（可繼續編輯）</div>
                <textarea
                  className="w-full h-32 bg-muted border border-border rounded-xl p-3 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/40"
                  placeholder="貼入 AI 辨識的解答文字（支援 HTML 格式）"
                  value={essayA}
                  onChange={e => setEssayA(e.target.value)}
                />
              </div>
              <button
                className="w-full py-3 rounded-xl bg-purple-600 text-white font-medium text-sm hover:bg-purple-700 disabled:opacity-50 transition-colors"
                onClick={handleSubmitEssay}
                disabled={!essayQ.trim() || appendMutation.isPending}
              >
                {appendMutation.isPending ? '新增中...' : '✅ 加入題庫'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── 建立題庫對話框 ──────────────────────────────────────────────────────────
function CreateBankModal({
  onClose,
  onSuccess,
  bookId,
}: {
  onClose: () => void;
  onSuccess: (bank: QuestionBank) => void;
  bookId?: number;
}) {
  const utils = trpc.useUtils();
  const [step, setStep] = useState<'type' | 'form'>('form');
  const [questionType, setQuestionType] = useState<'choice' | 'essay'>('choice');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const createMutation = trpc.questionBanks.create.useMutation({
    onSuccess: (res) => {
      toast.success('題庫建立成功！');
      utils.questionBanks.list.invalidate();
      onSuccess(res.data as QuestionBank);
    },
    onError: (e) => toast.error(e.message),
  });

  // 類型選擇步驟暫時移除，直接建立選擇題題庫

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-background border border-border rounded-2xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h3 className="font-semibold text-foreground">☑️ 新增選擇題題庫</h3>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-xl leading-none">×</button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">
              題庫標題 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              className="w-full bg-muted border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              placeholder="例：中會114年解題全攻略 選擇題"
              value={title}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && title.trim() && createMutation.mutate({ title: title.trim(), questionType, description: description.trim() || undefined, bookId })}
            />
          </div>
          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">說明（選填）</label>
            <input
              type="text"
              className="w-full bg-muted border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              placeholder="例：第一章到第五章"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
          <button
            className={`w-full py-3 rounded-xl font-medium text-sm disabled:opacity-50 transition-colors ${
              questionType === 'choice'
                ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                : 'bg-purple-600 text-white hover:bg-purple-700'
            }`}
            onClick={() => createMutation.mutate({ title: title.trim(), questionType, description: description.trim() || undefined, bookId })}
            disabled={!title.trim() || createMutation.isPending}
          >
            {createMutation.isPending ? '建立中...' : '✅ 建立題庫'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── 主元件 ─────────────────────────────────────────────────────────────────
// ─── 系統題庫練習介面（包裝 questionBankCenter 的題目） ─────────────────────────
function SystemBankPracticeView({
  bankSetId,
  bankTitle,
  settings,
  onClose,
}: {
  bankSetId: number;
  bankTitle: string;
  settings: QuizSettings;
  onClose: () => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongIds, setWrongIds] = useState<number[]>([]);
  const [wrongQsList, setWrongQsList] = useState<Array<{ questionText: string; optionsJson: string[]; answer: string; explanation?: string }>>([]); // 答錯題目完整資料
  const [finished, setFinished] = useState(false);
  const submitMutation = trpc.questionBankCenter.submitAnswer.useMutation();
  const saveToWrongBookMutation = trpc.questionBanks.saveToWrongBook.useMutation({
    onSuccess: (res) => {
      if (res.addedCount > 0) toast.success(`已將 ${res.addedCount} 題加入「${res.bankTitle}」`);
      else toast.info('錯題已在錯題本中，無需重複加入');
    },
    onError: (e) => toast.error(e.message),
  });

  const { data: questions, isLoading } = trpc.questionBankCenter.getLinkedSets.useQuery(
    { bankSetId, limit: 999 },
    { staleTime: 60000 }
  );

  // 根據設定處理題目清單 — 等資料載入完成後才固定順序
  const [finalQs, setFinalQs] = useState<typeof questions extends (infer T)[] ? T[] : any[]>([]);
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (!isLoading && questions && questions.length > 0 && !initialized) {
      let list = [...questions];
      if (settings.randomOrder) {
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
      }
      if (settings.questionCount > 0 && settings.questionCount < list.length) {
        list = list.slice(0, settings.questionCount);
      }
      setFinalQs(list);
      setInitialized(true);
    }
  }, [isLoading, questions, initialized, settings.randomOrder, settings.questionCount]);
  const q = finalQs[currentIndex];

  const handleSelect = (idx: number) => {
    if (selected !== null) return;
    setSelected(idx);
    setShowResult(true);
    const isCorrect = idx === q.shuffledCorrectIndex;
    if (isCorrect) setCorrectCount(c => c + 1);
    else {
      setWrongIds(w => [...w, q.id]);
      // 記錄答錯題目完整資料，供結果頁加入錯題本
      const correctLetter = ['A','B','C','D'][q.shuffledCorrectIndex] || '';
      setWrongQsList(w => [...w, {
        questionText: q.question,
        optionsJson: q.shuffledOptions,
        answer: correctLetter,
        explanation: q.explanation || undefined,
      }]);
    }
    submitMutation.mutate({
      questionId: q.id,
      shuffledOptions: q.shuffledOptions,
      shuffledCorrectIndex: q.shuffledCorrectIndex,
      userAnswer: idx,
    });
  };

  const handleNext = () => {
    if (currentIndex + 1 >= finalQs.length) {
      setFinished(true);
    } else {
      setCurrentIndex(i => i + 1);
      setSelected(null);
      setShowResult(false);
    }
  };

  if (isLoading || (!initialized && !isLoading && questions && questions.length > 0)) return (
    <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">載入題目中...</div>
  );
  if (finalQs.length === 0) return (
    <div className="p-6 text-center">
      <div className="text-4xl mb-3">📭</div>
      <p className="text-muted-foreground text-sm">此題庫目前沒有可練習的選擇題</p>
      <button onClick={onClose} className="mt-4 px-4 py-2 rounded-xl bg-muted text-sm">返回</button>
    </div>
  );

  if (finished) return (
    <div className="p-6 text-center max-w-md mx-auto">
      <div className="text-5xl mb-4">🎉</div>
      <h3 className="text-xl font-bold text-foreground mb-2">練習完成！</h3>
      <p className="text-muted-foreground text-sm mb-6">
        共 {finalQs.length} 題，答對 <span className="text-green-600 font-bold">{correctCount}</span> 題，
        正確率 <span className="text-primary font-bold">{Math.round(correctCount / finalQs.length * 100)}%</span>
      </p>
      <div className="flex flex-col gap-3 items-center">
        {wrongQsList.length > 0 && (
          <button
            onClick={() => saveToWrongBookMutation.mutate({
              bookId: bankSetId,
              source: 'exam',
              bankSetTitle: bankTitle,
              questions: wrongQsList,
            })}
            disabled={saveToWrongBookMutation.isPending}
            className="w-full max-w-xs px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {saveToWrongBookMutation.isPending ? '儲存中...' : `📚 加入錯題本（${wrongQsList.length} 題）`}
          </button>
        )}
        <div className="flex gap-3 justify-center">
          <button onClick={() => { setCurrentIndex(0); setSelected(null); setShowResult(false); setCorrectCount(0); setWrongIds([]); setWrongQsList([]); setFinished(false); }}
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium">再做一次</button>
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-muted text-sm">返回列表</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="overflow-y-auto h-full">
    <div className="p-4 max-w-3xl mx-auto">
      {/* 標題列 */}
      <div className="flex items-center gap-3 mb-4">
        <button onClick={onClose} className="text-sm text-muted-foreground hover:text-foreground">← 返回</button>
        <span className="text-sm font-medium text-foreground flex-1 truncate">{bankTitle}</span>
        <span className="text-xs text-muted-foreground">{currentIndex + 1} / {finalQs.length}</span>
      </div>
      {/* 進度條 */}
      <div className="w-full bg-muted rounded-full h-1.5 mb-5">
        <div className="bg-primary h-1.5 rounded-full transition-all" style={{ width: `${(currentIndex / finalQs.length) * 100}%` }} />
      </div>
      {/* 題目 */}
      <div className="bg-card border border-border rounded-xl p-5 mb-4">
        <div className="text-xs text-muted-foreground mb-2">{q.sourceLabel || `第 ${q.questionNo} 題`}</div>
        <p className="text-foreground text-sm leading-relaxed whitespace-pre-wrap">{q.question}</p>
      </div>
      {/* 選項 */}
      <div className="space-y-2 mb-4">
        {q.shuffledOptions.map((opt, i) => {
          const isCorrect = i === q.shuffledCorrectIndex;
          const isSelected = selected === i;
          let cls = 'w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors ';
          if (!showResult) cls += 'border-border hover:bg-muted/50 text-foreground';
          else if (isCorrect) cls += 'border-green-500 bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300 font-medium';
          else if (isSelected) cls += 'border-red-400 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400';
          else cls += 'border-border text-muted-foreground';
          // 移除選項中已有的字母前綴（如 "A. " "B."）
          const cleanOpt = opt.replace(/^[A-Ha-h][.\uff0e、]\s*/, '');
          return (
            <button key={i} className={cls} onClick={() => handleSelect(i)}>
              <span className="font-medium mr-2">{['A','B','C','D'][i]}.</span>{cleanOpt}
            </button>
          );
        })}
      </div>
      {/* 解析 + 下一題 */}
      {showResult && (
        <div className="space-y-3">
          {q.explanation && (
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-4">
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-300 mb-1">💡 解析</p>
              <p className="text-sm text-blue-800 dark:text-blue-200 whitespace-pre-wrap">{q.explanation}</p>
            </div>
          )}
          <button onClick={handleNext}
            className="w-full py-3 rounded-xl bg-primary text-primary-foreground text-sm font-medium">
            {currentIndex + 1 >= finalQs.length ? '查看結果' : '下一題 →'}
          </button>
        </div>
      )}
    </div>
    </div>
  );
}

export function MyQuestionBankTab({ bookId, source }: { bookId?: number; source?: string }) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.questionBanks.list.useQuery(
    (bookId || source) ? { ...(bookId ? { bookId } : {}), ...(source ? { source } : {}) } : undefined
  );
  const deleteMutation = trpc.questionBanks.delete.useMutation({
    onSuccess: () => { toast.success('題庫已刪除'); utils.questionBanks.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const saveToWrongBookMutation = trpc.questionBanks.saveToWrongBook.useMutation({
    onSuccess: (res) => {
      toast.success(`已將 ${res.addedCount} 題加入「錯題本」`);
      utils.questionBanks.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  // 系統題庫（後台管理者發布的）
  const systemBankInput = bookId ? { bookId } : undefined;
  const { data: systemSetsData } = trpc.questionBankCenter.listPublishedSets.useQuery(systemBankInput);
  const systemSets = systemSetsData || [];
  const [playingSystemSet, setPlayingSystemSet] = useState<{ id: number; title: string } | null>(null);
  const [systemSetSettings, setSystemSetSettings] = useState<{ id: number; title: string; totalCount: number } | null>(null);
  const [pendingSystemSettings, setPendingSystemSettings] = useState<QuizSettings | null>(null);

  // 系統題庫搜尋條件
  const [sysKeyword, setSysKeyword] = useState('');
  const [sysYear, setSysYear] = useState('');
  const [sysSubject, setSysSubject] = useState('');

  // 過濾後的系統題庫
  const filteredSystemSets = systemSets.filter((set: any) => {
    if (sysKeyword && !set.title.toLowerCase().includes(sysKeyword.toLowerCase())) return false;
    if (sysYear && String(set.examYear) !== sysYear) return false;
    if (sysSubject && set.subject !== sysSubject) return false;
    return true;
  });

  // 取得所有可用年度和科目選項
  const sysYearOptions = Array.from(new Set(systemSets.map((s: any) => s.examYear).filter(Boolean))).sort((a: any, b: any) => b - a);
  const sysSubjectOptions = Array.from(new Set(systemSets.map((s: any) => s.subject).filter(Boolean))).sort();

  const [showCreate, setShowCreate] = useState(false);
  const [appendBank, setAppendBank] = useState<QuestionBank | null>(null);
  const [playingBank, setPlayingBank] = useState<QuestionBank | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showCombined, setShowCombined] = useState(false); // 綜合練習模式

  const allBanks: QuestionBank[] = (data?.data as any[]) || [];
  // 「我的題庫」只顯示非 exam source 的題庫（exam source 的錯題本顯示在系統題庫旁邊）
  const banks: QuestionBank[] = allBanks.filter((b: any) => (b as any).source !== 'exam');
  // 系統題庫的錯題本（source='exam'），以 title 對應系統題庫
  const examWrongBooks: QuestionBank[] = allBanks.filter((b: any) => (b as any).source === 'exam');
  const choiceBanks = banks.filter(b => b.questionType === 'choice');

  // 綜合練習：取得指定來源的所有選擇題題庫的題目（用 bookId 或 source 限制範圍）
  const { data: allQData, isLoading: allQLoading } = trpc.questionBanks.getAllChoiceQuestions.useQuery(
    (bookId || source) ? { ...(bookId ? { bookId } : {}), ...(source ? { source } : {}) } : undefined,
    { enabled: showCombined }
  );
  const allChoiceQuestions: BankQuestion[] = (allQData?.data as any[]) || [];

  // 綜合練習介面
  if (showCombined) {
    const combinedBank: QuestionBank = {
      id: -1,
      title: '🎯 綜合練習',
      questionType: 'choice',
      questionCount: allChoiceQuestions.length,
      createdAt: '',
    };
    return allQLoading ? (
      <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">載入所有題目中...</div>
    ) : (
      <PlayingView
        bank={combinedBank}
        preloadedQuestions={allChoiceQuestions}
        onClose={() => setShowCombined(false)}
        onAppend={() => {}}
        onSaveWrong={(wrongQs) => saveToWrongBookMutation.mutate({
          bookId: bookId ?? 0,
          questions: wrongQs.map(q => ({
            questionText: q.questionText,
            optionsJson: q.optionsJson ?? undefined,
            answer: q.answer ?? undefined,
            explanation: q.explanation ?? undefined,
          })),
        })}
      />
    );
  }

  // 系統題庫：練習設定畫面
  if (systemSetSettings) {
    return (
      <QuizSettingsScreen
        totalCount={systemSetSettings.totalCount}
        onStart={(s) => {
          setPlayingSystemSet({ id: systemSetSettings.id, title: systemSetSettings.title });
          setSystemSetSettings(null);
          // 將設定存入 ref 供 SystemBankPracticeView 使用
          setPendingSystemSettings(s);
        }}
        onClose={() => setSystemSetSettings(null)}
      />
    );
  }

  // 系統題庫練習介面
  if (playingSystemSet) {
    return (
      <SystemBankPracticeView
        bankSetId={playingSystemSet.id}
        bankTitle={playingSystemSet.title}
        settings={pendingSystemSettings || { questionCount: 0, randomOrder: false, shuffleOptions: false, timerMinutes: 0 }}
        onClose={() => { setPlayingSystemSet(null); setPendingSystemSettings(null); }}
      />
    );
  }

  // ─── 测驗/復習介面 ───────────────────────────────────────────────────────────────────
  if (playingBank) {
    // 錯題本本身不提供「加入錯題本」功能（避免循環新增）
    // 包含「錯題本」字樣的題庫（如「地方政府特考三等-法制 錯題本」）也不提供
    const isWrongBook = playingBank.title.includes('錯題本');
    return (
      <PlayingView
        bank={playingBank}
        onClose={() => setPlayingBank(null)}
        onAppend={() => setAppendBank(playingBank)}
        onSaveWrong={isWrongBook ? undefined : (wrongQs) => saveToWrongBookMutation.mutate({
          bookId: playingBank.id,
          questions: wrongQs.map(q => ({
            questionText: q.questionText,
            optionsJson: q.optionsJson ?? undefined,
            answer: q.answer ?? undefined,
            explanation: q.explanation ?? undefined,
          })),
        })}
      />
    );
  }

  return (
    <div className="p-4 max-w-4xl mx-auto overflow-y-auto h-full">

      {/* 系統題庫區塊（後台管理者發布） */}
      {systemSets.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-base font-bold text-foreground">🏢 系統題庫</span>
            <span className="text-xs bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium">
              管理者提供
            </span>
          </div>

          {/* 搜尋列 */}
          <div className="flex flex-wrap gap-2 mb-3">
            <input
              type="text"
              placeholder="搜尋題庫名稱..."
              value={sysKeyword}
              onChange={e => setSysKeyword(e.target.value)}
              className="flex-1 min-w-[140px] px-3 py-1.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <select
              value={sysYear}
              onChange={e => setSysYear(e.target.value)}
              className="px-3 py-1.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="">全部年度</option>
              {(sysYearOptions as any[]).map((y: any) => (
                <option key={y} value={String(y)}>{y} 年</option>
              ))}
            </select>
            <select
              value={sysSubject}
              onChange={e => setSysSubject(e.target.value)}
              className="px-3 py-1.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="">全部科目</option>
              {(sysSubjectOptions as any[]).map((s: any) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            {(sysKeyword || sysYear || sysSubject) && (
              <button
                onClick={() => { setSysKeyword(''); setSysYear(''); setSysSubject(''); }}
                className="px-3 py-1.5 text-xs rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors"
              >清除篩選</button>
            )}
          </div>

          <div className="space-y-2">
            {filteredSystemSets.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">沒有符合條件的題庫</p>
            ) : (
              filteredSystemSets.map((set: any) => {
                // 找對應的錯題本（title = '{set.title} 錯題本'）
                const wrongBook = examWrongBooks.find((b: any) => b.title === `${set.title} 錯題本`);
                return (
                  <div key={set.id} className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{set.title}</p>
                        <div className="flex items-center flex-wrap gap-1.5 mt-1">
                          {set.subject && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                              {set.subject}
                            </span>
                          )}
                          {set.examYear && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                              {set.examYear} 年
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground">{set.questionCount} 題</span>
                          <span className="text-xs bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 px-1.5 py-0.5 rounded-full font-medium">選擇題</span>
                        </div>
                      </div>
                      <button
                        onClick={() => setSystemSetSettings({ id: set.id, title: set.title, totalCount: set.questionCount })}
                        disabled={set.questionCount === 0}
                        className="ml-3 flex-shrink-0 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        {set.questionCount === 0 ? '尚無題目' : '開始練習'}
                      </button>
                    </div>
                    {/* 對應的錯題本入口 */}
                    {wrongBook && (
                      <div className="border-t border-blue-200 dark:border-blue-800 bg-red-50 dark:bg-red-950/20 px-4 py-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm">📚</span>
                          <span className="text-xs font-medium text-red-700 dark:text-red-400">錯題本</span>
                          <span className="text-xs text-muted-foreground">{wrongBook.questionCount} 題</span>
                        </div>
                        <button
                          onClick={() => setPlayingBank(wrongBook)}
                          className="px-3 py-1 rounded-lg bg-red-500 text-white text-xs font-medium hover:bg-red-600 transition-colors"
                        >
                          練習錯題
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 分隔線 + 我的題庫標題列 */}
      <div className="flex items-center gap-3 mb-5">
        <div className="flex-1 h-px bg-border" />
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground font-medium">🗂 我的題庫</span>
          {banks.length > 0 && (
            <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">{banks.length} 個</span>
          )}
        </div>
        <div className="flex-1 h-px bg-border" />
      </div>
      {/* 按鈕列 */}
      <div className="flex items-center justify-end gap-2 mb-5">
        {choiceBanks.length >= 2 && (
          <button
            className="flex items-center gap-1.5 bg-amber-500 text-white text-sm font-medium px-4 py-2 rounded-xl hover:bg-amber-600 transition-colors"
            onClick={() => setShowCombined(true)}
          >
            🎯 綜合練習
          </button>
        )}
        <button
          className="flex items-center gap-1.5 bg-primary text-primary-foreground text-sm font-medium px-4 py-2 rounded-xl hover:bg-primary/90 transition-colors"
          onClick={() => setShowCreate(true)}
        >
          + 新增題庫
        </button>
      </div>

      {/* 空狀態 */}
      {!isLoading && banks.length === 0 && (
        <div className="text-center py-16">
          <div className="text-6xl mb-4">🗂</div>
          <h3 className="text-lg font-semibold text-foreground mb-2">尚未建立任何題庫</h3>
          <p className="text-muted-foreground text-sm mb-6 max-w-sm mx-auto">
            點「新增題庫」建立大標題，再持續追加題目累積練習！
          </p>
              <div className="bg-muted/50 rounded-xl p-5 text-left max-w-md mx-auto">
            <p className="text-sm font-semibold text-foreground mb-3">📖 建庫步驟：</p>
            <ol className="text-sm text-muted-foreground space-y-2">
              <li>1. 在「智能書本」中開啟書本，截圖或框選書本內容頁面</li>
              <li>2. 點「截圖問 AI」→ 選「出題」模式，複製 Prompt</li>
              <li>3. 建議依序嘗試：<span className="font-medium text-foreground">Google AI → ChatGPT → Claude → Gemini</span>（免費額度較多）</li>
              <li>4. 點「加入題目」→ 貼入 AI 回傳的 JSON 累積題目</li>
              <li>5. 點「開始練習」互動測驗！</li>
            </ol>
          </div>
        </div>
      )}

      {/* 題庫列表 */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-20 bg-muted rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {/* 錯題本置頂，其餘依原順序 */}
          {[...banks].sort((a, b) => {
            if (a.title === '錯題本') return -1;
            if (b.title === '錯題本') return 1;
            return 0;
          }).map(bank => (
            <BankCard
              key={bank.id}
              bank={bank}
              expanded={expandedId === bank.id}
              onToggleExpand={() => setExpandedId(expandedId === bank.id ? null : bank.id)}
              onPlay={() => setPlayingBank(bank)}
              onAppend={() => setAppendBank(bank)}
              onDelete={() => {
                if (confirm(`確定刪除「${bank.title}」及其所有題目？`)) {
                  deleteMutation.mutate({ id: bank.id });
                }
              }}
            />
          ))}
        </div>
      )}

      {/* 建立題庫 Modal */}
      {showCreate && (
        <CreateBankModal
          onClose={() => setShowCreate(false)}
          onSuccess={(bank) => {
            setShowCreate(false);
            // 建立後立即開啟追加題目
            setAppendBank(bank);
          }}
          bookId={bookId}
        />
      )}

      {/* 追加題目 Modal */}
      {appendBank && (
        <AppendQuestionsModal
          bank={appendBank}
          onClose={() => setAppendBank(null)}
          onSuccess={() => setAppendBank(null)}
        />
      )}
    </div>
  );
}

// ─── 題庫卡片 ────────────────────────────────────────────────────────────────
function BankCard({
  bank,
  expanded,
  onToggleExpand,
  onPlay,
  onAppend,
  onDelete,
}: {
  bank: QuestionBank;
  expanded: boolean;
  onToggleExpand: () => void;
  onPlay: () => void;
  onAppend: () => void;
  onDelete: () => void;
}) {
  const utils = trpc.useUtils();
  // 判斷是否為錯題本（用 title 比對）
  const isWrongBook = bank.title === '錯題本';
  // 標題編輯狀態
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState(bank.title);
  const renameMutation = trpc.questionBanks.updateBankTitle.useMutation({
    onSuccess: () => {
      toast.success('題庫名稱已更新');
      utils.questionBanks.list.invalidate();
      setEditingTitle(false);
    },
    onError: (e) => toast.error(e.message),
  });
  const saveTitle = () => {
    const trimmed = titleInput.trim();
    if (!trimmed || trimmed === bank.title) { setEditingTitle(false); return; }
    renameMutation.mutate({ bankId: bank.id, title: trimmed });
  };
  const { data: qData } = trpc.questionBanks.getQuestions.useQuery(
    { bankId: bank.id },
    { enabled: expanded }
  );
  const questions: BankQuestion[] = (qData?.data as any[]) || [];
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const deleteOneMutation = trpc.questionBanks.deleteQuestion.useMutation({
    onSuccess: () => {
      utils.questionBanks.getQuestions.invalidate({ bankId: bank.id });
      utils.questionBanks.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteManyMutation = trpc.questionBanks.deleteQuestions.useMutation({
    onSuccess: (res) => {
      toast.success(`已刪除 ${res.deleted} 題`);
      setSelected(new Set());
      utils.questionBanks.getQuestions.invalidate({ bankId: bank.id });
      utils.questionBanks.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const allSelected = questions.length > 0 && selected.size === questions.length;
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(questions.map(q => q.id)));
  const toggleOne = (id: number) => setSelected(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  // 編輯題目
  const [editingQ, setEditingQ] = useState<BankQuestion | null>(null);
  const [editText, setEditText] = useState('');
  const [editOpts, setEditOpts] = useState<string[]>([]);
  const [editAnswer, setEditAnswer] = useState('');
  const [editExplain, setEditExplain] = useState('');
  const [editRefAnswer, setEditRefAnswer] = useState('');
  const updateMutation = trpc.questionBanks.updateQuestion.useMutation({
    onSuccess: () => {
      toast.success('題目已更新');
      setEditingQ(null);
      utils.questionBanks.getQuestions.invalidate({ bankId: bank.id });
    },
    onError: (e) => toast.error(e.message),
  });
  const openEdit = (q: BankQuestion) => {
    setEditingQ(q);
    setEditText(q.questionText);
    setEditOpts(q.optionsJson ? [...q.optionsJson] : []);
    setEditAnswer(q.answer || '');
    setEditExplain(q.explanation || '');
    setEditRefAnswer(q.referenceAnswer || '');
  };
  const saveEdit = () => {
    if (!editingQ) return;
    updateMutation.mutate({
      questionId: editingQ.id,
      questionText: editText,
      optionsJson: editOpts.length > 0 ? editOpts : null,
      answer: editAnswer || null,
      explanation: editExplain || null,
      referenceAnswer: editRefAnswer || null,
    });
  };

  return (
    <div className={`group border rounded-xl overflow-hidden ${
      isWrongBook
        ? 'bg-orange-50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-800/50'
        : 'bg-card border-border'
    }`}>
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
              isWrongBook
                ? 'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300'
                : 'bg-muted text-muted-foreground'
            }`}>
              {bank.questionType === 'choice' ? '☑️ 選擇題' : '📝 申論題'}
            </span>
            {/* 題庫名稱：點擊可編輯（錯題本不可改名） */}
            {editingTitle && !isWrongBook ? (
              <input
                autoFocus
                className="font-medium text-sm border border-primary rounded px-1.5 py-0.5 bg-background text-foreground outline-none w-40"
                value={titleInput}
                onChange={e => setTitleInput(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={e => { if (e.key === 'Enter') saveTitle(); if (e.key === 'Escape') setEditingTitle(false); }}
              />
            ) : (
              <span
                className={`font-medium text-foreground text-sm truncate ${
                  isWrongBook ? '' : 'cursor-pointer hover:text-primary transition-colors group-hover:underline'
                }`}
                title={isWrongBook ? undefined : '點擊編輯名稱'}
                onClick={() => { if (!isWrongBook) { setTitleInput(bank.title); setEditingTitle(true); } }}
              >
                {bank.title}
                {!isWrongBook && <span className="ml-1 text-muted-foreground opacity-0 group-hover:opacity-100 text-xs">✏️</span>}
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {bank.questionCount} 題 · {bank.createdAt?.slice(0, 10)}
            {bank.description && ` · ${bank.description}`}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            className="text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
            onClick={onToggleExpand}
          >
            {expanded ? '▲ 收起' : '▼ 預覽'}
          </button>
          {!isWrongBook && (
          <button
            className="text-xs px-3 py-1.5 rounded-lg border border-emerald-400 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
            onClick={onAppend}
          >
            + 加入題目
          </button>
          )}
          <button
            className="text-xs px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium"
            onClick={onPlay}
            disabled={bank.questionCount === 0}
          >
            {bank.questionType === 'essay' ? '📖 查看題目' : '▶ 開始練習'}
          </button>
          {!isWrongBook && (
          <button
            className="text-muted-foreground hover:text-red-500 transition-colors p-1"
            onClick={onDelete}
            title="刪除題庫"
          >
            🗑
          </button>
          )}
        </div>
      </div>

      {/* 展開預覽 */}
      {expanded && (
        <div className="border-t border-border bg-muted/30 px-4 py-3">
          {questions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              {isWrongBook ? '尚無錯題，繼續努力！' : '尚無題目，點「+ 加入題目」開始累積'}
            </p>
          ) : (
            <>
              {/* 批次工具列 */}
              <div className="flex items-center gap-2 mb-2">
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="w-3.5 h-3.5 rounded"
                  />
                  全選
                </label>
                {selected.size > 0 && (
                  <button
                    className="text-xs px-2.5 py-1 rounded-lg bg-red-500 text-white hover:bg-red-600 transition-colors disabled:opacity-50"
                    disabled={deleteManyMutation.isPending}
                    onClick={() => {
                      if (confirm(`確定刪除選中的 ${selected.size} 題？`)) {
                        deleteManyMutation.mutate({ questionIds: Array.from(selected), bankId: bank.id });
                      }
                    }}
                  >
                    {deleteManyMutation.isPending ? '刪除中...' : `刪除選中 ${selected.size} 題`}
                  </button>
                )}
                <span className="text-xs text-muted-foreground ml-auto">共 {questions.length} 題</span>
              </div>
              {/* 題目列表 */}
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {questions.map(q => (
                  <div key={q.id} className="flex items-start gap-2 text-sm group rounded-lg px-2 py-1.5 hover:bg-muted/60">
                    <input
                      type="checkbox"
                      checked={selected.has(q.id)}
                      onChange={() => toggleOne(q.id)}
                      className="w-3.5 h-3.5 mt-0.5 rounded shrink-0 cursor-pointer"
                    />
                    <span className="text-muted-foreground font-mono text-xs shrink-0 mt-0.5">#{q.seqNo}</span>
                    <div className="flex-1 min-w-0">
                      <HtmlContent html={q.questionText} className="text-foreground text-xs line-clamp-2" />
                    </div>
                    {!isWrongBook && (
                      <button
                        className="shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-blue-500 transition-all p-0.5 text-xs"
                        title="編輯此題"
                        onClick={() => openEdit(q)}
                      >
                        ✏️
                      </button>
                    )}
                    <button
                      className="shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-500 transition-all p-0.5 text-xs"
                      title="刪除此題"
                      disabled={deleteOneMutation.isPending}
                      onClick={() => {
                        if (confirm(`確定刪除第 #${q.seqNo} 題？`)) {
                          deleteOneMutation.mutate({ questionId: q.id });
                        }
                      }}
                    >
                      🗑
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* 編輯題目對話框 */}
      <Dialog open={!!editingQ} onOpenChange={open => { if (!open) setEditingQ(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>編輯題目 #{editingQ?.seqNo}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* 題目文字 */}
            <div>
              <label className="text-sm font-medium block mb-1">題目文字</label>
              <p className="text-xs text-muted-foreground mb-1">支援純文字或 HTML 格式（如含表格）</p>
              <Textarea
                value={editText}
                onChange={e => setEditText(e.target.value)}
                rows={6}
                className="font-mono text-sm"
                placeholder="題目內容，支援 HTML 表格格式"
              />
            </div>
            {/* 選項（選擇題） */}
            {editOpts.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium block">選項</label>
                {editOpts.map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <button
                      className={`shrink-0 w-7 h-7 rounded-full text-xs font-bold border-2 transition-colors ${
                        editAnswer === ['A','B','C','D'][i]
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:border-primary/50'
                      }`}
                      onClick={() => setEditAnswer(['A','B','C','D'][i])}
                      title="設為正確答案"
                    >
                      {['A','B','C','D'][i]}
                    </button>
                    <Input
                      value={opt}
                      onChange={e => {
                        const opts = [...editOpts];
                        opts[i] = e.target.value;
                        setEditOpts(opts);
                      }}
                      className="flex-1 text-sm"
                      placeholder={`選項 ${['A','B','C','D'][i]}`}
                    />
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">點擊左側字母按鈕可設定正確答案（目前：{editAnswer || '未設定'}）</p>
              </div>
            )}
            {/* 解析 */}
            <div>
              <label className="text-sm font-medium block mb-1">解析</label>
              <Textarea
                value={editExplain}
                onChange={e => setEditExplain(e.target.value)}
                rows={3}
                className="text-sm"
                placeholder="解析說明（可留空）"
              />
            </div>
            {/* 申論題參考解答 */}
            {editOpts.length === 0 && (
              <div>
                <label className="text-sm font-medium block mb-1">參考解答</label>
                <Textarea
                  value={editRefAnswer}
                  onChange={e => setEditRefAnswer(e.target.value)}
                  rows={4}
                  className="text-sm"
                  placeholder="參考解答（支援 HTML 格式）"
                />
              </div>
            )}
          </div>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setEditingQ(null)}>取消</Button>
            <Button onClick={saveEdit} disabled={updateMutation.isPending || !editText.trim()}>
              {updateMutation.isPending ? '儲存中…' : '儲存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── 練習介面（含題目載入） ──────────────────────────────────────────────────
function PlayingView({
  bank,
  onClose,
  onAppend,
  onSaveWrong,
  preloadedQuestions,
}: {
  bank: QuestionBank;
  onClose: () => void;
  onAppend: () => void;
  onSaveWrong?: (wrongQuestions: BankQuestion[]) => void;
  preloadedQuestions?: BankQuestion[]; // 綜合練習時外部傳入題目
}) {
  const utils = trpc.useUtils();
  // 若有預先載入的題目（綜合練習），就不發起 API
  const isCombined = !!preloadedQuestions;
  const { data, isLoading } = trpc.questionBanks.getQuestions.useQuery(
    { bankId: bank.id },
    { enabled: !isCombined }
  );
  const rawQuestions: BankQuestion[] = isCombined ? preloadedQuestions : ((data?.data as any[]) || []);
  const [quizSettings, setQuizSettings] = useState<QuizSettings | null>(null);
  const isWrongBook = bank.title === '錯題本';

  const deleteQuestionMutation = trpc.questionBanks.deleteQuestion.useMutation({
    onSuccess: () => {
      toast.success('已移出錯題本，繼續加油！');
      utils.questionBanks.getQuestions.invalidate({ bankId: bank.id });
      utils.questionBanks.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  // 依設定準備題目列表（隨機順序 + 題數限制）
  const preparedQuestions = useMemo(() => {
    if (!quizSettings) return rawQuestions;
    let qs = [...rawQuestions];
    if (quizSettings.randomOrder) qs = qs.sort(() => Math.random() - 0.5);
    if (quizSettings.questionCount > 0 && quizSettings.questionCount < qs.length) qs = qs.slice(0, quizSettings.questionCount);
    return qs;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizSettings]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-background/95 backdrop-blur sticky top-0 z-10">
        <button
          className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
          onClick={() => {
            // 無論在設定頁還是測驗中，點「返回題庫」都直接回到最上層
            onClose();
          }}
        >
          ← 返回題庫
        </button>
        <span className="text-sm font-medium text-foreground flex-1 truncate">{bank.title}</span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
          {bank.questionType === 'choice' ? '☑️ 選擇題' : '📝 申論題'}
        </span>
        {!quizSettings && !isWrongBook && (
          <button
            className="text-xs px-3 py-1.5 rounded-lg border border-emerald-400 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
            onClick={onAppend}
          >
            + 加入題目
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">載入題目中...</div>
        ) : rawQuestions.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-4xl mb-3">📭</div>
            <p className="text-muted-foreground text-sm">此題庫尚無題目</p>
            {!isWrongBook && (
            <button className="mt-4 text-sm text-primary hover:underline" onClick={onAppend}>
              + 立即加入第一題
            </button>
            )}
          </div>
        ) : bank.questionType === 'choice' ? (
          quizSettings ? (
            <ChoiceQuizPlayer
              questions={preparedQuestions}
              settings={quizSettings}
              onClose={onClose}
              onSaveWrong={onSaveWrong}
              onRemoveFromWrongBook={isWrongBook ? (questionId) => deleteQuestionMutation.mutate({ questionId }) : undefined}
            />
          ) : (
            <QuizSettingsScreen
              totalCount={rawQuestions.length}
              onStart={s => setQuizSettings(s)}
              onClose={onClose}
            />
          )
        ) : (
          <EssayReviewPlayer questions={rawQuestions} onClose={onClose} />
        )}
      </div>
    </div>
  );
}
