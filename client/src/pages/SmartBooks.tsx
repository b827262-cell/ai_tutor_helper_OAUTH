import React, { useState, useRef, useEffect, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { emitDeductCredits } from "@/components/CoinAnimation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HandoutCover } from "@/components/HandoutCover";
import { toast } from "sonner";
import {
  BookOpen,
  Lock,
  Unlock,
  Users,
  ChevronLeft,
  ChevronRight,
  Send,
  Loader2,
  ShoppingCart,
  CheckCircle,
  MessageSquare,
  BookMarked,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  BarChart3,
  X,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Coins,
  Coffee,
  Trophy,
  BookOpenCheck,
  ChevronDown,
  Zap,
  Bookmark,
  BookmarkCheck,
  Trash2,
  FileText,
  Pencil,
  Save,
  NotebookPen,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";

type BookAccessItemRule = "inherit" | "free" | "class_only" | "locked";
const BOOK_ACCESS_STUDENT_CODE_KEY = "ibrain.bookAccessStudentCode";

function renderCategoryIcon() {
  return (
    <img
      src={SMART_BOOK_CATEGORY_ICON_SRC}
      alt=""
      className="h-7 w-7 rounded-md object-contain"
    />
  );
}

function BookAccessBadge({ rule }: { rule: BookAccessItemRule | undefined }) {
  if (!rule || rule === "inherit") return null;
  const config = rule === "free"
    ? { label: "免費試閱", icon: Unlock, className: "border-emerald-200 bg-emerald-50 text-emerald-700" }
    : rule === "class_only"
      ? { label: "限指定班級", icon: Users, className: "border-blue-200 bg-blue-50 text-blue-700" }
      : { label: "已鎖住", icon: Lock, className: "border-red-200 bg-red-50 text-red-700" };
  const Icon = config.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${config.className}`}>
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  );
}
import { useAuth } from "@/_core/hooks/useAuth";
import { Streamdown } from "streamdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useLocation } from "wouter";
import { ImageEditModal } from "@/components/ImageEditModal";
import { ImageIcon, Camera, BookmarkPlus, Download, ZoomIn, ZoomOut } from "lucide-react";
import {
  getCleanSmartBookCategoryName,
  SMART_BOOK_CATEGORY_ICON_SRC,
} from "@/lib/smartBookCategoryDisplay";
import { stripOptionPrefix } from "@/lib/stripOptionPrefix";
import { useTTS } from "@/hooks/useTTS";
import { SpeakingWave } from "@/components/SpeakingWave";
import DrawingCanvas from "@/components/DrawingCanvas";
import PdfViewer from "@/components/PdfViewer";
import ImageEditorModal from "@/components/ImageEditorModal";

import { BookDetail } from "./SmartBooksBookDetail";
import { ChapterLearning } from "./SmartBooksChapterLearning";

const BOOK_IP_LOCK_TEST_KEY = "ibrain.bookIpLockTest";

function PagePreviewModal({
  bookId,
  page,
  onClose,
}: {
  bookId: number;
  page: number;
  onClose: () => void;
}) {
  const { data, isLoading } = trpc.smartBookStudent.getPageContent.useQuery(
    { bookId, page },
    { enabled: !!bookId && !!page }
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            第 {page} 頁內容
          </DialogTitle>
        </DialogHeader>
        <div className="mt-2">
          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : data?.text ? (
            <div className="bg-gray-50 rounded-lg p-4 max-h-80 overflow-y-auto">
              <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{data.text}</p>
            </div>
          ) : (
            <div className="text-center py-10 text-gray-400">
              <FileText className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">此頁面無文字內容（可能為圖片頁）</p>
            </div>
          )}
          <p className="text-xs text-gray-400 mt-3 text-right">
            來源：書本第 {page} 頁
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===== 學習進度儀表板 =====

function MultiBookChat({ books, onBack }: { books: any[]; onBack: () => void }) {
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const sendMutation = trpc.smartBookStudent.sendMultiBookMessage.useMutation();
  const bottomRef = React.useRef<HTMLDivElement>(null);

  const bookTitles = books.map(b => b.title).join('、');

  const handleSend = async () => {
    const msg = input.trim();
    if (!msg || loading) return;
    setInput('');
    const newHistory = [...messages, { role: 'user' as const, content: msg }];
    setMessages(newHistory);
    setLoading(true);
    try {
      const res = await sendMutation.mutateAsync({
        bookIds: books.map(b => b.id),
        message: msg,
        history: messages.slice(-10),
      });
      setMessages([...newHistory, { role: 'assistant' as const, content: res.content }]);
    } catch (e: any) {
      toast.error(e.message || 'AI 回應失敗');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  return (
    <div className="flex flex-col h-full max-w-3xl mx-auto">
      {/* 頂部 */}
      <div className="flex items-center gap-3 p-4 border-b bg-white">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
          <ChevronLeft className="w-4 h-4" />
          返回
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-indigo-500 font-medium">多書交叉問答</p>
          <p className="text-sm font-semibold truncate">{bookTitles}</p>
        </div>
      </div>

      {/* 書本標籤 */}
      <div className="flex flex-wrap gap-2 px-4 py-2 bg-indigo-50 border-b">
        {books.map(b => (
          <span key={b.id} className="text-xs bg-white border border-indigo-200 text-indigo-600 px-2 py-0.5 rounded-full">
            {b.coverImageUrl ? <img src={b.coverImageUrl} alt="" className="inline w-4 h-4 object-contain mr-1 rounded" /> : null}
            {b.title}
          </span>
        ))}
      </div>

      {/* 對話區 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">可以直接問跨書本的問題</p>
            <p className="text-xs mt-1 text-gray-300">AI 會標明答案來自哪本書</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
              m.role === 'user'
                ? 'bg-indigo-600 text-white'
                : 'bg-white border border-gray-100 shadow-sm text-gray-800'
            }`}>
              {m.role === 'assistant' ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]} className="prose prose-sm max-w-none">{m.content}</ReactMarkdown>
              ) : m.content}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-gray-100 shadow-sm rounded-2xl px-4 py-3">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 輸入區 */}
      <div className="p-4 border-t bg-white">
        <div className="flex gap-2">
          <input
            className="flex-1 border rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
            placeholder="輸入問題，AI 會跨書本搜尋回答..."
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
            disabled={loading}
          />
          <Button size="sm" onClick={handleSend} disabled={loading || !input.trim()} className="rounded-xl">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ===== 講義專區頁 =====
function HandoutList({ onBack }: { onBack: () => void }) {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const { data: books, isLoading } = trpc.smartBookStudent.list.useQuery();
  const { data: categories, isLoading: catLoading } = trpc.smartBookStudent.listCategories.useQuery();
  const { data: itemRules = {} } = trpc.bookAccess.getItemRules.useQuery(undefined, {
    refetchOnWindowFocus: false,
    staleTime: 15000,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedHandoutId, setExpandedHandoutId] = useState<number | null>(null);
  const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<Set<number>>(new Set());

  const loading = isLoading || catLoading;
  const getItemRule = (bookId: number | null | undefined): BookAccessItemRule => {
    if (!bookId) return "inherit";
    return (itemRules as Record<string, BookAccessItemRule>)[String(bookId)] ?? "inherit";
  };

  const goToBook = async (book: any) => {
    const bookId = Number(book.id);
    if (!Number.isInteger(bookId) || bookId <= 0) return;
    const itemRule = getItemRule(bookId);
    if (itemRule === "locked") {
      toast.error("此講義目前未開放閱讀");
      return;
    }

    const status = await utils.bookAccess.getStatus.fetch({
      bookId,
      studentCode: localStorage.getItem(BOOK_ACCESS_STUDENT_CODE_KEY) || undefined,
    });
    if (status.allowed) {
      navigate(`/tutor/chat/${bookId}?from=handouts`);
      return;
    }
    if (status.blockedReason === "student_code") {
      toast.error("此講義限班內學員閱讀，請先回首頁輸入學員編號");
      return;
    }
    toast.error("目前 IP 不在允許範圍，無法閱讀此講義");
  };

  // 講義書本： contentType === 'handout' 且 isPublic（前台只顯示已公開的）
  const allHandouts = (books ?? []).filter(b => (b as any).contentType === 'handout');

  // 搜尋過濾（書名 + 作者）
  const filteredHandouts = searchQuery.trim()
    ? allHandouts.filter(b =>
        b.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (b as any).author?.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : allHandouts;

  const toggleCategory = (categoryId: number) => {
    setCollapsedCategoryIds(prev => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  const renderHandoutItem = (book: any) => {
    const bookId = Number(book.id);
    const isExpanded = expandedHandoutId === bookId;
    const totalPages = (book as any).totalPages ?? (book as any).pageCount;
    const author = (book as any).author;
    const description = (book as any).description;
    const itemRule = (itemRules as Record<string, BookAccessItemRule>)[String(bookId)] ?? "inherit";

    return (
      <div
        key={book.id}
        className={`overflow-hidden rounded-lg border bg-white transition-all ${
          isExpanded ? "border-slate-300 shadow-sm" : "border-gray-200 hover:border-slate-300"
        }`}
      >
        <button
          type="button"
          className="flex w-full items-center gap-2 px-3 py-2 text-left"
          onClick={() => setExpandedHandoutId(isExpanded ? null : bookId)}
        >
          <div className="h-14 w-10 flex-shrink-0 overflow-hidden rounded-md">
            {book.coverImageUrl ? (
              <img src={book.coverImageUrl} alt={book.title} className="h-full w-full object-cover" />
            ) : (
              <HandoutCover title={book.title} author={author} totalPages={totalPages} compact className="rounded-md" />
            )}
          </div>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800">{book.title}</span>
          <BookAccessBadge rule={itemRule} />
          {totalPages ? (
            <span className="flex-shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">
              {totalPages} 頁
            </span>
          ) : null}
          <ChevronDown className={`h-4 w-4 flex-shrink-0 text-gray-400 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
        </button>

        {isExpanded && (
          <div className="border-t border-gray-100 bg-slate-50 px-3 py-3">
            <div className="space-y-1 text-xs text-gray-500">
              {author ? <p>老師：{author}</p> : null}
              {totalPages ? <p>頁數：共 {totalPages} 頁</p> : null}
              {description ? <p className="line-clamp-2">簡介：{description}</p> : null}
            </div>
            <div className="mt-3 flex justify-end">
              <Button size="sm" className="h-8 gap-1.5 rounded-lg" onClick={() => goToBook(book)}>
                <BookOpen className="h-4 w-4" />
                開啟講義
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="flex items-center gap-2 mb-4">
          <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
            <ChevronLeft className="w-4 h-4" />返回書架
          </button>
        </div>
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  // 按科目分組（用現有 categoryId）
  const allCats = categories ?? [];
  const handoutCategories = allCats.filter(cat =>
    allHandouts.some(b => Number((b as any).categoryId) === Number(cat.id))
  );
  const uncatHandouts = allHandouts.filter(b => !(b as any).categoryId);

  return (
    <div className="p-4 max-w-3xl mx-auto">
      {/* 頁頭 */}
      <div className="flex items-center gap-3 mb-4">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 transition-colors">
          <ChevronLeft className="w-4 h-4" />返回書架
        </button>
        <div className="flex items-center gap-2 flex-1">
          <FileText className="h-5 w-5 text-slate-500" />
          <h1 className="text-xl font-bold text-slate-800">講義專區</h1>
          <span className="text-sm text-gray-400">({allHandouts.length} 本)</span>
        </div>
      </div>

      {/* 搜尋框 */}
      <div className="relative mb-5">
        <input
          type="text"
          value={searchQuery}
          onChange={e => { setSearchQuery(e.target.value); setExpandedHandoutId(null); }}
          placeholder="搜尋書名或老師名稱..."
          className="w-full border border-gray-200 rounded-xl px-4 py-2 pl-9 text-sm focus:outline-none focus:border-slate-400"
        />
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
        {searchQuery && (
          <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">✕</button>
        )}
      </div>

      {allHandouts.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <FileText className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="text-lg">目前沒有講義</p>
          <p className="text-sm mt-1">請稍後再來查看</p>
        </div>
      ) : searchQuery.trim() ? (
        // 搜尋結果
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-2">
          {filteredHandouts.length === 0 ? (
            <div className="col-span-full text-center py-16 text-gray-400">
              <p>找不到符合的講義</p>
            </div>
          ) : filteredHandouts.map(renderHandoutItem)}
        </div>
      ) : (
        // 按科目分組顯示
        <div className="space-y-6">
          {handoutCategories.map(cat => {
            const catHandouts = allHandouts.filter(b => Number((b as any).categoryId) === Number(cat.id));
            if (catHandouts.length === 0) return null;
            const isExpanded = !collapsedCategoryIds.has(Number(cat.id));
            return (
              <div key={cat.id}>
                {/* 科目大標題 */}
                <button
                  className="w-full flex items-center gap-2 mb-3 group"
                  onClick={() => toggleCategory(Number(cat.id))}
                >
                  {renderCategoryIcon()}
                  <h2 className="text-base font-bold text-slate-700">{getCleanSmartBookCategoryName(cat)}</h2>
                  <span className="text-xs text-gray-400 ml-1">({catHandouts.length} 本)</span>
                  <div className="flex-1 h-px bg-gray-100 ml-2" />
                  <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? '' : '-rotate-90'}`} />
                </button>
                {/* 講義清單 */}
                {isExpanded && (
                  <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-2">
                    {catHandouts.map(renderHandoutItem)}
                  </div>
                )}
              </div>
            );
          })}
          {/* 未分類講義 */}
          {uncatHandouts.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="inline-flex items-center justify-center w-4 h-4">{renderCategoryIcon()}</span>
                <h2 className="text-base font-bold text-gray-600">其他講義</h2>
                <span className="text-xs text-gray-400 ml-1">({uncatHandouts.length} 本)</span>
                <div className="flex-1 h-px bg-gray-100 ml-2" />
              </div>
              <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-2">
                {uncatHandouts.map(renderHandoutItem)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ===== 書本列表頁 =====
function BookList({ onSelectBook, onGoHandouts }: { onSelectBook: (book: any) => void; onGoHandouts: () => void }) {
  const { data: books, isLoading } = trpc.smartBookStudent.list.useQuery();
  const { data: categories, isLoading: catLoading } = trpc.smartBookStudent.listCategories.useQuery();
  const { data: itemRules = {} } = trpc.bookAccess.getItemRules.useQuery(undefined, {
    refetchOnWindowFocus: false,
    staleTime: 15000,
  });
  // 第一層：選定的類科 ID（null = 顯示類科列表）
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  // 多書勾選
  const [selectedBookIds, setSelectedBookIds] = useState<Set<number>>(new Set());
  const [showMultiChat, setShowMultiChat] = useState(false);
  // 搜尋
  const [searchQuery, setSearchQuery] = useState("");

  const loading = isLoading || catLoading;
  const getItemRule = (bookId: number | null | undefined): BookAccessItemRule => {
    if (!bookId) return "inherit";
    return (itemRules as Record<string, BookAccessItemRule>)[String(bookId)] ?? "inherit";
  };

  // 過濾書本（書名 + 作者，不區分大小寫；只搜尋書本，不含講義）
  const filteredBooks = searchQuery.trim()
    ? (books ?? []).filter(b =>
        (b as any).contentType !== 'handout' && (
          b.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (b as any).author?.toLowerCase().includes(searchQuery.toLowerCase())
        )
      )
    : (books ?? []).filter(b => (b as any).contentType !== 'handout');

  if (loading) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="mb-6">
          <div className="h-7 w-36 bg-gray-200 rounded animate-pulse mb-2" />
          <div className="h-4 w-52 bg-gray-100 rounded animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white border rounded-xl p-5 animate-pulse">
              <div className="h-8 w-8 bg-gray-200 rounded mb-3" />
              <div className="h-5 w-24 bg-gray-200 rounded mb-2" />
              <div className="h-3 w-16 bg-gray-100 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 第二層：顯示選定類科下的書本清單
  // 多書問答介面
  if (showMultiChat && selectedCategoryId !== null) {
    const selectedCat = categories?.find(c => c.id === selectedCategoryId);
    const catBooks = books?.filter(b => (b as any).categoryId === selectedCategoryId) ?? [];
    const selectedBooks = catBooks.filter(b => selectedBookIds.has(b.id));
    return (
      <MultiBookChat
        books={selectedBooks}
        onBack={() => setShowMultiChat(false)}
      />
    );
  }

  if (selectedCategoryId !== null) {
    const selectedCat = categories?.find(c => c.id === selectedCategoryId);
    const catBooks = books?.filter(b => (b as any).categoryId === selectedCategoryId) ?? [];
    const isUncategorized = selectedCategoryId === -1;
    const displayBooks = isUncategorized
      ? (books?.filter(b => !(b as any).categoryId) ?? [])
      : catBooks;

    return (
      <div className="p-4 max-w-3xl mx-auto">
        {/* 頁頭列 */}
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={() => { setSelectedCategoryId(null); setSelectedBookIds(new Set()); }}
            className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            返回類科
          </button>
          <div className="flex items-center gap-2 flex-1">
            <span className="text-xl">{renderCategoryIcon()}</span>
            <h1 className="text-xl font-bold" style={{ color: selectedCat?.color ?? '#6366f1' }}>
              {getCleanSmartBookCategoryName(selectedCat)}
            </h1>
            <span className="text-sm text-gray-400">({displayBooks.length} 本)</span>
          </div>
        </div>

        {/* 多書問答提示 */}
        {displayBooks.length > 1 && (
          <div className="mb-4 p-3 bg-indigo-50 rounded-xl border border-indigo-100">
            <p className="text-xs text-indigo-600 font-medium mb-2">💡 勾選多本書，進行跨書本交叉問答</p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="text-xs"
                onClick={() => {
                  if (selectedBookIds.size === displayBooks.length) {
                    setSelectedBookIds(new Set());
                  } else {
                    setSelectedBookIds(new Set(displayBooks.map(b => b.id)));
                  }
                }}
              >
                {selectedBookIds.size === displayBooks.length ? '取消全選' : '全選'}
              </Button>
              {selectedBookIds.size >= 2 && (
                <Button
                  size="sm"
                  className="text-xs bg-indigo-600 hover:bg-indigo-700"
                  onClick={() => setShowMultiChat(true)}
                >
                  <MessageSquare className="w-3 h-3 mr-1" />
                  多書問答（{selectedBookIds.size} 本）
                </Button>
              )}
              {selectedBookIds.size === 1 && (
                <span className="text-xs text-gray-400">再勾選 1 本以上即可開始多書問答</span>
              )}
            </div>
          </div>
        )}

        {/* 書本清單（垂直清單式） */}
        {displayBooks.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
            <p className="text-lg">此類科尚無書本</p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayBooks.map((book, idx) => {
              const isChecked = selectedBookIds.has(book.id);
              return (
                <div
                  key={book.id}
                  className={`flex items-center gap-4 bg-white border rounded-xl p-4 transition-all ${
                    isChecked ? 'border-indigo-400 shadow-md bg-indigo-50/30' : 'hover:shadow-md hover:border-indigo-200'
                  }`}
                >
                  {/* 勾選框 */}
                  <button
                    className={`w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      isChecked ? 'bg-indigo-600 border-indigo-600' : 'border-gray-300 hover:border-indigo-400'
                    }`}
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedBookIds(prev => {
                        const next = new Set(prev);
                        if (next.has(book.id)) next.delete(book.id);
                        else next.add(book.id);
                        return next;
                      });
                    }}
                  >
                    {isChecked && <CheckCircle className="w-4 h-4 text-white" />}
                  </button>
                  {/* 封面縮略圖 */}
                  <div
                    className="w-14 h-20 rounded-lg overflow-hidden flex-shrink-0 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center cursor-pointer"
                    onClick={() => onSelectBook(book)}
                  >
                    {book.coverImageUrl ? (
                      <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-contain" />
                    ) : (
                      <BookOpen className="w-7 h-7 text-blue-200" />
                    )}
                  </div>
                  {/* 書本資訊 */}
                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onSelectBook(book)}>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-bold text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded-full">Vol.{idx + 1}</span>
                      <BookAccessBadge rule={getItemRule(book.id)} />
                    </div>
                    <h3 className="font-semibold text-sm hover:text-indigo-600 transition-colors line-clamp-2 leading-snug">{book.title}</h3>
                    {book.author && <p className="text-xs text-gray-400 mt-1">{book.author}</p>}
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-300 hover:text-indigo-400 flex-shrink-0 transition-colors cursor-pointer" onClick={() => onSelectBook(book)} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 第一層：按類科分組的一頁式書封網格
  const allCategories = categories ?? [];
  // 只顯示書本（非講義）
  const regularBooksAll = (books ?? []).filter(b => (b as any).contentType !== 'handout');
  const handoutBooksAll = (books ?? []).filter(b => (b as any).contentType === 'handout');
  const handoutSubCats = (categories ?? []).filter(c =>
    handoutBooksAll.some(b => Number((b as any).categoryId) === Number(c.id))
  );
  // 書架顯示的分類：只顯示有書本的分類
  const regularCategories = (categories ?? []).filter(c =>
    regularBooksAll.some(b => Number((b as any).categoryId) === Number(c.id))
  );
  const uncatBooks = regularBooksAll.filter(b => !Number((b as any).categoryId));

  const totalBooks = regularBooksAll.length;

  // 搜尋結果頁
  if (searchQuery.trim()) {
    return (
      <div className="p-4 max-w-4xl mx-auto">
        <div className="mb-4">
          <h1 className="text-xl font-bold flex items-center gap-2 mb-3">
            <BookOpen className="w-6 h-6 text-blue-600" />
            智能書本
          </h1>
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="搜尋書名或作者..."
              className="w-full border border-gray-200 rounded-xl px-4 py-2 pl-9 text-sm focus:outline-none focus:border-indigo-400"
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">✕</button>
            )}
          </div>
        </div>
        {filteredBooks.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
            <p className="text-lg">找不到符合的書本</p>
            <p className="text-sm mt-1">請嘗試其他關鍵字</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBooks.map(book => (
              <div
                key={book.id}
                className="flex items-center gap-4 bg-white border rounded-xl p-4 hover:shadow-md hover:border-indigo-200 transition-all cursor-pointer"
                onClick={() => onSelectBook(book)}
              >
                <div className="w-14 h-20 rounded-lg overflow-hidden flex-shrink-0 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
                  {book.coverImageUrl ? (
                    <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-contain" />
                  ) : (
                    <BookOpen className="w-7 h-7 text-blue-200" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="mb-1">
                    <BookAccessBadge rule={getItemRule(book.id)} />
                  </div>
                  <h3 className="font-semibold text-sm hover:text-indigo-600 transition-colors line-clamp-2 leading-snug">{book.title}</h3>
                  {(book as any).author && <p className="text-xs text-gray-400 mt-1">{(book as any).author}</p>}
                </div>
                <ChevronRight className="w-5 h-5 text-gray-300 flex-shrink-0" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 max-w-4xl mx-auto">
      {/* 標題 */}
      <div className="mb-6">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-blue-600" />
          智能書本
        </h1>
        <p className="text-gray-500 text-xs mt-1">點擊書封，開始 AI 引導式學習</p>
        {/* 搜尋框 */}
        <div className="relative mt-3">
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="搜尋書名或作者..."
            className="w-full border border-gray-200 rounded-xl px-4 py-2 pl-9 text-sm focus:outline-none focus:border-indigo-400"
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs">✕</button>
          )}
        </div>
      </div>

      {totalBooks === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="text-lg">目前沒有可用的書本</p>
          <p className="text-sm mt-1">請稍後再來查看</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* 講義專區入口卡片 */}
          {handoutBooksAll.length > 0 && (
            <div
              className="flex items-center gap-4 bg-white border border-gray-200 rounded-2xl p-4 cursor-pointer hover:shadow-md hover:border-slate-300 transition-all"
              onClick={onGoHandouts}
            >
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">
                <FileText className="h-6 w-6 text-slate-600" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="font-bold text-slate-800 text-base">講義專區</h2>
                <p className="text-xs text-gray-500 mt-0.5">共 {handoutBooksAll.length} 本講義{handoutSubCats.length > 0 ? `，涉及 ${handoutSubCats.length} 個科目` : ''}，點擊瀏覽</p>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-300 flex-shrink-0" />
            </div>
          )}
          {/* 按類科分組顯示（只顯示書本） */}
          {regularCategories.map(cat => {
            const catBooks = (regularBooksAll.filter(b => Number((b as any).categoryId) === Number(cat.id)))
              .sort((a, b) => ((a as any).sortOrder ?? 0) - ((b as any).sortOrder ?? 0));
            if (catBooks.length === 0) return null;
            const regularBooks = catBooks;
            return (
              <div key={cat.id}>
                {/* 類科大標題 */}
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xl">{renderCategoryIcon()}</span>
                  <h2 className="text-base font-bold" style={{ color: cat.color }}>
                    {getCleanSmartBookCategoryName(cat)}
                  </h2>
                  <span className="text-xs text-gray-400 ml-1">{catBooks.length} 本</span>
                  <div className="flex-1 h-px bg-gray-100 ml-2" />
                </div>
                {/* 書本區：卡片格 */}
                {regularBooks.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                    {regularBooks.map(book => (
                      <div
                        key={book.id}
                        className="cursor-pointer group"
                        onClick={() => onSelectBook(book)}
                      >
                        <div className="aspect-[3/4] rounded-lg overflow-hidden bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center shadow-sm group-hover:shadow-md transition-shadow">
                          {book.coverImageUrl ? (
                            <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-contain" />
                          ) : (
                            <BookOpen className="w-8 h-8 text-blue-200" />
                          )}
                        </div>
                        <div className="mt-1">
                          <BookAccessBadge rule={getItemRule(book.id)} />
                        </div>
                        <p className="text-xs font-medium mt-1.5 leading-snug line-clamp-2 text-gray-700 group-hover:text-indigo-600 transition-colors">{book.title}</p>
                        {book.author && <p className="text-xs text-gray-400 mt-0.5 truncate">{book.author}</p>}
                      </div>
                    ))}
                  </div>
                )}

              </div>
            );
          })}
          {/* 未分類的書本 */}
          {uncatBooks.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xl">📂</span>
                <h2 className="text-base font-bold text-gray-600">其他書本</h2>
                <span className="text-xs text-gray-400 ml-1">{uncatBooks.length} 本</span>
                <div className="flex-1 h-px bg-gray-100 ml-2" />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                {uncatBooks.map(book => (
                  <div
                    key={book.id}
                    className="cursor-pointer group"
                    onClick={() => onSelectBook(book)}
                  >
                    <div className="aspect-[3/4] rounded-lg overflow-hidden bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center shadow-sm group-hover:shadow-md transition-shadow">
                      {book.coverImageUrl ? (
                        <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-contain" />
                      ) : (
                        <BookOpen className="w-8 h-8 text-gray-300" />
                      )}
                    </div>
                    <div className="mt-1">
                      <BookAccessBadge rule={getItemRule(book.id)} />
                    </div>
                    <p className="text-xs font-medium mt-1.5 leading-snug line-clamp-2 text-gray-700 group-hover:text-indigo-600 transition-colors">{book.title}</p>
                    {book.author && <p className="text-xs text-gray-400 mt-0.5 truncate">{book.author}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ===== 購書驗證關卡 =====
function PurchaseVerification({
  book,
  onVerified,
  onBack,
}: {
  book: any;
  onVerified: () => void;
  onBack: () => void;
}) {
  const [step, setStep] = useState<"intro" | "quiz" | "success" | "suspended" | "locked">("intro");
  const [verifyBonusCredits, setVerifyBonusCredits] = useState<number>(0);
  const [verifyNewDailyBalance, setVerifyNewDailyBalance] = useState<number>(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [verificationId, setVerificationId] = useState<number | null>(null);
  const [quizData, setQuizData] = useState<{ question: string; page: number; options: string[]; optionLabels: string[]; purchaseUrl?: string | null } | null>(null);
  const [error, setError] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState<number>(3);
  const [suspendedUntil, setSuspendedUntil] = useState<Date | null>(null);
  const [lockedPurchaseUrl, setLockedPurchaseUrl] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [changeCount, setChangeCount] = useState<number>(0);
  const MAX_CHANGE_COUNT = 2;
  const [correctRoundCount, setCorrectRoundCount] = useState<number>(0);
  const REQUIRED_CORRECT = 2;

  // 快速通關密碼
  const [showBypass, setShowBypass] = useState(false);
  const [bypassInput, setBypassInput] = useState("");
  const [bypassError, setBypassError] = useState("");
  const bypassVerification = trpc.smartBookStudent.bypassVerification.useMutation({
    onSuccess: () => {
      onVerified();
    },
    onError: (err) => {
      setBypassError(err.message || "密碼錯誤，請再試一次");
    },
  });

  // 暫停倒數計時
  useEffect(() => {
    if (!suspendedUntil) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((suspendedUntil.getTime() - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining <= 0) {
        setSuspendedUntil(null);
        setStep("quiz");
        setError("");
        setAttemptsLeft(3);
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [suspendedUntil]);

  const getQuiz = trpc.smartBookStudent.getVerificationQuestion.useMutation({
    onSuccess: (data) => {
      setVerificationId(data.verificationId);
      setQuizData({ question: data.question, page: data.page, options: data.options || [], optionLabels: data.optionLabels || ["A","B","C","D"], purchaseUrl: data.purchaseUrl });
      // 換題後重置換題次數（新題目）
      if (data.changeCount !== undefined) setChangeCount(data.changeCount);
      // 保留已答對次數
      if (data.correctRoundCount !== undefined) setCorrectRoundCount(data.correctRoundCount);
      setStep("quiz");
    },
    onError: (err) => {
      // 換題次數超限時顯示提示
      toast.error(err.message);
    },
  });

  const submitAnswer = trpc.smartBookStudent.submitVerification.useMutation({
    onSuccess: (data: any) => {
      if (data.passed) {
        setCorrectRoundCount(REQUIRED_CORRECT);
        // 取得獎勵點數資訊（由 completeChapterVerification 或 submitVerification 回傳）
        if (data.bonusCredits) setVerifyBonusCredits(data.bonusCredits);
        if (data.newDailyBalance !== undefined) setVerifyNewDailyBalance(data.newDailyBalance);
        setStep("success");
        setTimeout(onVerified, 2500);
      } else if (data.needsNextQuestion) {
        // 答對了但還不夠次數，自動出下一題
        const newCount = data.correctRoundCount || 0;
        setCorrectRoundCount(newCount);
        setError("");
        setSelectedOption(null);
        setAttemptsLeft(3);
        setChangeCount(0);
        // 自動取得下一題（傳入舊 verificationId 讓後端能讀取 correctRoundCount）
        toast.success(`答對！（${newCount}/${REQUIRED_CORRECT}）請繼續作答第 ${newCount + 1} 題`);
        getQuiz.mutate({ bookId: data.bookId, verificationId: verificationId ?? undefined });
      } else if (data.locked) {
        setLockedPurchaseUrl(data.purchaseUrl || null);
        setStep("locked");
      } else if (data.suspended) {
        setSuspendedUntil(new Date(data.suspendedUntil));
        setStep("suspended");
      } else {
        const left = data.attemptsLeft ?? 0;
        setAttemptsLeft(left);
        setError(data.hint || "答案不正確，請再試一次。");
        setSelectedOption(null);
      }
    },
    onError: (err) => {
      setError(err.message);
    },
  });

  const showPurchaseLink = book.verificationMode === "purchase_link" || book.verificationMode === "both";
  const showAiQuiz = book.verificationMode === "ai_quiz" || book.verificationMode === "both";

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg max-w-md w-full overflow-hidden">
        {/* 書本封面 */}
        <div className="h-32 bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center relative">
          {book.coverImageUrl ? (
            <img src={book.coverImageUrl} alt={book.title} className="h-full w-full object-cover opacity-50" />
          ) : null}
          <div className="absolute inset-0 flex items-center justify-center">
            <BookOpen className="w-12 h-12 text-white opacity-80" />
          </div>
        </div>

        <div className="p-6">
          <h2 className="font-bold text-lg mb-1">{book.title}</h2>
          {book.author && <p className="text-sm text-gray-500 mb-4">{book.author}</p>}

          {step === "intro" && (
            <div className="space-y-4">
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <Lock className="w-5 h-5 text-orange-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium text-sm text-orange-800">此書本需要購書驗證</p>
                    <p className="text-xs text-orange-600 mt-1">
                      為了確認您已購買此書，請完成以下驗證步驟。
                    </p>
                  </div>
                </div>
              </div>

              {showPurchaseLink && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">尚未購書？</p>
                  {book.purchaseUrl ? (
                    <a
                      href={book.purchaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      前往購書
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <div className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-gray-100 text-gray-400 rounded-lg text-sm border border-dashed border-gray-300">
                      <ShoppingCart className="w-4 h-4" />
                      購書連結尚未設定（請聯絡老師）
                    </div>
                  )}
                </div>
              )}

              {showAiQuiz && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">
                    {showPurchaseLink ? "已購書？進行驗證：" : "請完成驗證："}
                  </p>
                  <Button
                    className="w-full"
                    onClick={() => getQuiz.mutate({ bookId: book.id })}
                    disabled={getQuiz.isPending}
                  >
                    {getQuiz.isPending ? (
                      <><Loader2 className="w-4 h-4 animate-spin mr-2" />準備驗證題目...</>
                    ) : (
                      <><CheckCircle className="w-4 h-4 mr-2" />開始購書驗證</>
                    )}
                  </Button>
                </div>
              )}

              {/* 快速通關密碼區塊 */}
              {book.hasBypassPassword && (
                <div className="border-t border-gray-100 pt-4">
                  {!showBypass ? (
                    <button
                      onClick={() => setShowBypass(true)}
                      className="w-full text-xs text-gray-400 hover:text-gray-600 flex items-center justify-center gap-1 py-1"
                    >
                      <Zap className="w-3 h-3" />
                      有通關密碼?
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-gray-500 font-medium flex items-center gap-1">
                        <Zap className="w-3 h-3 text-yellow-500" />
                        輸入快速通關密碼
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={bypassInput}
                          onChange={e => { setBypassInput(e.target.value); setBypassError(""); }}
                          placeholder="輸入密碼..."
                          className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-400"
                          onKeyDown={e => e.key === 'Enter' && bypassInput.trim() && bypassVerification.mutate({ bookId: book.id, password: bypassInput.trim() })}
                        />
                        <Button
                          size="sm"
                          onClick={() => bypassVerification.mutate({ bookId: book.id, password: bypassInput.trim() })}
                          disabled={!bypassInput.trim() || bypassVerification.isPending}
                        >
                          {bypassVerification.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "確認"}
                        </Button>
                      </div>
                      {bypassError && <p className="text-xs text-red-500">{bypassError}</p>}
                    </div>
                  )}
                </div>
              )}

              <Button variant="ghost" className="w-full text-sm" onClick={onBack}>
                返回書本列表
              </Button>
            </div>
          )}

          {step === "quiz" && quizData && (
            <div className="space-y-4">
              {/* 驗證進度指示器 */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500 font-medium">驗證進度</span>
                <div className="flex items-center gap-2">
                  {Array.from({ length: REQUIRED_CORRECT }).map((_, i) => (
                    <div key={i} className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all ${
                      i < correctRoundCount
                        ? 'bg-green-500 border-green-500 text-white'
                        : i === correctRoundCount
                        ? 'bg-blue-50 border-blue-400 text-blue-600'
                        : 'bg-gray-50 border-gray-200 text-gray-400'
                    }`}>
                      {i < correctRoundCount ? '✓' : i + 1}
                    </div>
                  ))}
                  <span className="text-sm font-semibold text-gray-700 ml-1">{correctRoundCount}/{REQUIRED_CORRECT}</span>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <p className="text-xs text-blue-600 font-medium mb-2">
                  📖 請翻開書本找到相關內容回答以下問題：
                </p>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">{quizData.question}</p>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-red-600">{error}</p>
                    {attemptsLeft > 0 && (
                      <p className="text-xs text-orange-600 mt-1 font-medium">
                        ⚠️ 還有 {attemptsLeft} 次機會，答錯 3 次將暫停 3 分鐘
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* ABCD 選項按鈕 */}
              {quizData.options && quizData.options.length > 0 ? (
                <div className="space-y-2">
                  {quizData.options.map((opt, idx) => {
                    const label = quizData.optionLabels?.[idx] || String.fromCharCode(65 + idx);
                    const isSelected = selectedOption === opt;
                    return (
                      <button
                        key={idx}
                        onClick={() => setSelectedOption(opt)}
                        className={`w-full text-left px-4 py-3 rounded-lg border-2 text-sm transition-all ${
                          isSelected
                            ? "border-blue-500 bg-blue-50 text-blue-800 font-medium"
                            : "border-gray-200 bg-white text-gray-700 hover:border-blue-300 hover:bg-blue-50"
                        }`}
                      >
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold mr-2 ${
                          isSelected ? "bg-blue-500 text-white" : "bg-gray-100 text-gray-600"
                        }`}>{label}</span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <Input
                  value={selectedOption || ""}
                  onChange={e => setSelectedOption(e.target.value)}
                  placeholder="請輸入您的答案..."
                  className="text-sm"
                />
              )}

              <Button
                className="w-full text-sm"
                onClick={() => verificationId && selectedOption && submitAnswer.mutate({ verificationId, answer: selectedOption })}
                disabled={!selectedOption || submitAnswer.isPending || !verificationId}
              >
                {submitAnswer.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : "提交答案"}
              </Button>
            </div>
          )}

          {step === "suspended" && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto">
                <span className="text-3xl">⏸️</span>
              </div>
              <div>
                <p className="font-bold text-lg text-orange-700">請先休息一下</p>
                <p className="text-sm text-gray-500 mt-1">連續答錯 3 次，請稍待後再試</p>
              </div>
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
                <p className="text-3xl font-mono font-bold text-orange-600">
                  {Math.floor(countdown / 60).toString().padStart(2, '0')}:{(countdown % 60).toString().padStart(2, '0')}
                </p>
                <p className="text-xs text-orange-500 mt-1">倒數計時，時間到自動恢復</p>
              </div>
              <p className="text-xs text-gray-400">💡 趁這段時間翻閱書本，找找答案吧！</p>
            </div>
          )}

          {step === "locked" && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto">
                <Lock className="w-8 h-8 text-red-500" />
              </div>
              <div>
                <p className="font-bold text-lg text-red-700">今日驗證已鎖定</p>
                <p className="text-sm text-gray-500 mt-1">連續兩輪驗證失敗，請明天再來試試</p>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-left">
                <p className="text-sm font-medium text-amber-800 mb-2">💡 溫馨提醒</p>
                <p className="text-xs text-amber-700 leading-relaxed">
                  驗證題目來自書本內容，需要實際翻閱書本才能作答。
                  建議購買正版書籍，支持作者的辛勤創作！
                </p>
              </div>
              {lockedPurchaseUrl && (
                <a
                  href={lockedPurchaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 px-4 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  <ShoppingCart className="w-4 h-4" />
                  前往購書
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <Button variant="ghost" className="w-full text-sm" onClick={onBack}>
                返回書本列表
              </Button>
            </div>
          )}

          {step === "success" && (
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-10 h-10 text-green-500" />
              </div>
              <p className="font-bold text-lg text-green-700">驗證成功！🎉</p>
              {verifyBonusCredits > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mx-2">
                  <p className="text-amber-700 font-semibold text-sm">🎁 獲得 {verifyBonusCredits} 點今日提問點數</p>
                  <p className="text-amber-600 text-xs mt-1">今日剩餘：{verifyNewDailyBalance} 點（每天午夜歸零）</p>
                </div>
              )}
              <p className="text-sm text-gray-500">正在進入書本...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ===== 測驗模組元件 =====
type QuizQuestion = {
  id: number;
  chapterId: number;
  question: string;
  options: string[];
  correctIndex: number;
  hint?: string | null;
  sourceInfo?: string | null;
  quizMode?: string | null;
};

type QuizMode = 'select' | 'doing' | 'result';


export default function SmartBooks() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const [location] = useLocation();
  const [bookIpLockTest, setBookIpLockTest] = useState(false);

  // 讀取 URL query 參數，支援 ?view=handouts 直接進入講義專區
  const initialView = (() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'handouts') return 'handouts' as const;
    }
    return 'list' as const;
  })();

  // 偵測是否從首頁進入（from=home 參數）
  const fromHome = (() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('from') === 'home';
    }
    return false;
  })();

  const [view, setView] = useState<"list" | "verify" | "detail" | "chapter" | "handouts">(initialView);
  const [selectedBook, setSelectedBook] = useState<any>(null);
  const [selectedChapter, setSelectedChapter] = useState<any>(null);

  useEffect(() => {
    setBookIpLockTest(localStorage.getItem(BOOK_IP_LOCK_TEST_KEY) === "true");
  }, []);

  const enterBookMutation = trpc.smartBookLearning.enterBook.useMutation({
    onSuccess: (data) => {
      if (data.granted && data.credits > 0) {
        toast.success(`🎉 首次解鎖此書！贈送你 ${data.credits} 點，可用來向 AI 提問`);
      }
    },
  });

  const handleSelectBook = (book: any) => {
    setSelectedBook(book);
    // 驗證已移除，直接進入書本
    setView("detail");
    // 觸發首次解鎖贈點（已解鎖過則自動跳過）
    enterBookMutation.mutate({ bookId: book.id });
  };

  if (view === "chapter" && selectedBook && selectedChapter) {
    return (
      <ChapterLearning
        key={selectedChapter.id}
        book={selectedBook}
        chapter={selectedChapter}
        onBack={() => setView("detail")}
        isAdmin={(user as any)?.role === "admin"}
      />
    );
  }

  if (view === "detail" && selectedBook) {
    return (
      <BookDetail
        book={selectedBook}
        onBack={() => {
          utils.smartBookStudent.list.invalidate();
          setView("list");
        }}
        onSelectChapter={(chapter) => {
          setSelectedChapter(chapter);
          setView("chapter");
        }}
        isAdmin={(user as any)?.role === "admin"}
      />
    );
  }

  if (view === "handouts" && bookIpLockTest) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950">
        <section className="mx-auto max-w-lg rounded-lg border border-amber-200 bg-white p-6 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-amber-700">
            <ShieldAlert className="h-5 w-5" />
            <h1 className="text-lg font-semibold">IP 限制測試中</h1>
          </div>
          <p className="text-sm leading-6 text-slate-600">
            上課講義目前模擬為「只允許指定 IP / 公司或教室網路閱讀」，此裝置不在允許名單內。
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { window.location.href = "/"; }}>
              回首頁
            </Button>
            <Button
              type="button"
              onClick={() => {
                localStorage.setItem(BOOK_IP_LOCK_TEST_KEY, "false");
                setBookIpLockTest(false);
              }}
            >
              關閉測試
            </Button>
          </div>
        </section>
      </main>
    );
  }

  if (view === "handouts") {
    return (
      <HandoutList
        onBack={() => {
          if (fromHome) {
            window.location.href = '/';
          } else {
            setView("list");
          }
        }}
      />
    );
  }

  return <BookList onSelectBook={handleSelectBook} onGoHandouts={() => setView("handouts")} />;
}
