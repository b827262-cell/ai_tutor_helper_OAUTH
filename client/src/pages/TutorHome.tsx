import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, BookOpen, GraduationCap, User, ChevronRight, Loader2, FileText, Brain, History, ClipboardList } from "lucide-react";
import { Streamdown } from "streamdown";

// 預設封面顏色（無封面時使用）
const COVER_COLORS = [
  "from-blue-500 to-blue-700",
  "from-emerald-500 to-emerald-700",
  "from-purple-500 to-purple-700",
  "from-orange-500 to-orange-700",
  "from-rose-500 to-rose-700",
  "from-cyan-500 to-cyan-700",
  "from-indigo-500 to-indigo-700",
  "from-amber-500 to-amber-700",
];

function getColorByIndex(index: number) {
  return COVER_COLORS[index % COVER_COLORS.length];
}

interface Book {
  id: number | null;
  title: string | null;
  author: string | null;
  coverImageUrl: string | null;
  examType: string | null;
  subjectId: number | null;
}

function BookCard({ book, index }: { book: Book; index: number }) {
  const [, navigate] = useLocation();
  if (!book.id) return null;
  const color = getColorByIndex(index);

  return (
    <div
      className="cursor-pointer group rounded-xl overflow-hidden border border-border hover:border-primary/50 transition-all duration-200 hover:shadow-lg hover:-translate-y-1 bg-card"
      onClick={() => navigate(`/tutor/chat/${book.id}`)}
    >
      {/* 封面圖 */}
      <div className="relative aspect-[3/4] overflow-hidden">
        {book.coverImageUrl ? (
          <img
            src={book.coverImageUrl}
            alt={book.title ?? "書本封面"}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className={`w-full h-full bg-gradient-to-br ${color} flex flex-col items-center justify-center p-4`}>
            <BookOpen className="w-12 h-12 text-white/80 mb-3" />
            <p className="text-white font-bold text-center text-sm leading-tight line-clamp-4">
              {book.title}
            </p>
          </div>
        )}
        {/* 懸停遮罩 */}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-all duration-200 flex items-center justify-center">
          <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-white/90 rounded-full px-4 py-2 flex items-center gap-2 text-sm font-medium text-gray-800">
            <GraduationCap className="w-4 h-4" />
            開始提問
          </div>
        </div>
      </div>
      {/* 書本資訊 */}
      <div className="p-3">
        <h3 className="font-semibold text-sm text-foreground line-clamp-2 leading-tight mb-1">
          {book.title}
        </h3>
        {book.author && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <User className="w-3 h-3" />
            <span className="truncate">{book.author}</span>
          </div>
        )}
        {book.examType && (
          <Badge variant="secondary" className="mt-2 text-xs">
            {book.examType}
          </Badge>
        )}
      </div>
    </div>
  );
}

export default function TutorHome() {
  const { user, isLoading: authLoading } = useAuth();
  const [, navigate] = useLocation();
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);

  // 取得類科列表
  const { data: subjects = [], isLoading: subjectsLoading } = trpc.tutorPublic.getSubjects.useQuery(
    undefined,
    { enabled: !!user }
  );

  // 取得書本列表（依類科篩選）
  const { data: books = [], isLoading: booksLoading } = trpc.tutorPublic.getBooksBySubject.useQuery(
    { subjectId: selectedSubjectId ?? undefined },
    { enabled: !!user }
  );

  // 搜尋書本
  const { data: searchResults = [], isLoading: searchLoading } = trpc.tutorPublic.searchBooks.useQuery(
    { keyword: searchKeyword },
    { enabled: !!user && searchKeyword.trim().length > 0 }
  );

  // 取得類科關聯考題
  const { data: examSources = [] } = trpc.tutorPublic.getExamSourcesBySubject.useQuery(
    { subjectId: selectedSubjectId! },
    { enabled: !!user && selectedSubjectId !== null }
  );

  // 顯示的書本（搜尋優先，否則依類科）
  const displayBooks = useMemo(() => {
    if (searchKeyword.trim()) return searchResults;
    return books;
  }, [searchKeyword, searchResults, books]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-6 px-4">
        <div className="text-center">
          <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <GraduationCap className="w-10 h-10 text-primary" />
          </div>
          <h1 className="text-3xl font-bold text-foreground mb-2">iBrain AI 助教</h1>
          <p className="text-muted-foreground text-lg mb-6">
            精準搜尋講義頁碼，讓學習更有效率
          </p>
          <Button size="lg" onClick={() => navigate("/")}>
            登入開始使用
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* 頂部 Hero 區域 */}
      <div className="bg-gradient-to-br from-primary/10 via-primary/5 to-background border-b border-border">
        <div className="max-w-6xl mx-auto px-4 py-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center">
              <GraduationCap className="w-5 h-5 text-primary-foreground" />
            </div>
            <h1 className="text-2xl font-bold text-foreground">iBrain AI 助教</h1>
          </div>
          <p className="text-muted-foreground mb-6 ml-13">
            選擇書本，直接提問——AI 精準搜尋講義頁碼，對照考古題，給你最準確的答案
          </p>
          {/* 搜尋欄 */}
          <div className="relative max-w-2xl">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <Input
              className="pl-12 h-12 text-base rounded-xl border-border/60 bg-background shadow-sm"
              placeholder="搜尋科目、老師名稱..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
            {searchLoading && (
              <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* 類科 Tab（搜尋時隱藏） */}
        {!searchKeyword.trim() && (
          <div className="flex gap-2 flex-wrap mb-6">
            <button
              onClick={() => setSelectedSubjectId(null)}
              className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                selectedSubjectId === null
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              全部
            </button>
            {subjectsLoading ? (
              <div className="flex gap-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-9 w-20 rounded-full bg-muted animate-pulse" />
                ))}
              </div>
            ) : (
              subjects.map((subject) => (
                <button
                  key={subject.id}
                  onClick={() => setSelectedSubjectId(subject.id)}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-all flex items-center gap-1 ${
                    selectedSubjectId === subject.id
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  <span>{subject.iconEmoji}</span>
                  <span>{subject.name}</span>
                </button>
              ))
            )}
          </div>
        )}

        {/* 搜尋結果標題 */}
        {searchKeyword.trim() && (
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-muted-foreground">
              搜尋「<span className="text-foreground font-medium">{searchKeyword}</span>」的結果
              {!searchLoading && `，共 ${displayBooks.length} 本`}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setSearchKeyword("")}>
              清除搜尋
            </Button>
          </div>
        )}

        {/* 考題練習區塊（選定類科且非搜尋狀態） */}
        {selectedSubjectId !== null && !searchKeyword.trim() && (examSources as any[]).length > 0 && (
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <ClipboardList className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">考題練習</h2>
            </div>
            <div className="flex flex-wrap gap-3">
              {(examSources as any[]).map((src) => {
                const icon = src.sourceType === 'real_exam' ? <FileText className="w-4 h-4" /> :
                             src.sourceType === 'ai_exam' ? <Brain className="w-4 h-4" /> :
                             <History className="w-4 h-4" />;
                const href = src.sourceType === 'real_exam'
                  ? `/exam/real/${src.sourceId}`
                  : src.sourceType === 'ai_exam'
                  ? `/exam/practice/${src.sourceId}`
                  : `/exam/past/${src.sourceId}`;
                return (
                  <button
                    key={src.linkId}
                    onClick={() => navigate(href)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card hover:border-primary/50 hover:shadow-md transition-all text-sm font-medium text-foreground group"
                  >
                    <span className="text-primary group-hover:scale-110 transition-transform">{icon}</span>
                    <div className="text-left">
                      <p className="font-medium line-clamp-1">{src.displayName}</p>
                      <p className="text-xs text-muted-foreground">{src.typeLabel}{src.questionCount ? ` · ${src.questionCount} 題` : ''}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground ml-auto group-hover:text-primary transition-colors" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 書本列表 */}
        {booksLoading && !searchKeyword ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="rounded-xl overflow-hidden border border-border">
                <div className="aspect-[3/4] bg-muted animate-pulse" />
                <div className="p-3 space-y-2">
                  <div className="h-4 bg-muted animate-pulse rounded" />
                  <div className="h-3 bg-muted animate-pulse rounded w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : displayBooks.length === 0 ? (
          <div className="text-center py-20">
            <BookOpen className="w-16 h-16 text-muted-foreground/30 mx-auto mb-4" />
            <p className="text-muted-foreground text-lg">
              {searchKeyword.trim()
                ? "找不到相關書本"
                : selectedSubjectId
                ? "此類科尚未關聯任何書本"
                : "尚未有可用的書本"}
            </p>
            {!searchKeyword.trim() && !selectedSubjectId && (
              <p className="text-muted-foreground text-sm mt-2">
                請聯絡管理員設定類科和書本
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {displayBooks.map((book, index) => (
              <BookCard key={book.id ?? index} book={book} index={index} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
