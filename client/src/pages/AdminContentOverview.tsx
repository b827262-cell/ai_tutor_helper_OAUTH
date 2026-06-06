import { useState, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Search, MessageSquare, BookOpen, User, X, ChevronDown, ChevronUp,
  FileText, PenLine, Image, BarChart3, Loader2, RefreshCw, TrendingUp,
  BookMarked, AlertCircle
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell
} from "recharts";
import { Streamdown } from "streamdown";

type MainTab = "conversations" | "wrongAnswers" | "notes" | "handscripts" | "stats";

const COLORS = ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#3b82f6", "#ef4444", "#14b8a6", "#f97316", "#06b6d4"];

function formatDate(dateStr: string | null | undefined | number) {
  if (!dateStr) return "—";
  const d = typeof dateStr === "number" ? new Date(dateStr) : new Date(dateStr);
  return d.toLocaleString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function UserBadge({ name, nickname, email }: { name?: string | null; nickname?: string | null; email?: string | null }) {
  const display = nickname || name || email || "未知";
  return (
    <span className="inline-flex items-center gap-1 text-xs bg-slate-100 text-slate-600 rounded px-1.5 py-0.5">
      <User className="w-3 h-3" />{display}
    </span>
  );
}

function BookChapterBadge({ bookTitle, chapterTitle }: { bookTitle?: string | null; chapterTitle?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs bg-indigo-50 text-indigo-700 rounded px-1.5 py-0.5">
      <BookOpen className="w-3 h-3" />
      {bookTitle || "未知書本"}
      {chapterTitle && <span className="text-indigo-400">›</span>}
      {chapterTitle && <span>{chapterTitle}</span>}
    </span>
  );
}

// ==================== 搜尋篩選列 ====================
function SearchBar({
  keyword, setKeyword,
  userSearch, setUserSearch,
  bookId, setBookId,
  onSearch, onClear,
  books,
}: {
  keyword: string; setKeyword: (v: string) => void;
  userSearch: string; setUserSearch: (v: string) => void;
  bookId: number | undefined; setBookId: (v: number | undefined) => void;
  onSearch: () => void; onClear: () => void;
  books: { id: number; title: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-2 items-center mb-4">
      <div className="relative">
        <Search className="absolute left-2 top-2 w-4 h-4 text-slate-400" />
        <Input
          className="pl-8 w-48 h-8 text-sm"
          placeholder="關鍵字搜尋內容"
          value={keyword}
          onChange={e => setKeyword(e.target.value)}
          onKeyDown={e => e.key === "Enter" && onSearch()}
        />
      </div>
      <div className="relative">
        <User className="absolute left-2 top-2 w-4 h-4 text-slate-400" />
        <Input
          className="pl-8 w-40 h-8 text-sm"
          placeholder="學生姓名/email"
          value={userSearch}
          onChange={e => setUserSearch(e.target.value)}
          onKeyDown={e => e.key === "Enter" && onSearch()}
        />
      </div>
      <select
        className="h-8 text-sm border border-input rounded-md px-2 bg-background text-foreground min-w-[140px]"
        value={bookId ?? ""}
        onChange={e => setBookId(e.target.value ? Number(e.target.value) : undefined)}
      >
        <option value="">全部書本</option>
        {books.map(b => (
          <option key={b.id} value={b.id}>{b.title}</option>
        ))}
      </select>
      <Button size="sm" className="h-8" onClick={onSearch}>
        <Search className="w-3.5 h-3.5 mr-1" />搜尋
      </Button>
      <Button size="sm" variant="outline" className="h-8" onClick={onClear}>
        <X className="w-3.5 h-3.5 mr-1" />清除
      </Button>
    </div>
  );
}

// ==================== 分頁列 ====================
function Pagination({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center gap-2 mt-4 justify-center">
      <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一頁</Button>
      <span className="text-sm text-slate-500">第 {page} / {totalPages} 頁（共 {total} 筆）</span>
      <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>下一頁</Button>
    </div>
  );
}

// ==================== 對話紀錄 Tab ====================
function ConversationsTab({ books }: { books: { id: number; title: string }[] }) {
  const [keyword, setKeyword] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [bookId, setBookId] = useState<number | undefined>();
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState({ keyword: "", userSearch: "", bookId: undefined as number | undefined });
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data, isLoading } = trpc.adminContentConversations.list.useQuery({
    page,
    search: applied.keyword || undefined,
    userSearch: applied.userSearch || undefined,
    bookId: applied.bookId,
  });

  const onSearch = useCallback(() => {
    setPage(1);
    setApplied({ keyword, userSearch, bookId });
  }, [keyword, userSearch, bookId]);

  const onClear = useCallback(() => {
    setKeyword(""); setUserSearch(""); setBookId(undefined);
    setPage(1);
    setApplied({ keyword: "", userSearch: "", bookId: undefined });
  }, []);

  return (
    <div>
      <SearchBar keyword={keyword} setKeyword={setKeyword} userSearch={userSearch} setUserSearch={setUserSearch}
        bookId={bookId} setBookId={setBookId} onSearch={onSearch} onClear={onClear} books={books} />
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mb-2">共 {data?.total ?? 0} 筆對話訊息</div>
          <div className="space-y-2">
            {data?.items.map(item => (
              <div key={item.id} className="border rounded-lg p-3 bg-white hover:bg-slate-50 transition-colors">
                <div className="flex items-start gap-2 flex-wrap">
                  <Badge variant={item.role === "user" ? "default" : "secondary"} className="text-xs shrink-0">
                    {item.role === "user" ? "學生" : "AI"}
                  </Badge>
                  <UserBadge name={item.userName} nickname={item.userNickname} email={item.userEmail} />
                  <BookChapterBadge bookTitle={item.bookTitle} chapterTitle={item.chapterTitle} />
                  <span className="text-xs text-slate-400 ml-auto">{formatDate(item.createdAt)}</span>
                </div>
                <div className="mt-2">
                  <div
                    className={`text-sm text-slate-700 cursor-pointer ${expandedId === item.id ? "" : "line-clamp-2"}`}
                    onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
                  >
                    {item.content}
                  </div>
                  {item.content.length > 100 && (
                    <button
                      className="text-xs text-indigo-500 mt-1 flex items-center gap-0.5"
                      onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
                    >
                      {expandedId === item.id ? <><ChevronUp className="w-3 h-3" />收合</> : <><ChevronDown className="w-3 h-3" />展開全文</>}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Pagination page={page} total={data?.total ?? 0} pageSize={20} onPage={setPage} />
        </>
      )}
    </div>
  );
}

// ==================== 錯題本 Tab ====================
function WrongAnswersTab({ books }: { books: { id: number; title: string }[] }) {
  const [keyword, setKeyword] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [bookId, setBookId] = useState<number | undefined>();
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState({ keyword: "", userSearch: "", bookId: undefined as number | undefined });
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data, isLoading } = trpc.adminContentWrongAnswers.list.useQuery({
    page,
    search: applied.keyword || undefined,
    userSearch: applied.userSearch || undefined,
    bookId: applied.bookId,
  });

  const onSearch = useCallback(() => {
    setPage(1);
    setApplied({ keyword, userSearch, bookId });
  }, [keyword, userSearch, bookId]);

  const onClear = useCallback(() => {
    setKeyword(""); setUserSearch(""); setBookId(undefined);
    setPage(1);
    setApplied({ keyword: "", userSearch: "", bookId: undefined });
  }, []);

  return (
    <div>
      <SearchBar keyword={keyword} setKeyword={setKeyword} userSearch={userSearch} setUserSearch={setUserSearch}
        bookId={bookId} setBookId={setBookId} onSearch={onSearch} onClear={onClear} books={books} />
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mb-2">共 {data?.total ?? 0} 筆錯題</div>
          <div className="space-y-2">
            {data?.items.map(item => {
              type OptionItem = { label?: string; text?: string; explanation?: string } | string;
              let rawOptions: OptionItem[] = [];
              try {
                const parsed = typeof item.options === 'string' ? JSON.parse(item.options) : item.options;
                rawOptions = Array.isArray(parsed) ? parsed as OptionItem[] : [];
              } catch { rawOptions = []; }
              const correctAns = item.correctAnswer ?? "";
              const userAns = item.userAnswer ?? "";
              return (
                <div key={item.id} className="border rounded-lg p-3 bg-white hover:bg-slate-50 transition-colors">
                  <div className="flex items-start gap-2 flex-wrap">
                    <Badge variant={item.isResolved ? "default" : "destructive"} className="text-xs shrink-0">
                      {item.isResolved ? "已掌握" : "待複習"}
                    </Badge>
                    {item.wrongCount > 1 && (
                      <span className="text-xs bg-orange-50 text-orange-600 rounded px-1.5 py-0.5">錯 {item.wrongCount} 次</span>
                    )}
                    <UserBadge name={item.userName} nickname={item.userNickname} email={item.userEmail} />
                    <BookChapterBadge bookTitle={item.bookTitle} chapterTitle={item.chapterName ?? undefined} />
                    <span className="text-xs text-slate-400 ml-auto">{formatDate(item.createdAt)}</span>
                  </div>
                  <div className="mt-2 text-sm font-medium text-slate-800">{item.question}</div>
                  {expandedId === item.id && (
                    <div className="mt-2 space-y-1">
                      {!userAns && (
                        <div className="text-xs text-slate-400 italic mb-1">⚠️ 此題為手動加入，無作答記錄</div>
                      )}
                      {rawOptions.map((opt, i) => {
                        const label = typeof opt === "string" ? String.fromCharCode(65 + i) : (opt.label ?? String.fromCharCode(65 + i));
                        const text = typeof opt === "string" ? opt : (opt.text ?? "");
                        // correctAnswer 可能是 "A" 或 "0"（index），userAnswer 可能是 "A" 或完整文字 "A. 國際會計準則..."
                        const isCorrect = correctAns.toUpperCase() === label ||
                          correctAns === String(i) ||
                          correctAns.toUpperCase().startsWith(label + ".") ||
                          correctAns.toUpperCase().startsWith(label + " ");
                        const isUser = !!userAns && (
                          userAns.toUpperCase() === label ||
                          userAns === String(i) ||
                          userAns.toUpperCase().startsWith(label + ".") ||
                          userAns.toUpperCase().startsWith(label + " ") ||
                          (userAns.length > 1 && userAns.toUpperCase().charAt(0) === label)
                        );
                        const explanation = typeof opt !== 'string' ? opt.explanation : undefined;
                        return (
                          <div key={i} className={`text-xs px-2 py-1 rounded ${
                            isCorrect ? "bg-green-50 text-green-700 font-medium" :
                            isUser && !isCorrect ? "bg-red-50 text-red-600" : "text-slate-600"
                          }`}>
                            {label}. {text}
                            {isCorrect && " ✓ 正確答案"}
                            {isUser && !isCorrect && " ✗ 學生作答"}
                            {isCorrect && explanation && (
                              <div className="mt-0.5 text-green-600 text-xs">💡 {explanation}</div>
                            )}
                          </div>
                        );
                      })}
                      {(item as any).explanation && (
                        <div className="text-xs mt-2 p-2 bg-blue-50 rounded border-l-2 border-blue-300">
                          <span className="font-medium text-blue-700">📖 解析：</span>
                          <span className="text-blue-600">{(item as any).explanation}</span>
                        </div>
                      )}
                      {item.note && (
                        <div className="text-xs text-slate-500 mt-1 p-2 bg-yellow-50 rounded">
                          ✏️ 學生筆記：{item.note}
                        </div>
                      )}
                    </div>
                  )}
                  <button
                    className="text-xs text-indigo-500 mt-1 flex items-center gap-0.5"
                    onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
                  >
                    {expandedId === item.id ? <><ChevronUp className="w-3 h-3" />收合</> : <><ChevronDown className="w-3 h-3" />查看選項</>}
                  </button>
                </div>
              );
            })}
          </div>
          <Pagination page={page} total={data?.total ?? 0} pageSize={20} onPage={setPage} />
        </>
      )}
    </div>
  );
}

// ==================== 智能筆記 Tab ====================
function NotesTab({ books }: { books: { id: number; title: string }[] }) {
  const [keyword, setKeyword] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [bookId, setBookId] = useState<number | undefined>();
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState({ keyword: "", userSearch: "", bookId: undefined as number | undefined });
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data, isLoading } = trpc.adminContentNotes.list.useQuery({
    page,
    search: applied.keyword || undefined,
    userSearch: applied.userSearch || undefined,
    bookId: applied.bookId,
  });

  const onSearch = useCallback(() => {
    setPage(1);
    setApplied({ keyword, userSearch, bookId });
  }, [keyword, userSearch, bookId]);

  const onClear = useCallback(() => {
    setKeyword(""); setUserSearch(""); setBookId(undefined);
    setPage(1);
    setApplied({ keyword: "", userSearch: "", bookId: undefined });
  }, []);

  return (
    <div>
      <SearchBar keyword={keyword} setKeyword={setKeyword} userSearch={userSearch} setUserSearch={setUserSearch}
        bookId={bookId} setBookId={setBookId} onSearch={onSearch} onClear={onClear} books={books} />
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mb-2">共 {data?.total ?? 0} 筆筆記</div>
          <div className="space-y-2">
            {data?.items.map(item => (
              <div key={item.id} className="border rounded-lg p-3 bg-white hover:bg-slate-50 transition-colors">
                <div className="flex items-start gap-2 flex-wrap">
                  <UserBadge name={item.userName} nickname={item.userNickname} email={item.userEmail} />
                  <BookChapterBadge bookTitle={item.bookTitle} chapterTitle={item.chapterTitle} />
                  {item.folderName && (
                    <span className="text-xs bg-amber-50 text-amber-700 rounded px-1.5 py-0.5">📁 {item.folderName}</span>
                  )}
                  <span className="text-xs text-slate-400 ml-auto">{formatDate(item.createdAt)}</span>
                </div>
                {item.title && <div className="mt-1.5 text-sm font-semibold text-slate-800">{item.title}</div>}
                {item.question && (
                  <div className="mt-1 text-xs text-slate-500 italic">問題：{item.question}</div>
                )}
                <div
                  className={`mt-1.5 text-sm text-slate-700 cursor-pointer ${expandedId === item.id ? "" : "line-clamp-3"}`}
                  onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
                >
                  <Streamdown>{item.content}</Streamdown>
                </div>
                {item.note && (
                  <div className="mt-1.5 p-2 bg-yellow-50 rounded text-xs text-slate-600">
                    ✏️ 學生筆記：{item.note}
                  </div>
                )}
                <button
                  className="text-xs text-indigo-500 mt-1 flex items-center gap-0.5"
                  onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
                >
                  {expandedId === item.id ? <><ChevronUp className="w-3 h-3" />收合</> : <><ChevronDown className="w-3 h-3" />展開全文</>}
                </button>
              </div>
            ))}
          </div>
          <Pagination page={page} total={data?.total ?? 0} pageSize={20} onPage={setPage} />
        </>
      )}
    </div>
  );
}

// ==================== 智能手稿 Tab ====================
function HandscriptsTab({ books }: { books: { id: number; title: string }[] }) {
  const [keyword, setKeyword] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [bookId, setBookId] = useState<number | undefined>();
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState({ keyword: "", userSearch: "", bookId: undefined as number | undefined });
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const { data, isLoading } = trpc.adminContentHandscripts.list.useQuery({
    page,
    search: applied.keyword || undefined,
    userSearch: applied.userSearch || undefined,
    bookId: applied.bookId,
  });

  const onSearch = useCallback(() => {
    setPage(1);
    setApplied({ keyword, userSearch, bookId });
  }, [keyword, userSearch, bookId]);

  const onClear = useCallback(() => {
    setKeyword(""); setUserSearch(""); setBookId(undefined);
    setPage(1);
    setApplied({ keyword: "", userSearch: "", bookId: undefined });
  }, []);

  return (
    <div>
      <SearchBar keyword={keyword} setKeyword={setKeyword} userSearch={userSearch} setUserSearch={setUserSearch}
        bookId={bookId} setBookId={setBookId} onSearch={onSearch} onClear={onClear} books={books} />
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mb-2">共 {data?.total ?? 0} 筆手稿</div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {data?.items.map(item => (
              <div key={item.id} className="border rounded-lg p-3 bg-white hover:bg-slate-50 transition-colors">
                <div className="flex items-start gap-2 flex-wrap mb-2">
                  <UserBadge name={item.userName} nickname={item.userNickname} email={item.userEmail} />
                  <span className="text-xs text-slate-400 ml-auto">{formatDate(item.createdAt)}</span>
                </div>
                <div className="text-xs text-slate-600 mb-1">
                  <BookOpen className="w-3 h-3 inline mr-1" />
                  {item.bookTitle || "未知書本"} · 第 {item.pageNumber} 頁
                </div>
                {item.title && <div className="text-sm font-medium text-slate-700 mb-2">{item.title}</div>}
                <div
                  className="cursor-pointer rounded overflow-hidden border"
                  onClick={() => setPreviewImg(item.imageUrl)}
                >
                  <img
                    src={item.imageUrl}
                    alt={item.title || "手稿"}
                    className="w-full h-32 object-contain bg-slate-50"
                    loading="lazy"
                  />
                </div>
              </div>
            ))}
          </div>
          <Pagination page={page} total={data?.total ?? 0} pageSize={20} onPage={setPage} />
        </>
      )}
      {/* 圖片放大預覽 */}
      {previewImg && (
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <img src={previewImg} alt="手稿預覽" className="max-w-full max-h-full rounded-lg shadow-2xl" />
          <button className="absolute top-4 right-4 text-white bg-black/50 rounded-full p-1.5" onClick={() => setPreviewImg(null)}>
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ==================== 統計 Tab ====================
function StatsTab() {
  const { data: summary, isLoading: summaryLoading } = trpc.adminContentStats.getSummary.useQuery();
  const { data: topChapters, isLoading: chaptersLoading } = trpc.adminContentStats.topChapters.useQuery();
  const { data: hotBooks, isLoading: booksLoading } = trpc.adminContentStats.hotBooks.useQuery();
  const { data: topWrongChapters, isLoading: wrongLoading } = trpc.adminContentStats.topWrongChapters.useQuery();

  const summaryCards = [
    { label: "對話訊息", value: summary?.conversations ?? 0, icon: MessageSquare, color: "text-indigo-600", bg: "bg-indigo-50" },
    { label: "錯題本", value: summary?.wrongAnswers ?? 0, icon: AlertCircle, color: "text-red-600", bg: "bg-red-50" },
    { label: "智能筆記", value: summary?.notes ?? 0, icon: FileText, color: "text-amber-600", bg: "bg-amber-50" },
    { label: "智能手稿", value: summary?.handscripts ?? 0, icon: PenLine, color: "text-emerald-600", bg: "bg-emerald-50" },
  ];

  return (
    <div className="space-y-6">
      {/* 總覽卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {summaryCards.map(card => (
          <div key={card.label} className={`rounded-lg p-4 ${card.bg}`}>
            <div className="flex items-center gap-2 mb-1">
              <card.icon className={`w-4 h-4 ${card.color}`} />
              <span className="text-xs text-slate-600">{card.label}</span>
            </div>
            {summaryLoading ? (
              <div className="h-7 w-16 bg-slate-200 animate-pulse rounded" />
            ) : (
              <div className={`text-2xl font-bold ${card.color}`}>{card.value.toLocaleString()}</div>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 被閱讀最多的章節 */}
        <div className="border rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-700">被閱讀最多的章節 Top 10</h3>
            <span className="text-xs text-slate-400">（依對話訊息數）</span>
          </div>
          {chaptersLoading ? (
            <div className="h-48 bg-slate-100 animate-pulse rounded" />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={topChapters?.map(r => ({
                name: r.chapterTitle ? (r.chapterTitle.length > 10 ? r.chapterTitle.slice(0, 10) + "…" : r.chapterTitle) : "未知章節",
                fullName: r.chapterTitle || "未知章節",
                book: r.bookTitle || "",
                count: Number(r.msgCount),
              }))} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={90} />
                <Tooltip
                  formatter={(val: any) => [`${val} 則訊息`, "訊息數"]}
                  labelFormatter={(label: string, payload: any[]) => payload?.[0]?.payload?.fullName || label}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {topChapters?.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 近期熱門書本（30天） */}
        <div className="border rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <BookMarked className="w-4 h-4 text-purple-600" />
            <h3 className="text-sm font-semibold text-slate-700">近期熱門書本 Top 10</h3>
            <span className="text-xs text-slate-400">（近 30 天）</span>
          </div>
          {booksLoading ? (
            <div className="h-48 bg-slate-100 animate-pulse rounded" />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={hotBooks?.map(r => ({
                name: r.bookTitle ? (r.bookTitle.length > 10 ? r.bookTitle.slice(0, 10) + "…" : r.bookTitle) : "未知書本",
                fullName: r.bookTitle || "未知書本",
                count: Number(r.msgCount),
              }))} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={90} />
                <Tooltip
                  formatter={(val: any) => [`${val} 則訊息`, "訊息數"]}
                  labelFormatter={(label: string, payload: any[]) => payload?.[0]?.payload?.fullName || label}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {hotBooks?.map((_, i) => <Cell key={i} fill={COLORS[(i + 3) % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 錯題最多的章節 */}
        <div className="border rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <AlertCircle className="w-4 h-4 text-red-500" />
            <h3 className="text-sm font-semibold text-slate-700">錯題最多的章節 Top 10</h3>
          </div>
          {wrongLoading ? (
            <div className="h-48 bg-slate-100 animate-pulse rounded" />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={topWrongChapters?.map(r => ({
                name: r.chapterTitle ? (r.chapterTitle.length > 10 ? r.chapterTitle.slice(0, 10) + "…" : r.chapterTitle) : "未知章節",
                fullName: r.chapterTitle || "未知章節",
                book: r.bookTitle || "",
                count: Number(r.wrongCount),
              }))} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={90} />
                <Tooltip
                  formatter={(val: any) => [`${val} 筆錯題`, "錯題數"]}
                  labelFormatter={(label: string, payload: any[]) => payload?.[0]?.payload?.fullName || label}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {topWrongChapters?.map((_, i) => <Cell key={i} fill={COLORS[(i + 6) % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 各章節排行文字列表 */}
        <div className="border rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-700">章節閱讀排行榜</h3>
          </div>
          {chaptersLoading ? (
            <div className="space-y-2">{[...Array(5)].map((_, i) => <div key={i} className="h-8 bg-slate-100 animate-pulse rounded" />)}</div>
          ) : (
            <div className="space-y-1.5">
              {topChapters?.map((r, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <span className={`w-5 h-5 rounded-full text-xs flex items-center justify-center font-bold text-white ${
                    i === 0 ? "bg-yellow-500" : i === 1 ? "bg-slate-400" : i === 2 ? "bg-amber-700" : "bg-slate-300"
                  }`}>{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-slate-700 truncate">{r.chapterTitle || "未知章節"}</div>
                    <div className="text-xs text-slate-400 truncate">{r.bookTitle}</div>
                  </div>
                  <span className="text-xs font-semibold text-indigo-600 shrink-0">{Number(r.msgCount).toLocaleString()} 則</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ==================== 主頁面 ====================
export default function AdminContentOverview() {
  const [activeTab, setActiveTab] = useState<MainTab>("stats");

  const { data: books = [] } = trpc.adminContentStats.bookList.useQuery();

  const tabs: { id: MainTab; label: string; icon: typeof MessageSquare }[] = [
    { id: "stats", label: "統計總覽", icon: BarChart3 },
    { id: "conversations", label: "對話紀錄", icon: MessageSquare },
    { id: "wrongAnswers", label: "錯題本", icon: AlertCircle },
    { id: "notes", label: "智能筆記", icon: FileText },
    { id: "handscripts", label: "智能手稿", icon: PenLine },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-indigo-600" />
          學生內容總覽
        </h1>
        <p className="text-sm text-slate-500 mt-1">查看所有學生的對話紀錄、錯題本、智能筆記與手稿，支援關鍵字搜尋與統計分析</p>
      </div>

      {/* Tab 列 */}
      <div className="flex gap-1 border-b mb-5 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 內容 */}
      {activeTab === "stats" && <StatsTab />}
      {activeTab === "conversations" && <ConversationsTab books={books} />}
      {activeTab === "wrongAnswers" && <WrongAnswersTab books={books} />}
      {activeTab === "notes" && <NotesTab books={books} />}
      {activeTab === "handscripts" && <HandscriptsTab books={books} />}
    </div>
  );
}
