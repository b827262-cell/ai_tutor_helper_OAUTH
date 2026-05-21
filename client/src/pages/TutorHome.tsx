import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Search, GraduationCap, User, ChevronLeft,
  Loader2, FileText, Brain, History, Layers,
} from "lucide-react";

// 簡單書本 SVG 圖示（線條風格）
function BookIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 80" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      {/* 書脊 */}
      <rect x="8" y="4" width="8" height="72" rx="2" fill="currentColor" opacity="0.15" />
      {/* 書封 */}
      <rect x="8" y="4" width="48" height="72" rx="3" stroke="currentColor" strokeWidth="3" fill="none" />
      {/* 書脊線 */}
      <line x1="16" y1="4" x2="16" y2="76" stroke="currentColor" strokeWidth="2" opacity="0.4" />
      {/* 書頁線條 */}
      <line x1="24" y1="22" x2="48" y2="22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
      <line x1="24" y1="32" x2="48" y2="32" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
      <line x1="24" y1="42" x2="40" y2="42" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

// ===== 第一層：大類科卡片列表 =====
function SubjectList({
  onSelectSubject,
}: {
  onSelectSubject: (subject: { id: number; name: string; iconEmoji: string | null }) => void;
}) {
  const { user } = useAuth();
  const [searchKeyword, setSearchKeyword] = useState("");
  const [, navigate] = useLocation();

  const { data: subjects = [], isLoading: subjectsLoading } = trpc.tutorPublic.getSubjects.useQuery(
    undefined,
    { enabled: !!user }
  );
  const { data: searchResults = [], isLoading: searchLoading } = trpc.tutorPublic.searchBooks.useQuery(
    { keyword: searchKeyword },
    { enabled: !!user && searchKeyword.trim().length > 0 }
  );

  return (
    <div className="min-h-screen bg-white">
      {/* 頂部 Hero */}
      <div className="border-b border-gray-100 bg-white">
        <div className="max-w-4xl mx-auto px-4 py-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center">
              <GraduationCap className="w-5 h-5 text-primary-foreground" />
            </div>
            <h1 className="text-xl font-bold text-foreground">iBrain AI 助教</h1>
          </div>
          <p className="text-muted-foreground text-sm ml-12 mb-5">
            選擇書本，直接提問——AI 精準搜尋講義頁碼，對照考古題，給你最準確的答案
          </p>
          {/* 搜尋欄 */}
          <div className="relative max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              className="pl-10 h-10 text-sm rounded-lg border-gray-200 bg-white"
              placeholder="搜尋科目、老師名稱..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
            {searchLoading && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
            )}
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6">
        {searchKeyword.trim() ? (
          <>
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm text-muted-foreground">
                搜尋「<span className="text-foreground font-medium">{searchKeyword}</span>」，共 {searchResults.length} 本
              </p>
              <Button variant="ghost" size="sm" onClick={() => setSearchKeyword("")}>清除</Button>
            </div>
            {searchResults.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <BookIcon className="w-16 h-20 mx-auto mb-3 text-gray-200" />
                <p>找不到相關書本</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-5">
                {searchResults.map((book) => (
                  <button
                    key={book.id}
                    onClick={() => navigate(`/tutor/chat/${book.id}`)}
                    className="group flex flex-col items-center text-left"
                  >
                    <div className="w-full aspect-[3/4] rounded-xl border border-gray-100 bg-gray-50 group-hover:border-primary/30 group-hover:bg-primary/5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-sm flex items-center justify-center">
                      {book.coverImageUrl ? (
                        <img src={book.coverImageUrl} alt={book.title ?? ''} className="w-full h-full object-contain rounded-xl" />
                      ) : (
                        <BookIcon className="w-12 h-16 text-gray-400 group-hover:text-primary transition-colors" />
                      )}
                    </div>
                    <div className="mt-2 w-full">
                      <p className="font-semibold text-sm text-foreground line-clamp-2 leading-snug">{book.title}</p>
                      {book.author && <p className="text-xs text-muted-foreground mt-0.5">{book.author}</p>}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {subjectsLoading ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="aspect-[3/4] rounded-xl bg-gray-100 animate-pulse" />
                ))}
              </div>
            ) : subjects.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <BookIcon className="w-16 h-20 mx-auto mb-3 text-gray-200" />
                <p>目前沒有可用的類科</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-5">
                {subjects.map((subject) => (
                  <button
                    key={subject.id}
                    onClick={() => onSelectSubject(subject)}
                    className="group flex flex-col items-center text-left"
                  >
                    {/* 書本圖示區（無底色） */}
                    <div className="w-full aspect-[3/4] rounded-xl border border-gray-100 bg-gray-50 group-hover:border-primary/30 group-hover:bg-primary/5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-sm flex flex-col items-center justify-center gap-1 px-2">
                      <span className="text-3xl">{subject.iconEmoji ?? '📚'}</span>
                    </div>
                    {/* 文字只在下方顯示一次 */}
                    <div className="mt-2 w-full">
                      <p className="font-bold text-base text-foreground leading-snug">{subject.name}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ===== 第二層：老師大卡片（點擊直接進入問答） =====
function TeacherList({
  subject,
  onBack,
}: {
  subject: { id: number; name: string; iconEmoji: string | null };
  onBack: () => void;
}) {
  const { user } = useAuth();
  const { data, isLoading } = trpc.tutorPublic.getSubjectWithTeachers.useQuery(
    { subjectId: subject.id },
    { enabled: !!user }
  );
  const { data: examSources = [] } = trpc.tutorPublic.getExamSourcesBySubject.useQuery(
    { subjectId: subject.id },
    { enabled: !!user }
  );
  const [, navigate] = useLocation();

  const teachers = data?.teachers ?? [];

  // 永遠顯示老師卡片，不自動跳轉

  return (
    <div className="min-h-screen bg-white">
      {/* 頂部 */}
      <div className="border-b border-gray-100 bg-white">
        <div className="max-w-4xl mx-auto px-4 py-5">
          <button
            onClick={onBack}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            返回
          </button>
          <div className="flex items-center gap-3">
            <span className="text-2xl">{subject.iconEmoji ?? '📚'}</span>
            <h1 className="text-xl font-bold text-foreground">{subject.name}</h1>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-8">
        {isLoading ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="aspect-[3/4] rounded-xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* 老師卡片 */}
            {teachers.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-5">
                {teachers.map((teacher: any) => {
                  const bookIds = teacher.books.map((b: any) => b.id);
                  const handleClick = () => {
                    const params = new URLSearchParams({
                      subjectName: subject.name,
                      label: teacher.name,
                    });
                    if (bookIds.length > 1) {
                      params.set('multiIds', bookIds.join(','));
                    }
                    navigate(`/tutor/chat/${bookIds[0]}?${params.toString()}`);
                  };
                  return (
                    <button
                      key={teacher.name}
                      onClick={handleClick}
                      className="group flex flex-col items-center text-left"
                    >
                      <div className="w-full aspect-[3/4] rounded-xl border border-gray-100 bg-gray-50 group-hover:border-primary/30 group-hover:bg-primary/5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-sm flex flex-col items-center justify-center gap-2 px-2">
                        {teacher.coverImageUrl ? (
                          <img src={teacher.coverImageUrl} alt={teacher.name} className="w-full h-full object-contain rounded-xl" />
                        ) : (
                          <>
                            <BookIcon className="w-10 h-14 text-gray-400 group-hover:text-primary transition-colors" />
                          </>
                        )}
                      </div>
                      <div className="mt-2 w-full">
                        <p className="font-bold text-base text-foreground leading-snug">{teacher.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{subject.name}</p>
                      </div>
                    </button>
                  );
                })}

                {/* 綜合問答卡片（多老師時） */}
                {teachers.length > 1 && (
                  <button
                    onClick={() => {
                      const allBookIds = teachers.flatMap((t: any) => t.books.map((b: any) => b.id));
                      navigate(`/tutor/chat/${allBookIds[0]}?multiIds=${allBookIds.join(',')}&label=${encodeURIComponent(subject.name + ' 綜合問答')}&subjectName=${encodeURIComponent(subject.name)}`);
                    }}
                    className="group flex flex-col items-center text-left"
                  >
                    <div className="w-full aspect-[3/4] rounded-xl border border-dashed border-gray-200 bg-gray-50 group-hover:border-primary/40 group-hover:bg-primary/5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-sm flex flex-col items-center justify-center gap-2 px-2">
                      <Layers className="w-10 h-10 text-gray-400 group-hover:text-primary transition-colors" />
                    </div>
                    <div className="mt-2 w-full">
                      <p className="font-bold text-base text-foreground">綜合問答</p>
                      <p className="text-xs text-muted-foreground mt-0.5">跨老師知識整合</p>
                    </div>
                  </button>
                )}
              </div>
            )}

            {/* 考題練習 */}
            {(examSources as any[]).length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-3 uppercase tracking-wide">考題練習</p>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-5">
                  {(examSources as any[]).map((src) => {
                    const icon = src.sourceType === 'real_exam'
                      ? <FileText className="w-10 h-10 text-gray-400 group-hover:text-primary transition-colors" />
                      : src.sourceType === 'ai_exam'
                      ? <Brain className="w-10 h-10 text-gray-400 group-hover:text-primary transition-colors" />
                      : <History className="w-10 h-10 text-gray-400 group-hover:text-primary transition-colors" />;
                    const href = src.sourceType === 'real_exam'
                      ? `/exam/real/${src.sourceId}`
                      : src.sourceType === 'ai_exam'
                      ? `/exam/practice/${src.sourceId}`
                      : `/exam/past/${src.sourceId}`;
                    return (
                      <button
                        key={src.linkId}
                        onClick={() => navigate(href)}
                        className="group flex flex-col items-center text-left"
                      >
                        <div className="w-full aspect-[3/4] rounded-xl border border-gray-100 bg-gray-50 group-hover:border-primary/30 group-hover:bg-primary/5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-sm flex flex-col items-center justify-center gap-2 px-2">
                          {icon}
                        </div>
                        <div className="mt-2 w-full">
                          <p className="font-bold text-base text-foreground line-clamp-2 leading-snug">{src.displayName}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{src.typeLabel}{src.questionCount ? ` · ${src.questionCount} 題` : ''}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ===== 主頁面 =====
export default function TutorHome() {
  const { user, isLoading: authLoading } = useAuth();
  const [, navigate] = useLocation();
  const [selectedSubject, setSelectedSubject] = useState<{ id: number; name: string; iconEmoji: string | null } | null>(null);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-6 px-4">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <GraduationCap className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">iBrain AI 助教</h1>
          <p className="text-muted-foreground mb-6">精準搜尋講義頁碼，讓學習更有效率</p>
          <Button size="lg" onClick={() => navigate("/")}>登入開始使用</Button>
        </div>
      </div>
    );
  }

  if (selectedSubject) {
    return (
      <TeacherList
        subject={selectedSubject}
        onBack={() => setSelectedSubject(null)}
      />
    );
  }

  return <SubjectList onSelectSubject={setSelectedSubject} />;
}
