import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { getGoogleLoginUrl, getLoginUrl, isGoogleLoginEnabled } from "@/const";
import { Switch } from "@/components/ui/switch";
import {
  Search, GraduationCap, ChevronLeft,
  Loader2, Layers, Info, X, FileText,
  ShieldAlert,
} from "lucide-react";

// iBrain 書本圖示（使用用戶提供的圖案）
function BookImg({ className = "" }: { className?: string }) {
  return (
    <img
      src="/book-icon.png"
      alt="書本圖示"
      className={className}
      style={{ objectFit: "contain" }}
    />
  );
}

const BOOK_IP_LOCK_TEST_KEY = "ibrain.bookIpLockTest";

// ===== 第一層：大書本卡片列表（直接顯示所有書本，點擊進入問答）=====
function SubjectList({
  onSelectSubject,
}: {
  onSelectSubject: (subject: { id: number; name: string; iconEmoji: string | null }) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const [searchKeyword, setSearchKeyword] = useState("");
  const [showCreditRules, setShowCreditRules] = useState(false);
  const [openBooksInQa, setOpenBooksInQa] = useState(false);
  const [bookIpLockTest, setBookIpLockTest] = useState(false);
  const [blockedBookName, setBlockedBookName] = useState<string | null>(null);
  const [, navigate] = useLocation();

  useEffect(() => {
    setOpenBooksInQa(localStorage.getItem("ibrain.openBooksInBookOnlyQa") === "true");
    setBookIpLockTest(localStorage.getItem(BOOK_IP_LOCK_TEST_KEY) === "true");
  }, []);

  const handleBookClick = (book: number | { id?: number | null; title?: string | null } | null | undefined) => {
    const bookId = typeof book === "number" ? book : book?.id;
    if (!bookId) return;
    if (bookIpLockTest) {
      setBlockedBookName(typeof book === "number" ? "這本書" : book.title || "這本書");
      return;
    }
    if (openBooksInQa) {
      navigate(`/book-only-qa-test?bookId=${bookId}&from=home`);
      return;
    }
    navigate(`/tutor/chat/${bookId}`);
  };

  const handleHandoutClick = () => {
    if (bookIpLockTest) {
      setBlockedBookName("上課講義");
      return;
    }
    window.location.href = '/smart-books?view=handouts&from=home';
  };

  const toggleBookEntryMode = (checked: boolean) => {
    setOpenBooksInQa(checked);
    localStorage.setItem("ibrain.openBooksInBookOnlyQa", checked ? "true" : "false");
  };

  const toggleBookIpLockTest = (checked: boolean) => {
    setBookIpLockTest(checked);
    localStorage.setItem(BOOK_IP_LOCK_TEST_KEY, checked ? "true" : "false");
  };

  // 讀取功能開關（AI 助教群顯示開關）
  const { data: featureTogglesData } = trpc.featureToggles.getAll.useQuery();
  const showAiTutorGroup = featureTogglesData?.toggles?.ai_tutor_group ?? false;


  // 取得按大分類分組的書本列表
  const { data: groupedBooks = [], isLoading: booksLoading } = trpc.tutorPublic.getBooksGroupedBySubject.useQuery(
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
        <div className="max-w-4xl mx-auto px-4 py-8 flex flex-col items-center">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center flex-shrink-0">
              <GraduationCap className="w-5 h-5 text-primary-foreground" />
            </div>
            <h1 className="text-xl font-bold text-foreground">iBrain 智能學習夥伴</h1>
            <p className="text-muted-foreground text-xs">書籍・課程・測驗一站搞定</p>
{/* 扣點規則按鈕已隱藏 */}
          </div>

          {/* 扣點規則說明對話框 */}
          {showCreditRules && (
            <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setShowCreditRules(false)}>
              <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-base text-foreground">點數扣點規則</h3>
                  <button onClick={() => setShowCreditRules(false)} className="text-muted-foreground hover:text-foreground">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-3 text-sm">
                  <div className="bg-gray-50 rounded-xl p-3">
                    <p className="font-semibold text-foreground mb-2">🤖 智能問答</p>
                    <div className="space-y-1 text-muted-foreground">
                      <p>• 簡答（快）：<span className="text-green-600 font-medium">免費</span></p>
                      <p>• 詳解（完整）：<span className="text-orange-500 font-medium">-1 點</span></p>
                    </div>
                  </div>
                  <div className="bg-gray-50 rounded-xl p-3">
                    <p className="font-semibold text-foreground mb-2">📚 智能課堂</p>
                    <p className="text-muted-foreground">• 每次提問：<span className="text-orange-500 font-medium">-1 點</span></p>
                  </div>
                  <div className="bg-gray-50 rounded-xl p-3">
                    <p className="font-semibold text-foreground mb-2">📖 智能書本</p>
                    <p className="text-muted-foreground">• 每次提問：<span className="text-orange-500 font-medium">-1 點</span></p>
                  </div>
                  <div className="bg-gray-50 rounded-xl p-3">
                    <p className="font-semibold text-foreground mb-2">🎧 智能影音 / 其他功能</p>
                    <p className="text-muted-foreground">• 每次提問：<span className="text-orange-500 font-medium">-1 點</span></p>
                  </div>
                  <p className="text-xs text-muted-foreground pt-1">💡 每日登入可獲得免費點數，購書憑證可額外獲得贈點。</p>
                </div>
              </div>
            </div>
          )}
          {/* 搜尋欄 + 助教群答疑按鈕 */}
          {blockedBookName && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setBlockedBookName(null)}>
              <div className="w-full max-w-sm rounded-lg bg-white p-5 shadow-xl" onClick={event => event.stopPropagation()}>
                <div className="mb-3 flex items-center gap-2 text-amber-700">
                  <ShieldAlert className="h-5 w-5" />
                  <h3 className="font-semibold">IP 限制測試中</h3>
                </div>
                <p className="text-sm leading-6 text-slate-600">
                  {blockedBookName} 目前模擬為「只允許指定 IP / 公司或教室網路閱讀」，此裝置不在允許名單內。
                </p>
                <div className="mt-4 flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setBlockedBookName(null)}>
                    知道了
                  </Button>
                  <Button size="sm" onClick={() => { toggleBookIpLockTest(false); setBlockedBookName(null); }}>
                    關閉測試
                  </Button>
                </div>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2 w-full max-w-2xl">
            {/* 講義入口：搜尋框左邊的小按鈕 */}
            {groupedBooks.some((g) => (g as any).isHandoutEntry) && (
              <button
                onClick={handleHandoutClick}
                className="flex items-center gap-1.5 shrink-0 px-3 h-10 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 hover:border-indigo-300 transition-all text-sm text-gray-600 hover:text-indigo-700"
                title="講義專區"
              >
                <span className="text-base">📋</span>
                <span className="font-medium">上課講義</span>
              </button>
            )}
            <div className="relative flex-1">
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
{/* 助教群答疑按鈕 - 由功能開關控制 */}
            {showAiTutorGroup && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 shrink-0 border-primary/30 text-primary hover:bg-primary/5"
                onClick={() => navigate('/home-old')}
              >
                🤖 iBrain 助教群
              </Button>
            )}
            {/* 考古題入口按鈕 */}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 shrink-0 border-amber-300 text-amber-700 hover:bg-amber-50"
              onClick={() => navigate('/exam-paper')}
            >
              <FileText className="w-4 h-4" />
              高點考古題
            </Button>
            {/* 課業答疑入口按鈕 */}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 shrink-0 border-blue-300 text-blue-700 hover:bg-blue-50"
              onClick={() => navigate('/study-help')}
            >
              <GraduationCap className="w-4 h-4" />
              課業答疑
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <Switch
                checked={openBooksInQa}
                onCheckedChange={toggleBookEntryMode}
                aria-label="書本點擊進入 AI 對話"
              />
              <span>書本點擊進 AI 對話</span>
              <span className="text-slate-400">原閱讀頁保留，可隨時切回</span>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <Switch
                checked={bookIpLockTest}
                onCheckedChange={toggleBookIpLockTest}
                aria-label="IP 限制測試開關"
              />
              <ShieldAlert className="h-3.5 w-3.5" />
              <span className="font-medium">IP 限制測試</span>
              <span className="text-amber-600">開啟後按書本會被擋</span>
            </div>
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
                <BookImg className="w-16 h-16 mx-auto mb-3 opacity-30" />
                <p>找不到相關書本</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
                {searchResults.map((book) => (
                  <button
                    key={book.id}
                    onClick={() => handleBookClick(book)}
                    className="group flex flex-col items-center text-left"
                  >
                    <div className="w-full aspect-[3/4] rounded-2xl border-2 border-gray-200 bg-gradient-to-br from-blue-50 to-indigo-50 group-hover:border-primary/50 group-hover:shadow-lg transition-all group-hover:-translate-y-1 flex items-center justify-center overflow-hidden">
                      {book.coverImageUrl ? (
                        <img src={book.coverImageUrl} alt={book.title ?? ''} className="w-full h-full object-contain p-2" />
                      ) : (
                        <BookImg className="w-16 h-16 opacity-30" />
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
            {(booksLoading || authLoading) ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="aspect-[3/4] rounded-2xl bg-gray-100 animate-pulse" />
                ))}
              </div>
            ) : groupedBooks.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <BookImg className="w-16 h-16 mx-auto mb-3 opacity-30" />
                <p>目前沒有可用的書本</p>
              </div>
            ) : (
              <div className="space-y-10">
                {/* 講義入口已移至搜尋框左邊 */}
                {groupedBooks.filter((g) => !(g as any).isHandoutEntry).map((group) => {
                  // 一般分類
                  return (
                    <div key={group.subjectId}>
                      {/* 分類標題 */}
                      <div className="flex items-center mb-4 pb-2 border-b border-gray-100">
                        <img
                          src="/icons/books.png"
                          alt="books icon"
                          width={20}
                          height={20}
                          style={{ objectFit: 'contain', marginRight: '6px', verticalAlign: 'middle' }}
                          className="w-5 h-5"
                        />
                        <h2 className="text-lg font-bold text-foreground">{group.subjectName}</h2>
                        <span className="text-xs text-muted-foreground bg-gray-100 rounded-full px-2 py-0.5 ml-1">{group.books.length} 本</span>
                      </div>
                      {/* 書本列表 */}
                      <div
                        className="grid gap-4"
                        style={{
                          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                          justifyContent: 'start',
                        }}
                      >
                        {group.books.map((book) => (
                          <button
                            key={book.id}
                            onClick={() => handleBookClick(book)}
                            className="group flex flex-col items-start text-left w-full"
                          >
                            {/* 書本封面卡片（3:4 比例，像真實書本） */}
                            <div className="w-full aspect-[3/4] rounded-xl border-2 border-gray-200 bg-gradient-to-br from-blue-50 to-indigo-50 group-hover:border-primary/50 group-hover:shadow-lg transition-all group-hover:-translate-y-1 flex items-center justify-center overflow-hidden">
                              {book.coverImageUrl ? (
                                <img src={book.coverImageUrl} alt={book.title ?? ''} className="w-full h-full object-contain p-1" />
                              ) : (
                                <BookImg className="w-12 h-12 opacity-30" />
                              )}
                            </div>
                            {/* 書名 + 作者 */}
                            <div className="mt-2 w-full">
                              <p className="font-semibold text-xs text-foreground line-clamp-2 leading-snug text-left">{book.title}</p>
                              {book.author && <p className="text-xs text-muted-foreground mt-0.5 text-left">{book.author}</p>}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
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
  const [, navigate] = useLocation();

  const teachers = data?.teachers ?? [];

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
            <BookImg className="w-7 h-7" />
            <h1 className="text-xl font-bold text-foreground">{subject.name}</h1>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-8">
        {isLoading ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="aspect-square rounded-2xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* 老師卡片 */}
            {teachers.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-4">
                {teachers.map((teacher: any) => {
                  const bookIds = teacher.books.map((b: any) => b.id);
                  const handleClick = () => {
                    const params = new URLSearchParams({
                      subjectName: subject.name,
                      label: teacher.name,
                      subjectId: String(subject.id),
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
                      className="group flex flex-col items-center"
                    >
                      <div className="w-full aspect-square rounded-2xl border-2 border-gray-200 bg-white group-hover:border-primary/50 group-hover:shadow-md transition-all group-hover:-translate-y-0.5 flex items-center justify-center p-5">
                        {teacher.coverImageUrl ? (
                          <img src={teacher.coverImageUrl} alt={teacher.name} className="w-full h-full object-contain rounded-xl" />
                        ) : (
                          <BookImg className="w-full h-full" />
                        )}
                      </div>
                      <div className="mt-2 w-full text-center">
                        <p className="font-bold text-sm text-foreground leading-snug">{teacher.name}</p>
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
                      navigate(`/tutor/chat/${allBookIds[0]}?multiIds=${allBookIds.join(',')}&label=${encodeURIComponent(subject.name + ' 綜合問答')}&subjectName=${encodeURIComponent(subject.name)}&subjectId=${subject.id}`);
                    }}
                    className="group flex flex-col items-center"
                  >
                    <div className="w-full aspect-square rounded-2xl border-2 border-dashed border-gray-200 bg-white group-hover:border-primary/50 group-hover:shadow-md transition-all group-hover:-translate-y-0.5 flex items-center justify-center p-5">
                      <Layers className="w-10 h-10 text-gray-300 group-hover:text-primary transition-colors" />
                    </div>
                    <div className="mt-2 w-full text-center">
                      <p className="font-bold text-sm text-foreground">綜合問答</p>
                      <p className="text-xs text-muted-foreground mt-0.5">跨老師知識整合</p>
                    </div>
                  </button>
                )}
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
          <p className="text-muted-foreground mb-6">智能搜尋書本及講義內容，精準回答問題</p>
          <Button size="lg" onClick={() => {
            if (isGoogleLoginEnabled()) {
              const url = getGoogleLoginUrl();
              if (url) {
                window.location.href = url;
                return;
              }
            }
            window.location.href = getLoginUrl();
          }}>登入開始使用</Button>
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
