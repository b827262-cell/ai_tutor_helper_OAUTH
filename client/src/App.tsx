import { Toaster } from "sonner";

import React, { useState, useEffect, Suspense, lazy } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LowCreditsAlert } from "@/components/LowCreditsAlert";
import { ChecklistWidget } from "@/components/ChecklistWidget";
import { WarningAlert } from "@/components/WarningAlert";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import { useAuth } from "./_core/hooks/useAuth";
import { AdminNavbar } from "./components/AdminNavbar";
import Navbar from "./components/Navbar";
import { CoinAnimation } from "./components/CoinAnimation";
import { FloatingNotepadProvider } from "./contexts/FloatingNotepadContext";
import { FloatingNotepad } from "./components/FloatingNotepad";
import { CreditRulesWelcomeModal } from "./components/CreditRulesWelcomeModal";
import { IdentitySelectionModal } from "./components/IdentitySelectionModal";
import { TrialUpgradeModal } from "./components/TrialUpgradeModal";
import { useTrialUpgradePrompt } from "./_core/hooks/useTrialUpgradePrompt";
import { Home as HomeIcon } from "lucide-react";

// Lazy-loaded pages for code splitting
const NotFound = lazy(() => import("@/pages/NotFound"));
const AdminChecklistReports = lazy(() => import("@/pages/AdminChecklistReports"));
const Home = lazy(() => import("./pages/Home"));
const Chat = lazy(() => import("./pages/Chat"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const Practice = lazy(() => import("./pages/Practice"));
const Stats = lazy(() => import("./pages/Stats"));
const AdminQuestions = lazy(() => import("./pages/AdminQuestions"));
const WrongQuestions = lazy(() => import("./pages/WrongQuestions"));
const ExamPractice = lazy(() => import("./pages/ExamPractice"));
const LearningStats = lazy(() => import("./pages/LearningStats"));
const AdminCategories = lazy(() => import("./pages/AdminCategories"));
const AdminQuestionManagement = lazy(() => import("./pages/AdminQuestionManagement"));
const KnowledgeBase = lazy(() => import("./pages/KnowledgeBase").then(m => ({ default: m.KnowledgeBase })));
const ExamQuestions = lazy(() => import("./pages/ExamQuestions"));
const AdminPdfCategories = lazy(() => import("./pages/AdminPdfCategories"));
const PdfDetail = lazy(() => import("./pages/PdfDetail"));
const PdfReader = lazy(() => import("./pages/PdfReader"));
const QuestionBankManagement = lazy(() => import("./pages/QuestionBankManagement").then(m => ({ default: m.QuestionBankManagement })));
const QuestionBankList = lazy(() => import("./pages/QuestionBankList"));
const QuestionDetail = lazy(() => import("./pages/QuestionDetail"));
const FeedbackManagement = lazy(() => import("./pages/FeedbackManagement").then(m => ({ default: m.FeedbackManagement })));
const QuestionEditor = lazy(() => import("./pages/QuestionEditor"));
const StudentPortal = lazy(() => import("./pages/StudentPortal"));
const AnnouncementManagement = lazy(() => import("./pages/AnnouncementManagement").then(m => ({ default: m.AnnouncementManagement })));
const AdminCalendarManagement = lazy(() => import("./pages/AdminCalendarManagement").then(m => ({ default: m.AdminCalendarManagement })));
const CrawlerManagement = lazy(() => import("./pages/CrawlerManagement").then(m => ({ default: m.CrawlerManagement })));
const BannerManagement = lazy(() => import("./pages/BannerManagement"));
const ExamDownloader = lazy(() => import("./pages/ExamDownloader"));
const GraduateExamBrowser = lazy(() => import("./pages/GraduateExamBrowser"));
const PdfEditor = lazy(() => import("./pages/PdfEditor"));
const GaodianPublicExam = lazy(() => import("./pages/GaodianPublicExam"));
const GaodianGraduateExam = lazy(() => import("./pages/GaodianGraduateExam"));
const IbrainPackages = lazy(() => import("./pages/IbrainPackages"));
const IbrainQuestionReview = lazy(() => import("./pages/IbrainQuestionReview"));
const LearningResourcesManagement = lazy(() => import("./pages/LearningResourcesManagement"));
const PracticeExamManagement = lazy(() => import("./pages/PracticeExamManagement"));
const LatexValidationReport = lazy(() => import("./pages/LatexValidationReport"));
const QualityReport = lazy(() => import("./pages/QualityReport"));
const ConversationHistory = lazy(() => import("./pages/ConversationHistory"));
const ExternalSearchAdmin = lazy(() => import("./pages/ExternalSearchAdmin"));
const WebSearchStats = lazy(() => import("./pages/WebSearchStats"));
const AdminCreditsManagement = lazy(() => import("./pages/AdminCreditsManagement"));
const CreditsHistory = lazy(() => import("./pages/CreditsHistory"));
const StudentRecords = lazy(() => import("./pages/StudentRecords"));
const BehaviorAlerts = lazy(() => import("./pages/BehaviorAlerts"));
const PurchaseHistory = lazy(() => import("./pages/PurchaseHistory"));
const AdminCreditsStats = lazy(() => import("./pages/AdminCreditsStats"));
const KnowledgeLearning = lazy(() => import("./pages/KnowledgeLearning").then(m => ({ default: m.KnowledgeLearning })));
const GuidedLearning = lazy(() => import("./pages/GuidedLearning").then(m => ({ default: m.GuidedLearning })));
const KnowledgeLearningChat = lazy(() => import("./pages/KnowledgeLearningChat").then(m => ({ default: m.KnowledgeLearningChat })));
const LearningMaterialsManage = lazy(() => import("./pages/LearningMaterialsManage"));
const LearningMaterialEdit = lazy(() => import("./pages/LearningMaterialEdit"));
const LearningMaterialsList = lazy(() => import("./pages/LearningMaterialsList"));
const LearningMaterialView = lazy(() => import("./pages/LearningMaterialView"));
const TeacherMaterialLearning = lazy(() => import("./pages/TeacherMaterialLearning"));
const TeacherLearningZone = lazy(() => import("./pages/TeacherLearningZone"));
const LearningNotes = lazy(() => import("./pages/LearningNotes"));
const LearningNoteDetail = lazy(() => import("./pages/LearningNoteDetail"));
const LawLearning = lazy(() => import("./pages/LawLearning"));
const LawMistakes = lazy(() => import("./pages/LawMistakes"));
const MyBookmarks = lazy(() => import("./pages/MyBookmarks"));
const ChapterLearning = lazy(() => import("./pages/student/ChapterLearning"));
const ChapterQuiz = lazy(() => import("./pages/student/ChapterQuiz"));
const LearningProgress = lazy(() => import("./pages/student/LearningProgress"));
const QuizWrongQuestions = lazy(() => import("./pages/QuizWrongQuestions"));
const QuizHistory = lazy(() => import("./pages/QuizHistory"));
const UserManagement = lazy(() => import("./pages/UserManagement"));
const TeacherManagement = lazy(() => import("./pages/admin/TeacherManagement"));
const AdminFeatureToggles = lazy(() => import("./pages/AdminFeatureToggles"));
const StudentQuestions = lazy(() => import("./pages/admin/StudentQuestions"));
const TeacherQuestions = lazy(() => import("./pages/teacher/TeacherQuestions"));
const QACacheManagement = lazy(() => import("./pages/QACacheManagement"));
const TokenStatsPage = lazy(() => import("./pages/TokenStatsPage"));
const QACacheSettings = lazy(() => import("./pages/QACacheSettings"));
const QARecordsManagement = lazy(() => import("./pages/QARecordsManagement"));
const FrequentQuestions = lazy(() => import("./pages/FrequentQuestions"));
const EssayPractice = lazy(() => import("./pages/EssayPractice"));
const LectureMaterialsManagement = lazy(() => import("./pages/LectureMaterialsManagement"));
const MaterialContentView = lazy(() => import("./pages/MaterialContentView"));
const MaterialConversationManagement = lazy(() => import("./pages/MaterialConversationManagement"));
const EssayAnswer = lazy(() => import("./pages/EssayAnswer"));
const EssayHistory = lazy(() => import("./pages/EssayHistory"));
const EssayHistoryDetail = lazy(() => import("./pages/EssayHistoryDetail"));
const EssayManagement = lazy(() => import("./pages/EssayManagement"));
const AdminAvatarPreview = lazy(() => import("./pages/AdminAvatarPreview"));
const AdminApiKeys = lazy(() => import("./pages/AdminApiKeys"));
const Notes = lazy(() => import("./pages/Notes"));
const AuditoryHall = lazy(() => import("./pages/AuditoryHall"));
const AdminAuditoryHall = lazy(() => import("./pages/AdminAuditoryHall"));
const ClassStudentVerify = lazy(() => import("./pages/ClassStudentVerify"));
const AdminConversationLogs = lazy(() => import("./pages/AdminConversationLogs"));
const BannedUsers = lazy(() => import("./pages/BannedUsers"));
const CreditRulesAdmin = lazy(() => import("./pages/admin/CreditRulesAdmin"));
const AdminAiQuestionBank = lazy(() => import("./pages/AdminAiQuestionBank"));
const AdminAiSettings = lazy(() => import("./pages/AdminAiSettings"));
const AiQuestionPractice = lazy(() => import("./pages/AiQuestionPractice"));
const SourceQuestionEditor = lazy(() => import("./pages/SourceQuestionEditor"));
const AdminSmartBooks = lazy(() => import("./pages/AdminSmartBooks"));
const AdminSmartSolve = lazy(() => import("./pages/AdminSmartSolve"));
const SmartSolve = lazy(() => import("./pages/SmartSolve"));
const AdminQAManager = lazy(() => import("./pages/AdminQAManager"));
const AdminQuizManager = lazy(() => import("./pages/AdminQuizManager"));
const AdminSmartBookVerifications = lazy(() => import("./pages/AdminSmartBookVerifications"));
const AdminSmartBookQuizStats = lazy(() => import("./pages/AdminSmartBookQuizStats"));
const AdminSmartBookUnitQA = lazy(() => import("./pages/AdminSmartBookUnitQA"));
const AdminLessonPointEdit = lazy(() => import("./pages/AdminLessonPointEdit"));
const SmartBooks = lazy(() => import("./pages/SmartBooks"));
const AccountingAssistant = lazy(() => import("./pages/AccountingAssistant"));
const VideoCourse = lazy(() => import("./pages/VideoCourse"));
const AdminVideoCourse = lazy(() => import("./pages/AdminVideoCourse"));
const AdminSrtAnalyzer = lazy(() => import("./pages/AdminSrtAnalyzer"));
const SrtInteractiveClassroom = lazy(() => import("./pages/SrtInteractiveClassroom"));
const AdminOllamaRegions = lazy(() => import("./pages/AdminOllamaRegions"));
const TTSDemo = lazy(() => import("./pages/TTSDemo"));
const AdminStudentLearningHistory = lazy(() => import("./pages/AdminStudentLearningHistory"));
const StudentLearningHistory = lazy(() => import("./pages/StudentLearningHistory"));
const AdminSmartBookExamSets = lazy(() => import("./pages/AdminSmartBookExamSets"));
const TutorHome = lazy(() => import("./pages/TutorHome"));
const TutorChat = lazy(() => import("./pages/TutorChat"));
const AdminTutorSubjects = lazy(() => import("./pages/AdminTutorSubjects"));
const AdminTutorChatRecords = lazy(() => import("./pages/AdminTutorChatRecords"));
const AdminPersonaBooks = lazy(() => import("./pages/AdminPersonaBooks"));
const AdminAIClassroom = lazy(() => import("./pages/AdminAIClassroom"));
const AdminSuggestionQuestions = lazy(() => import("./pages/AdminSuggestionQuestions"));
const MyNotes = lazy(() => import("./pages/MyNotes"));
const AdminWatermarkSettings = lazy(() => import("./pages/AdminWatermarkSettings"));
const AdminVoucherRecords = lazy(() => import("./pages/AdminVoucherRecords"));
const AdminMemberIdentity = lazy(() => import("./pages/AdminMemberIdentity"));
const AdminContentOverview = lazy(() => import("./pages/AdminContentOverview"));
const AdminExamSourceManager = lazy(() => import("./pages/AdminExamSourceManager"));
const AdminQuestionBankCenter = lazy(() => import("./pages/AdminQuestionBankCenter"));
const AdminQuestionBankImport = lazy(() => import("./pages/AdminQuestionBankImport"));
const AdminExamSetEdit = lazy(() => import("./pages/AdminExamSetEdit"));
const GetExamPaper = lazy(() => import("./pages/GetExamPaper"));
const ExamNotes = lazy(() => import("./pages/ExamNotes"));
const ExamQuestionBank = lazy(() => import("./pages/ExamQuestionBank"));
const StudyHelp = lazy(() => import("./pages/StudyHelp"));
const StudyHelpNotes = lazy(() => import("./pages/StudyHelpNotes"));
const BookOnlyQaTest = lazy(() => import("./pages/BookOnlyQaTest"));


function Router() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>}>
    <Switch>
      <Route path={"/"} component={TutorHome} />
      <Route path="/home-old" component={Home} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/admin" component={AdminDashboard} />
      <Route path="/chat" component={Chat} />
      <Route path="/chat/:id" component={Chat} />
      <Route path="/practice" component={Practice} />
      <Route path="/stats" component={Stats} />
      <Route path="/admin/questions" component={AdminQuestions} />
      <Route path="/admin/categories" component={AdminCategories} />
      <Route path="/admin/question-management" component={AdminQuestionManagement} />
      <Route path="/admin/exam-questions" component={ExamQuestions} />
      <Route path="/admin/knowledge-base" component={KnowledgeBase} />
      <Route path="/admin/pdf-categories" component={AdminPdfCategories} />
      <Route path="/pdf/:id" component={PdfReader} />
      <Route path="/admin/question-bank" component={QuestionBankManagement} />
      <Route path="/questions" component={QuestionBankList} />
      <Route path="/question/:id" component={QuestionDetail} />
      <Route path="/admin/feedback" component={FeedbackManagement} />
      <Route path="/admin/checklist-reports" component={AdminChecklistReports} />
      <Route path="/admin/question-editor/:pdfId" component={QuestionEditor} />
      <Route path="/admin/source-editor/:sourceId" component={SourceQuestionEditor} />
      <Route path="/student" component={StudentPortal} />
      <Route path="/student/exam" component={ExamPractice} />
      <Route path="/student/purchase-history" component={PurchaseHistory} />
      <Route path="/student/stats" component={LearningStats} />
      <Route path="/student/wrong-questions" component={WrongQuestions} />
      <Route path="/student/conversation-history" component={ConversationHistory} />
      <Route path="/student/knowledge-learning" component={KnowledgeLearning} />
      <Route path="/student/law-learning" component={LawLearning} />
      <Route path="/student/law-mistakes" component={LawMistakes} />
      <Route path="/student/my-bookmarks" component={MyBookmarks} />
      <Route path="/student/guided-learning/:id" component={GuidedLearning} />
      <Route path="/student/knowledge-learning/guided/:id" component={GuidedLearning} />
      <Route path="/student/knowledge-learning/chapter/:categoryId/:chapterIndex/:chapterTitle" component={ChapterLearning} />
      <Route path="/student/knowledge-learning/quiz/:categoryId/:chapterIndex/:chapterTitle" component={ChapterQuiz} />
      <Route path="/student/learning-progress" component={LearningProgress} />
      <Route path="/student/quiz-wrong-questions" component={QuizWrongQuestions} />
      <Route path="/student/quiz-history" component={QuizHistory} />
      <Route path="/student/knowledge-learning/:categoryId" component={KnowledgeLearningChat} />
      <Route path="/admin/announcements" component={AnnouncementManagement} />
      <Route path="/admin/calendar" component={AdminCalendarManagement} />
      <Route path="/admin/banners" component={BannerManagement} />
      <Route path="/admin/crawler" component={CrawlerManagement} />
      <Route path="/admin/exam-downloader" component={ExamDownloader} />
      <Route path="/graduate-exam" component={GraduateExamBrowser} />
      <Route path="/pdf-editor" component={PdfEditor} />
      <Route path="/gaodian-public" component={GaodianPublicExam} />
      <Route path="/gaodian-graduate" component={GaodianGraduateExam} />
      <Route path="/admin/ibrain-packages" component={IbrainPackages} />
      <Route path="/admin/ibrain-question-review" component={IbrainQuestionReview} />
      <Route path="/admin/learning-resources" component={LearningResourcesManagement} />
      <Route path="/admin/practice-exams" component={PracticeExamManagement} />
      <Route path="/admin/latex-validation" component={LatexValidationReport} />
      <Route path="/admin/quality-report" component={QualityReport} />
      <Route path="/admin/external-search" component={ExternalSearchAdmin} />
      <Route path="/admin/web-search-stats" component={WebSearchStats} />
      <Route path="/admin/credits" component={AdminCreditsManagement} />
      <Route path="/admin/credit-rules" component={CreditRulesAdmin} />
      <Route path="/admin/users" component={UserManagement} />
      <Route path="/admin/teachers" component={TeacherManagement} />
      <Route path="/admin/feature-toggles" component={AdminFeatureToggles} />
      <Route path="/admin/ai-settings" component={AdminAiSettings} />
      <Route path="/admin/avatar-preview" component={AdminAvatarPreview} />
      <Route path="/admin/api-keys" component={AdminApiKeys} />
      <Route path="/admin/student-questions" component={StudentQuestions} />
      <Route path="/teacher/questions" component={TeacherQuestions} />
      <Route path="/credits-history" component={CreditsHistory} />
      <Route path="/admin/credits-history" component={CreditsHistory} />
      <Route path="/admin/student-records" component={StudentRecords} />
      <Route path="/admin/behavior-alerts" component={BehaviorAlerts} />
      <Route path="/admin/credits-stats" component={AdminCreditsStats} />
      <Route path="/admin/learning-materials" component={LearningMaterialsManage} />
      <Route path="/admin/learning-materials/:id/edit" component={LearningMaterialEdit} />
      <Route path="/admin/qa-cache" component={QACacheManagement} />
      <Route path="/admin/essay-management" component={EssayManagement} />
      <Route path="/admin/token-stats" component={TokenStatsPage} />
      <Route path="/admin/qa-cache-settings" component={QACacheSettings} />
      <Route path="/admin/qa-records" component={QARecordsManagement} />
      <Route path="/admin/lecture-materials" component={LectureMaterialsManagement} />
      <Route path="/admin/material-content/:id" component={MaterialContentView} />
      <Route path="/admin/material-conversations" component={MaterialConversationManagement} />
      <Route path="/material-conversation-management" component={MaterialConversationManagement} />
      <Route path="/frequent-questions" component={FrequentQuestions} />
      <Route path="/essay-practice" component={EssayPractice} />
      <Route path="/essay-answer/:id" component={EssayAnswer} />
      <Route path="/essay-history" component={EssayHistory} />
      <Route path="/essay-history/:id" component={EssayHistoryDetail} />
      <Route path="/student/learning-materials" component={LearningMaterialsList} />
      <Route path="/student/learning-notes" component={LearningNotes} />
      <Route path="/student/learning-notes/:id" component={LearningNoteDetail} />
      <Route path="/learning/:id" component={LearningMaterialView} />
      <Route path="/teacher-material-learning" component={TeacherMaterialLearning} />
      <Route path="/teacher-learning-zone/:teacherId" component={TeacherLearningZone} />
      <Route path="/class-student-verify" component={ClassStudentVerify} />

      <Route path="/wrong-questions" component={WrongQuestions} />
      <Route path="/notes" component={Notes} />
      <Route path="/auditory-hall" component={AuditoryHall} />
      <Route path="/admin/auditory-hall" component={AdminAuditoryHall} />
      <Route path="/admin/ai-question-bank" component={AdminAiQuestionBank} />
      <Route path="/ai-question-practice" component={AiQuestionPractice} />
      <Route path="/admin/smart-books/:bookId/qa" component={AdminQAManager} />
      <Route path="/admin/smart-books/:bookId/exam-source" component={AdminExamSourceManager} />
      <Route path="/admin/smart-books/:bookId/quiz" component={AdminQuizManager} />
      <Route path="/admin/smart-books/:bookId" component={AdminSmartBooks} />
      <Route path="/admin/smart-books" component={AdminSmartBooks} />
      <Route path="/admin/smart-solve" component={AdminSmartSolve} />
      <Route path="/smart-solve" component={SmartSolve} />
      <Route path="/admin/smart-book-quiz-stats" component={AdminSmartBookQuizStats} />
      <Route path="/admin/smart-book-verifications" component={AdminSmartBookVerifications} />
      <Route path="/admin/smart-book-unit-qa" component={AdminSmartBookUnitQA} />
      <Route path="/admin/smart-book-unit-qa/:bookId" component={AdminSmartBookUnitQA} />
      <Route path="/admin/lesson-point-edit/:bookId/:lessonPointId" component={AdminLessonPointEdit} />
      <Route path="/admin/lesson-point-new/:bookId" component={AdminLessonPointEdit} />
      <Route path="/admin/smart-book-exam-sets/:bookId" component={AdminSmartBookExamSets} />
      <Route path="/smart-books" component={SmartBooks} />
      <Route path="/accounting-assistant" component={AccountingAssistant} />
      <Route path="/video-course" component={VideoCourse} />
      <Route path="/video-course/:courseId" component={VideoCourse} />
      <Route path="/admin/video-course" component={AdminVideoCourse} />
      <Route path="/admin/srt-analyzer" component={AdminSrtAnalyzer} />
      <Route path="/srt-interactive-classroom" component={SrtInteractiveClassroom} />
      <Route path="/admin/conversation-logs" component={AdminConversationLogs} />
      <Route path="/admin/banned-users" component={BannedUsers} />
      <Route path="/admin/ollama-regions" component={AdminOllamaRegions} />
      <Route path="/tts-demo" component={TTSDemo} />
      <Route path="/admin/student-learning-history" component={AdminStudentLearningHistory} />
      <Route path="/student/learning-history" component={StudentLearningHistory} />
      <Route path="/tutor" component={TutorHome} />
      <Route path="/tutor/chat/:bookId" component={TutorChat} />
      <Route path="/admin/tutor-subjects" component={AdminTutorSubjects} />
      <Route path="/admin/tutor-chat-records" component={AdminTutorChatRecords} />
      <Route path="/admin/persona-books" component={AdminPersonaBooks} />
      <Route path="/admin/ai-classroom" component={AdminAIClassroom} />
      <Route path="/admin/suggestion-questions" component={AdminSuggestionQuestions} />
      <Route path="/admin/watermark-settings" component={AdminWatermarkSettings} />
      <Route path="/admin/voucher-records" component={AdminVoucherRecords} />
      <Route path="/admin/member-identity" component={AdminMemberIdentity} />
      <Route path="/admin/content-overview" component={AdminContentOverview} />
      <Route path="/my-notes" component={MyNotes} />
      <Route path="/admin/question-bank-import" component={AdminQuestionBankImport} />
      <Route path="/admin/exam-set-edit/:setId" component={AdminExamSetEdit} />
      <Route path="/admin/question-bank-center" component={AdminQuestionBankCenter} />
      <Route path="/admin/question-bank-center/:setId" component={AdminQuestionBankCenter} />
      <Route path="/exam-paper" component={GetExamPaper} />
      <Route path="/exam-notes" component={ExamNotes} />
      <Route path="/exam-question-bank" component={ExamQuestionBank} />
      <Route path="/study-help" component={StudyHelp} />
      <Route path="/study-help-notes" component={StudyHelpNotes} />
      <Route path="/book-only-qa-test" component={BookOnlyQaTest} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
    </Suspense>
  );
}

// 全站學生存取守衛：非管理員用戶在系統關閉時顯示維護頁面
function StudentAccessGuard({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [location] = useLocation();
  const { data: accessData, isLoading: accessLoading } = trpc.featureToggles.getStudentAccess.useQuery(undefined, {
    refetchOnWindowFocus: false,
    staleTime: 30000, // 30 秒快取
  });

  // 管理員不受限制
  const isAdmin = user?.role === 'admin';
  // 管理員路由不受限制
  const isAdminRoute = location.startsWith('/admin') || location.startsWith('/teacher');

  if (authLoading || accessLoading) return <>{children}</>;

  // 系統已關閉，且非管理員、非管理員路由
  if (!isAdmin && !isAdminRoute && accessData?.enabled === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="text-center max-w-md mx-auto px-6">
          <div className="text-6xl mb-6">🔒</div>
          <h1 className="text-3xl font-bold text-gray-800 mb-4">系統尚未開放</h1>
          <p className="text-gray-600 text-lg mb-2">iBrain 智匯目前正在準備中</p>
          <p className="text-gray-500">系統即將開放，敬請期待！</p>
          <div className="mt-8 p-4 bg-white/60 rounded-xl border border-blue-200">
            <p className="text-sm text-gray-500">如有問題，請聯繫管理員</p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function AppContent() {
  const [location] = useLocation();
  const { user, loading } = useAuth();
  // 首次登入彈窗已停用，直接進入首頁
  const [showWelcomeModal] = useState(false);

  // Chat 頁面自帶整合導覽列，隱藏全站 Navbar
  const isChatPage = location === '/chat' || location.startsWith('/chat/');
  // TutorChat 頁面自帶 h-screen 佈局，不需要外層包裹
  const isTutorChatPage = location.startsWith('/tutor/chat/');
  // VideoCourse 頁面自帶全屏佈局，需要 Navbar 但不需要 overflow-y-auto 包裹
  const isVideoCoursePage = location === '/video-course' || location.startsWith('/video-course/');
  // SmartBooks 頁面自己管理內部滾動，外層不需要 overflow-y-auto
  const isSmartBooksPage = location === '/smart-books' || location.startsWith('/smart-books/') || location.startsWith('/smart-books?');
  // SmartSolve 頁面自帶 Navbar，不需要外層再加
  const isSmartSolvePage = location === '/smart-solve' || location.startsWith('/smart-solve/');
  // LearningMaterialView 自帶 h-screen 全屏佈局，不需要 Navbar 也不需要 overflow-y-auto
  const isLearningPage = location.startsWith('/learning/');
  // 後台頁面統一加入 AdminNavbar（漢堡選單）
  const isAdminPage = location === '/admin' || location.startsWith('/admin/');
  // 身分選擇對話框：已登入且尚未設定身分時顯示（identityType 為 'unset' 或 null 都要顯示）
  const identityNotSet = !loading && !!user && !isAdminPage && (
    (user as any).identityType === 'unset' ||
    (user as any).identityType === null ||
    (user as any).identityType === undefined
  );
  const showIdentityModal = identityNotSet;
  return (
    <StudentAccessGuard>
      {/* 身分選擇對話框 */}
      {showIdentityModal && <IdentitySelectionModal open={showIdentityModal} onClose={() => {}} />}
      {/* 全域金幣飛走動畫，Portal 到 body，不受頁面切換影響 */}
      <CoinAnimation />
      {isChatPage ? (
        <Router />
      ) : isTutorChatPage ? (
        // TutorChat 自帶 h-screen 佈局，不需要外層 overflow 包裹
        <Router />
      ) : isLearningPage ? (
        // LearningMaterialView 自帶 position:fixed 全屏佈局，不需要外層包裹
        <Router />
      ) : isVideoCoursePage ? (
        <div className="flex flex-col" style={{ height: '100dvh', overflow: 'hidden' }}>
          <Navbar />
          <div className="flex-1 min-h-0" style={{ overflow: 'hidden' }}>
            <Router />
          </div>
        </div>
      ) : isSmartBooksPage ? (
        <div className="flex flex-col" style={{ height: '100dvh', overflow: 'hidden' }}>
          <Navbar />
          <div className="flex-1 min-h-0" style={{ overflowY: 'auto', WebkitOverflowScrolling: 'touch', position: 'relative' }}>
            <Router />
          </div>
        </div>
      ) : isSmartSolvePage ? (
        // SmartSolve 自帶 Navbar，不需要外層再加
        <Router />
      ) : (
        <div className="flex flex-col" style={{ height: '100dvh', overflow: 'hidden' }}>
          <Navbar />
          {isAdminPage && <AdminNavbar />}
          <div className="flex-1 min-h-0" style={{ overflowY: 'auto', WebkitOverflowScrolling: 'touch', position: 'relative' }}>
            <Router />
          </div>
        </div>
      )}
      <FixedHomeShortcut />
    </StudentAccessGuard>
  );
}

function FixedHomeShortcut() {
  const [location, setLocation] = useLocation();
  const isHome = location === "/" || location === "/home-old";
  const hideOnFocusedTool = location === "/book-only-qa-test";

  if (isHome || hideOnFocusedTool) return null;

  return (
    <button
      type="button"
      onClick={() => setLocation("/")}
      className="fixed bottom-5 right-5 z-[70] flex h-11 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-4 text-sm font-medium text-slate-700 shadow-lg shadow-slate-900/10 backdrop-blur transition hover:border-blue-300 hover:text-blue-700 hover:shadow-xl"
      title="回到首頁"
      aria-label="回到首頁"
    >
      <HomeIcon className="h-4 w-4" />
      <span>首頁</span>
    </button>
  );
}

// 試玩轉正提示：獨立元件，掛載在全域層
function TrialUpgradePrompt() {
  const { showModal, handleClose, currentBalance } = useTrialUpgradePrompt();
  return (
    <TrialUpgradeModal
      open={showModal}
      onClose={handleClose}
      currentBalance={currentBalance}
    />
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <FloatingNotepadProvider>
            <Toaster />
            <LowCreditsAlert />
            <WarningAlert />
            <ChecklistWidget />
            {/* 試玩轉正提示：點數剩 2 點時自動彈出 */}
            <TrialUpgradePrompt />
            {/* 全域浮動筆記視窗，Portal 到 body，不受頁面切換影響 */}
            <FloatingNotepad />
            <AppContent />
          </FloatingNotepadProvider>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
