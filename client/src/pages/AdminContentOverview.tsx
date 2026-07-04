import React, { useState, useCallback } from "react";
import { compressImage } from "@/lib/compressImage";
import { trpc } from "@/lib/trpc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Search, MessageSquare, BookOpen, User, X, ChevronDown, ChevronUp,
  FileText, PenLine, Image, BarChart3, Loader2, RefreshCw, TrendingUp,
  BookMarked, AlertCircle, HelpCircle, Check, Send, Bell
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell
} from "recharts";
import { Streamdown } from "streamdown";

type MainTab = "conversations" | "wrongAnswers" | "notes" | "handscripts" | "stats" | "askTeacher";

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

// ==================== 我的筆記 Tab ====================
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

// ==================== 手寫筆記 Tab ====================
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
    { label: "我的筆記", value: summary?.notes ?? 0, icon: FileText, color: "text-amber-600", bg: "bg-amber-50" },
    { label: "手寫筆記", value: summary?.handscripts ?? 0, icon: PenLine, color: "text-emerald-600", bg: "bg-emerald-50" },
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
    { id: "notes", label: "我的筆記", icon: FileText },
    { id: "handscripts", label: "手寫筆記", icon: PenLine },
    { id: "askTeacher", label: "問老師的問題", icon: HelpCircle },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-indigo-600" />
          學生內容總覽
        </h1>
        <p className="text-sm text-slate-500 mt-1">查看所有學生的對話紀錄、錯題本、我的筆記與手寫筆記，支援關鍵字搜尋與統計分析</p>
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
      {activeTab === "askTeacher" && <AskTeacherTab />}
    </div>
  );
}

// ==================== 問老師 Tab ====================
function AskTeacherTab() {
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "replied">("all");
  const [page, setPage] = useState(1);
  const [selectedQ, setSelectedQ] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyImageUrl, setReplyImageUrl] = useState<string | null>(null);

  const utils = trpc.useUtils();

  const { data, isLoading, refetch } = trpc.askTeacherAdmin.list.useQuery({
    status: statusFilter,
    page,
    pageSize: 15,
  });

  const { data: detail } = trpc.askTeacherAdmin.getById.useQuery(
    { id: selectedQ! },
    { enabled: !!selectedQ }
  );

  // 選取問題時，自動填入已有的回覆內容
  const prevDetailId = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (detail && detail.id !== prevDetailId.current) {
      prevDetailId.current = detail.id;
      setReplyText(detail.replyText ?? "");
      setReplyImageUrl(detail.replyImageUrl ?? null);
    }
  }, [detail]);

  const replyMutation = trpc.askTeacherAdmin.reply.useMutation({
    onSuccess: () => {
      utils.askTeacherAdmin.list.invalidate();
      utils.askTeacherAdmin.getById.invalidate({ id: selectedQ! });
      setReplyText("");
      setReplyImageUrl(null);
    },
  });

  const deleteMutation = trpc.askTeacherAdmin.delete.useMutation({
    onSuccess: () => {
      utils.askTeacherAdmin.list.invalidate();
      setSelectedQ(null);
    },
  });

  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / 15);

  return (
    <div className="flex gap-4 h-[calc(100vh-260px)] min-h-[500px]">
      {/* 左側列表 */}
      <div className="w-80 flex-shrink-0 flex flex-col border rounded-xl overflow-hidden bg-white">
        {/* 篩選 */}
        <div className="p-3 border-b flex gap-1.5">
          {(["all", "pending", "replied"] as const).map(s => (
            <button
              key={s}
              onClick={() => { setStatusFilter(s); setPage(1); }}
              className={`flex-1 py-1 text-xs rounded-lg font-medium transition-colors ${
                statusFilter === s ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {s === "all" ? "全部" : s === "pending" ? "待回覆" : "已回覆"}
            </button>
          ))}
        </div>
        {/* 列表 */}
        <div className="flex-1 overflow-y-auto divide-y">
          {isLoading ? (
            <div className="flex items-center justify-center h-32"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-slate-400 text-sm gap-2">
              <HelpCircle className="w-8 h-8" />目前沒有提問
            </div>
          ) : rows.map(q => (
            <div
              key={q.id}
              onClick={() => setSelectedQ(q.id)}
              className={`p-3 cursor-pointer hover:bg-slate-50 transition-colors ${
                selectedQ === q.id ? "bg-indigo-50 border-l-2 border-l-indigo-500" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-slate-800 line-clamp-2 flex-1">{q.questionText}</p>
                {q.status === "replied" ? (
                  <span className="flex-shrink-0 flex items-center gap-0.5 text-xs text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full">
                    <Check className="w-2.5 h-2.5" />已回覆
                  </span>
                ) : (
                  <span className="flex-shrink-0 flex items-center gap-0.5 text-xs text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-full">
                    <Bell className="w-2.5 h-2.5" />待回覆
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">{formatDate(q.createdAt)}</p>
            </div>
          ))}
        </div>
        {/* 分頁 */}
        {totalPages > 1 && (
          <div className="p-2 border-t flex items-center justify-between">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="text-xs px-2 py-1 rounded border disabled:opacity-40">上一頁</button>
            <span className="text-xs text-slate-500">{page} / {totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="text-xs px-2 py-1 rounded border disabled:opacity-40">下一頁</button>
          </div>
        )}
      </div>

      {/* 右側詳情 */}
      <div className="flex-1 flex flex-col border rounded-xl overflow-hidden bg-white">
        {!selectedQ ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3">
            <HelpCircle className="w-12 h-12" />
            <p className="text-sm">選擇左側的提問查看詳情</p>
          </div>
        ) : !detail ? (
          <div className="flex items-center justify-center h-full"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
        ) : (
          <div className="flex flex-col h-full overflow-y-auto">
            {/* 標題列 */}
            <div className="p-4 border-b flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-amber-500" />
                <span className="font-medium text-sm">問老師的問題</span>
                {detail.status === "replied" ? (
                  <span className="flex items-center gap-0.5 text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                    <Check className="w-3 h-3" />已回覆
                  </span>
                ) : (
                  <span className="flex items-center gap-0.5 text-xs text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">
                    <Bell className="w-3 h-3" />待回覆
                  </span>
                )}
              </div>
              <button
                onClick={() => { if (confirm("確定要刪除此提問？")) deleteMutation.mutate({ id: detail.id }); }}
                className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded border border-red-200 hover:bg-red-50"
              >刪除</button>
            </div>

            <div className="p-4 space-y-4 flex-1">
              {/* 學生資訊 */}
              <div className="flex items-center gap-2 text-sm">
                <User className="w-4 h-4 text-slate-400" />
                <span className="text-slate-600">學生 ID: {detail.studentId}</span>
                <span className="text-slate-400">提問時間: {formatDate(detail.createdAt)}</span>
              </div>

              {/* 筆記內容 */}
              {detail.noteContent && (
                <div className="bg-slate-50 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500 mb-2">📌 筆記內容</p>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{detail.noteContent}</p>
                </div>
              )}

              {/* 學生問題 */}
              <div className="bg-amber-50 rounded-xl p-4">
                <p className="text-xs font-medium text-amber-700 mb-2 flex items-center gap-1">
                  <HelpCircle className="w-3.5 h-3.5" />學生的問題
                </p>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{detail.questionText}</p>
              </div>

              {/* 老師回覆（已有） */}
              {detail.replyText && (
                <div className="bg-green-50 rounded-xl p-4">
                  <p className="text-xs font-medium text-green-700 mb-2 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />老師回覆 ({formatDate(detail.repliedAt)})
                  </p>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{detail.replyText}</p>
                  {detail.replyImageUrl && (
                    <img src={detail.replyImageUrl} alt="回覆截圖" className="mt-3 max-w-full rounded-lg border" />
                  )}
                </div>
              )}

              {/* 回覆輸入區 */}
              <div className="border rounded-xl p-4 space-y-3">
                <p className="text-sm font-medium text-slate-700">{detail.replyText ? "修改回覆" : "回覆學生"}</p>
                <textarea
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                  placeholder="輸入回覆內容..."
                  className="w-full h-32 text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-400 resize-none"
                />
                {/* 截圖上傳 */}
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer hover:text-indigo-600 border rounded-lg px-3 py-1.5 hover:border-indigo-300">
                    <Image className="w-3.5 h-3.5" />上傳截圖
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const compressed = await compressImage(file, 1920, 0.8);
                          setReplyImageUrl(compressed);
                        } catch {
                          // fallback: 直接讀取原圖
                          const reader = new FileReader();
                          reader.onload = (ev) => setReplyImageUrl(ev.target?.result as string);
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                  </label>
                  {replyImageUrl && (
                    <div className="relative">
                      <img src={replyImageUrl} alt="截圖預覽" className="h-12 rounded border" />
                      <button onClick={() => setReplyImageUrl(null)} className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white rounded-full text-xs flex items-center justify-center">×</button>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => {
                    if (!replyText.trim()) return;
                    const payload: { id: number; replyText: string; replyImageBase64?: string; replyImageMime?: string } = {
                      id: detail.id,
                      replyText: replyText.trim(),
                    };
                    if (replyImageUrl && replyImageUrl.startsWith("data:")) {
                      const [meta, base64] = replyImageUrl.split(",");
                      payload.replyImageBase64 = base64;
                      payload.replyImageMime = meta.split(":")[1].split(";")[0];
                    }
                    replyMutation.mutate(payload);
                  }}
                  disabled={!replyText.trim() || replyMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                >
                  {replyMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  送出回覆
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
