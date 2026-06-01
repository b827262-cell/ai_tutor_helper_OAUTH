import { Toaster } from "sonner";

import React, { useState, useEffect } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { LowCreditsAlert } from "@/components/LowCreditsAlert";
import { ChecklistWidget } from "@/components/ChecklistWidget";
import AdminChecklistReports from "@/pages/AdminChecklistReports";
import { WarningAlert } from "@/components/WarningAlert";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { trpc } from "@/lib/trpc";
import { useAuth } from "./_core/hooks/useAuth";
import Home from "./pages/Home";
import Chat from "./pages/Chat";
import Dashboard from "./pages/Dashboard";
import AdminDashboard from "./pages/AdminDashboard";
import { AdminNavbar } from "./components/AdminNavbar";
import Practice from "./pages/Practice";
import Stats from "./pages/Stats";
import AdminQuestions from "./pages/AdminQuestions";
import WrongQuestions from "./pages/WrongQuestions";
import ExamPractice from "./pages/ExamPractice";
import LearningStats from "./pages/LearningStats";
import AdminCategories from "./pages/AdminCategories";
import AdminQuestionManagement from "./pages/AdminQuestionManagement";
import { KnowledgeBase } from "./pages/KnowledgeBase";
import ExamQuestions from "./pages/ExamQuestions";
import AdminPdfCategories from "./pages/AdminPdfCategories";
import PdfDetail from "./pages/PdfDetail";
import PdfReader from "./pages/PdfReader";
import { QuestionBankManagement } from "./pages/QuestionBankManagement";
import QuestionBankList from "./pages/QuestionBankList";
import QuestionDetail from "./pages/QuestionDetail";
import { FeedbackManagement } from "./pages/FeedbackManagement";
import QuestionEditor from "./pages/QuestionEditor";
import StudentPortal from "./pages/StudentPortal";
import { AnnouncementManagement } from "./pages/AnnouncementManagement";
import { AdminCalendarManagement } from "./pages/AdminCalendarManagement";
import { CrawlerManagement } from "./pages/CrawlerManagement";
import BannerManagement from "./pages/BannerManagement";
import ExamDownloader from "./pages/ExamDownloader";
import GraduateExamBrowser from "./pages/GraduateExamBrowser";
import PdfEditor from "./pages/PdfEditor";
import GaodianPublicExam from "./pages/GaodianPublicExam";
import GaodianGraduateExam from "./pages/GaodianGraduateExam";
import IbrainPackages from "./pages/IbrainPackages";
import IbrainQuestionReview from "./pages/IbrainQuestionReview";
import LearningResourcesManagement from "./pages/LearningResourcesManagement";
import PracticeExamManagement from "./pages/PracticeExamManagement";
import LatexValidationReport from "./pages/LatexValidationReport";
import QualityReport from "./pages/QualityReport";
import ConversationHistory from "./pages/ConversationHistory";
import ExternalSearchAdmin from "./pages/ExternalSearchAdmin";
import WebSearchStats from "./pages/WebSearchStats";
import AdminCreditsManagement from "./pages/AdminCreditsManagement";
import CreditsHistory from "./pages/CreditsHistory";
import StudentRecords from "./pages/StudentRecords";
import BehaviorAlerts from "./pages/BehaviorAlerts";
import PurchaseHistory from "./pages/PurchaseHistory";
import AdminCreditsStats from "./pages/AdminCreditsStats";
import { KnowledgeLearning } from "./pages/KnowledgeLearning";
import { GuidedLearning } from "./pages/GuidedLearning";
import { KnowledgeLearningChat } from "./pages/KnowledgeLearningChat";
import LearningMaterialsManage from "./pages/LearningMaterialsManage";
import LearningMaterialEdit from "./pages/LearningMaterialEdit";
import LearningMaterialsList from "./pages/LearningMaterialsList";
import LearningMaterialView from "./pages/LearningMaterialView";
import TeacherMaterialLearning from "./pages/TeacherMaterialLearning";
import TeacherLearningZone from "./pages/TeacherLearningZone";
import LearningNotes from "./pages/LearningNotes";
import LearningNoteDetail from "./pages/LearningNoteDetail";
import LawLearning from "./pages/LawLearning";
import LawMistakes from "./pages/LawMistakes";
import MyBookmarks from "./pages/MyBookmarks";
import ChapterLearning from "./pages/student/ChapterLearning";
import ChapterQuiz from "./pages/student/ChapterQuiz";
import LearningProgress from "./pages/student/LearningProgress";
import QuizWrongQuestions from "./pages/QuizWrongQuestions";
import QuizHistory from "./pages/QuizHistory";
import UserManagement from "./pages/UserManagement";
import TeacherManagement from "./pages/admin/TeacherManagement";
import AdminFeatureToggles from "./pages/AdminFeatureToggles";
import StudentQuestions from "./pages/admin/StudentQuestions";
import TeacherQuestions from "./pages/teacher/TeacherQuestions";
import QACacheManagement from "./pages/QACacheManagement";
import TokenStatsPage from "./pages/TokenStatsPage";
import QACacheSettings from "./pages/QACacheSettings";
import QARecordsManagement from "./pages/QARecordsManagement";
import FrequentQuestions from "./pages/FrequentQuestions";
import EssayPractice from "./pages/EssayPractice";
import LectureMaterialsManagement from "./pages/LectureMaterialsManagement";
import MaterialContentView from "./pages/MaterialContentView";
import MaterialConversationManagement from "./pages/MaterialConversationManagement";
import EssayAnswer from "./pages/EssayAnswer";
import EssayHistory from "./pages/EssayHistory";
import EssayHistoryDetail from "./pages/EssayHistoryDetail";
import EssayManagement from "./pages/EssayManagement";
import AdminAvatarPreview from "./pages/AdminAvatarPreview";
import AdminApiKeys from "./pages/AdminApiKeys";
import Navbar from "./components/Navbar";
import { CoinAnimation } from "./components/CoinAnimation";
import Notes from "./pages/Notes";
import AuditoryHall from "./pages/AuditoryHall";
import AdminAuditoryHall from "./pages/AdminAuditoryHall";
import ClassStudentVerify from "./pages/ClassStudentVerify";
import AdminConversationLogs from "./pages/AdminConversationLogs";
import BannedUsers from "./pages/BannedUsers";
import CreditRulesAdmin from "./pages/admin/CreditRulesAdmin";
import { CreditRulesWelcomeModal } from "./components/CreditRulesWelcomeModal";
import { IdentitySelectionModal } from "./components/IdentitySelectionModal";
import { TrialUpgradeModal } from "./components/TrialUpgradeModal";
import { useTrialUpgradePrompt } from "./_core/hooks/useTrialUpgradePrompt";
import AdminAiQuestionBank from "./pages/AdminAiQuestionBank";
import AdminAiSettings from "./pages/AdminAiSettings";
import AiQuestionPractice from "./pages/AiQuestionPractice";
import SourceQuestionEditor from "./pages/SourceQuestionEditor";
import AdminSmartBooks from "./pages/AdminSmartBooks";
import AdminSmartSolve from "./pages/AdminSmartSolve";
import SmartSolve from "./pages/SmartSolve";
import AdminQAManager from "./pages/AdminQAManager";
import AdminQuizManager from "./pages/AdminQuizManager";
import AdminSmartBookVerifications from "./pages/AdminSmartBookVerifications";
import AdminSmartBookQuizStats from "./pages/AdminSmartBookQuizStats";
import AdminSmartBookUnitQA from "./pages/AdminSmartBookUnitQA";
import AdminLessonPointEdit from "./pages/AdminLessonPointEdit";
import SmartBooks from "./pages/SmartBooks";
import AccountingAssistant from "./pages/AccountingAssistant";
import VideoCourse from "./pages/VideoCourse";
import AdminVideoCourse from "./pages/AdminVideoCourse";
import AdminOllamaRegions from "./pages/AdminOllamaRegions";
import TTSDemo from "./pages/TTSDemo";
import AdminStudentLearningHistory from "./pages/AdminStudentLearningHistory";
import StudentLearningHistory from "./pages/StudentLearningHistory";
import AdminSmartBookExamSets from "./pages/AdminSmartBookExamSets";
import TutorHome from "./pages/TutorHome";
import TutorChat from "./pages/TutorChat";
import AdminTutorSubjects from "./pages/AdminTutorSubjects";
import AdminTutorChatRecords from "./pages/AdminTutorChatRecords";
import AdminPersonaBooks from "./pages/AdminPersonaBooks";
import AdminAIClassroom from "./pages/AdminAIClassroom";
import AdminSuggestionQuestions from "./pages/AdminSuggestionQuestions";
import MyNotes from "./pages/MyNotes";
import AdminWatermarkSettings from "./pages/AdminWatermarkSettings";
import AdminVoucherRecords from "./pages/AdminVoucherRecords";
import AdminMemberIdentity from "./pages/AdminMemberIdentity";


function Router() {
  return (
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
      <Route path="/admin/smart-books/:bookId/quiz" component={AdminQuizManager} />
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
      <Route path="/my-notes" component={MyNotes} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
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
  const isSmartBooksPage = location === '/smart-books' || location.startsWith('/smart-books/');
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
    </StudentAccessGuard>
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
          <Toaster />
          <LowCreditsAlert />
          <WarningAlert />
          <ChecklistWidget />
          {/* 試玩轉正提示：點數剩 2 點時自動彈出 */}
          <TrialUpgradePrompt />
          <AppContent />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
