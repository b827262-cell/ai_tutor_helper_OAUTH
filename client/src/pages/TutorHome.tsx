import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Search, BookOpen, GraduationCap, User, ChevronLeft, ChevronRight,
  Loader2, FileText, Brain, History, ClipboardList, Users, Layers,
} from "lucide-react";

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
        {/* 搜尋結果 */}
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
                <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-20" />
                <p>找不到相關書本</p>
              </div>
            ) : (
              <div className="space-y-2">
                {searchResults.map((book) => (
                  <button
                    key={book.id}
                    onClick={() => navigate(`/tutor/chat/${book.id}`)}
                    className="w-full flex items-center gap-3 p-3 rounded-lg border border-gray-100 hover:border-primary/40 hover:bg-gray-50 transition-all text-left group"
                  >
                    <div className="w-10 h-14 rounded-md overflow-hidden bg-gray-100 flex-shrink-0 flex items-center justify-center">
                      {book.coverImageUrl ? (
                        <img src={book.coverImageUrl} alt={book.title ?? ''} className="w-full h-full object-contain" />
                      ) : (
                        <BookOpen className="w-5 h-5 text-gray-300" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm text-foreground line-clamp-1">{book.title}</p>
                      {book.author && <p className="text-xs text-muted-foreground mt-0.5">{book.author}</p>}
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary flex-shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          /* 類科卡片列表 */
          <>
            {subjectsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-16 rounded-lg bg-gray-50 animate-pulse" />
                ))}
              </div>
            ) : subjects.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-20" />
                <p>目前沒有可用的類科</p>
              </div>
            ) : (
              <div className="space-y-2">
                {subjects.map((subject) => (
                  <button
                    key={subject.id}
                    onClick={() => onSelectSubject(subject)}
                    className="w-full flex items-center gap-4 p-4 rounded-lg border border-gray-100 hover:border-primary/40 hover:bg-gray-50 transition-all text-left group"
                  >
                    <span className="text-2xl w-8 text-center flex-shrink-0">{subject.iconEmoji ?? '📚'}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-base text-foreground">{subject.name}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary flex-shrink-0" />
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

// ===== 第二層：老師選擇 + 綜合問答 =====
function TeacherList({
  subject,
  onBack,
  onSelectBook,
  onMultiChat,
}: {
  subject: { id: number; name: string; iconEmoji: string | null };
  onBack: () => void;
  onSelectBook: (bookId: number) => void;
  onMultiChat: (bookIds: number[], label: string) => void;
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
  const totalBooks = data?.totalBooks ?? 0;

  // 若只有一位老師且只有一本書 → 直接進入問答
  if (!isLoading && teachers.length === 1 && teachers[0].books.length === 1) {
    const bookId = teachers[0].books[0].id;
    onSelectBook(bookId);
    return null;
  }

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

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-lg bg-gray-50 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* 老師書本列表 */}
            {teachers.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">選擇老師</p>
                <div className="space-y-2">
                  {teachers.map((teacher) => (
                    <div key={teacher.name}>
                      {teacher.books.length === 1 ? (
                        /* 只有一本書 → 直接點擊進入 */
                        <button
                          onClick={() => onSelectBook(teacher.books[0].id)}
                          className="w-full flex items-center gap-3 p-4 rounded-lg border border-gray-100 hover:border-primary/40 hover:bg-gray-50 transition-all text-left group"
                        >
                          <div className="w-10 h-14 rounded-md overflow-hidden bg-gray-100 flex-shrink-0 flex items-center justify-center">
                            {teacher.coverImageUrl ? (
                              <img src={teacher.coverImageUrl} alt={teacher.name} className="w-full h-full object-contain" />
                            ) : (
                              <BookOpen className="w-5 h-5 text-gray-300" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-sm text-foreground">{teacher.name}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{teacher.books[0].title}</p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary flex-shrink-0" />
                        </button>
                      ) : (
                        /* 多本書 → 展開顯示書本列表 */
                        <div className="border border-gray-100 rounded-lg overflow-hidden">
                          <div className="flex items-center gap-3 px-4 py-3 bg-gray-50">
                            <User className="w-4 h-4 text-muted-foreground" />
                            <span className="font-semibold text-sm text-foreground">{teacher.name}</span>
                            <span className="text-xs text-muted-foreground ml-auto">{teacher.bookCount} 本</span>
                          </div>
                          <div className="divide-y divide-gray-50">
                            {teacher.books.map((book) => (
                              <button
                                key={book.id}
                                onClick={() => onSelectBook(book.id)}
                                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left group"
                              >
                                <div className="w-8 h-11 rounded overflow-hidden bg-gray-100 flex-shrink-0 flex items-center justify-center">
                                  {book.coverImageUrl ? (
                                    <img src={book.coverImageUrl} alt={book.title ?? ''} className="w-full h-full object-contain" />
                                  ) : (
                                    <BookOpen className="w-4 h-4 text-gray-300" />
                                  )}
                                </div>
                                <p className="flex-1 text-sm text-foreground line-clamp-1">{book.title}</p>
                                <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary flex-shrink-0" />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 綜合問答（多老師時顯示） */}
            {teachers.length > 1 && totalBooks > 1 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">跨老師學習</p>
                <button
                  onClick={() => {
                    const allBookIds = teachers.flatMap(t => t.books.map(b => b.id));
                    onMultiChat(allBookIds, `${subject.name} 綜合問答`);
                  }}
                  className="w-full flex items-center gap-3 p-4 rounded-lg border border-primary/20 bg-primary/5 hover:bg-primary/10 hover:border-primary/40 transition-all text-left group"
                >
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Layers className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-foreground">綜合問答</p>
                    <p className="text-xs text-muted-foreground mt-0.5">整合 {teachers.length} 位老師 · {totalBooks} 本書的知識</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary flex-shrink-0" />
                </button>
              </div>
            )}

            {/* 考題練習 */}
            {(examSources as any[]).length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">考題練習</p>
                <div className="space-y-2">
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
                        className="w-full flex items-center gap-3 p-4 rounded-lg border border-gray-100 hover:border-primary/40 hover:bg-gray-50 transition-all text-left group"
                      >
                        <div className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0 text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                          {icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm text-foreground line-clamp-1">{src.displayName}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{src.typeLabel}{src.questionCount ? ` · ${src.questionCount} 題` : ''}</p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-primary flex-shrink-0" />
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
  const [multiChatBookIds, setMultiChatBookIds] = useState<number[] | null>(null);
  const [multiChatLabel, setMultiChatLabel] = useState("");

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

  // 第三層：多書綜合問答 → 直接導向 TutorChat（帶 bookIds 參數）
  if (multiChatBookIds && multiChatBookIds.length > 0) {
    navigate(`/tutor/chat/${multiChatBookIds[0]}?multiIds=${multiChatBookIds.join(',')}&label=${encodeURIComponent(multiChatLabel)}`);
    return null;
  }

  // 第二層：老師選擇
  if (selectedSubject) {
    return (
      <TeacherList
        subject={selectedSubject}
        onBack={() => setSelectedSubject(null)}
        onSelectBook={(bookId) => navigate(`/tutor/chat/${bookId}`)}
        onMultiChat={(bookIds, label) => {
          setMultiChatBookIds(bookIds);
          setMultiChatLabel(label);
        }}
      />
    );
  }

  // 第一層：大類科列表
  return <SubjectList onSelectSubject={setSelectedSubject} />;
}
