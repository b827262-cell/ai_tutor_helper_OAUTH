/**
 * 管理後台導覽列組件
 * 在所有管理後台頁面顯示，方便快速切換
 * 支援收合/展開功能，預設收合
 */

import { Button } from "@/components/ui/button";
import { Home, BookOpen, MessageSquare, BarChart3, Image, Download, GraduationCap, FileEdit, Cloud, Library, FileQuestion, FileText, Coins, Users, Database, TrendingUp, Settings, ClipboardCheck, PenSquare, UserCheck, AlertTriangle, BookMarked, ToggleLeft, Smile, KeyRound, Globe, Headphones, ChevronDown, ChevronUp } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useRef, useEffect, useState } from "react";

export function AdminNavbar() {
  const [location, setLocation] = useLocation();
  const [isExpanded, setIsExpanded] = useState(false);
  
  // 獲取當前用戶的權限
  const { data: permissionsData } = trpc.auth.getPermissions.useQuery();
  const permissions = permissionsData?.permissions || {};

  const navItems = [
    { path: "/admin", label: "管理員後台", icon: Home, permission: "view_dashboard" },
    { path: "/admin/categories", label: "類科管理", icon: null, permission: "manage_categories" },
    { path: "/admin/questions", label: "問題管理", icon: BookOpen, permission: "view_student_questions" },
    { path: "/admin/exam-questions", label: "考題管理", icon: BookOpen, permission: "view_exam_questions" },
    { path: "/admin/knowledge-base", label: "知識庫管理", icon: BookOpen, permission: "view_knowledge_base" },
    { path: "/admin/learning-resources", label: "學習資源管理", icon: Library, permission: "view_dashboard" },
    { path: "/admin/learning-materials", label: "學習資料管理", icon: FileText, permission: "view_dashboard" },
    { path: "/admin/lecture-materials", label: "講義知識庫管理", icon: BookMarked, permission: "view_dashboard" },
    { path: "/admin/teachers", label: "老師管理", icon: UserCheck, permission: "view_dashboard" },
    { path: "/material-conversation-management", label: "教材對話管理", icon: MessageSquare, permission: "view_dashboard" },
    { path: "/admin/auditory-hall", label: "試聽館管理", icon: Headphones, permission: "view_dashboard" },
    { path: "/admin/ai-question-bank", label: "智能題庫管理", icon: BookOpen, permission: "view_dashboard" },
    { path: "/admin/smart-books", label: "智能書本管理", icon: BookOpen, permission: "view_dashboard" },
    { path: "/admin/smart-book-quiz-stats", label: "智能書本學習紀錄", icon: BarChart3, permission: "view_dashboard" },
    { path: "/admin/smart-book-verifications", label: "學生驗證記錄", icon: ClipboardCheck, permission: "view_dashboard" },
    { path: "/admin/conversation-logs", label: "對話完整記錄", icon: MessageSquare, permission: "view_dashboard" },
    { path: "/admin/banned-users", label: "封鎖名單", icon: AlertTriangle, permission: "view_dashboard" },
    { path: "/admin/practice-exams", label: "考卷管理", icon: FileQuestion, permission: "view_dashboard" },
    { path: "/admin/feedback", label: "意見回饋", icon: MessageSquare, permission: "view_feedback" },
    { path: "/admin/announcements", label: "公告管理", icon: null, permission: "manage_announcements" },
    { path: "/admin/banners", label: "Banner管理", icon: Image, permission: "manage_banners" },
    { path: "/admin/credits", label: "點數管理", icon: Coins, permission: "view_dashboard" },
    { path: "/admin/credit-rules", label: "扣點規則設定", icon: Settings, permission: "view_dashboard" },
    { path: "/admin/users", label: "用戶管理", icon: Users, permission: "view_dashboard" },
    { path: "/admin/credits-stats", label: "點數統計", icon: BarChart3, permission: "view_dashboard" },
    { path: "/admin/qa-cache", label: "問答快取管理", icon: Database, permission: "view_dashboard" },
    { path: "/admin/essay-management", label: "申論題管理", icon: PenSquare, permission: "view_dashboard" },
    { path: "/admin/token-stats", label: "Token 統計", icon: TrendingUp, permission: "view_dashboard" },
    { path: "/admin/qa-cache-settings", label: "快取設定", icon: Settings, permission: "view_dashboard" },
    { path: "/admin/qa-records", label: "問答記錄管理", icon: ClipboardCheck, permission: "view_dashboard" },
    { path: "/admin/student-records", label: "學員學習記錄", icon: UserCheck, permission: "view_dashboard" },
    { path: "/admin/behavior-alerts", label: "異常警告", icon: AlertTriangle, permission: "view_dashboard" },
    { path: "/admin/feature-toggles", label: "功能開關設定", icon: ToggleLeft, permission: "view_dashboard" },
    { path: "/admin/avatar-preview", label: "AI助教圖片", icon: Smile, permission: "view_dashboard" },
    { path: "/admin/api-keys", label: "API Key 管理", icon: KeyRound, permission: "view_dashboard" },
    { path: "/admin/web-search-stats", label: "搜尋用量統計", icon: Globe, permission: "view_dashboard" },
    { path: "/graduate-exam", label: "研究所考古題", icon: GraduationCap, permission: "view_exam_questions" },
    { path: "/gaodian-public", label: "高點公職", icon: FileEdit, permission: "view_exam_questions" },
    { path: "/gaodian-graduate", label: "高點研究所", icon: GraduationCap, permission: "view_exam_questions" },
    { path: "/admin/exam-downloader", label: "考古題下載", icon: Download, permission: "manage_exam_questions" },
  ];
  
  // 篩選有權限的導航項目
  const filteredNavItems = navItems.filter(item => {
    if (!item.permission) return true;
    return permissions[item.permission] === true;
  });

  // 找到當前頁面在導覽列中的索引（用於決定顯示哪些項目）
  const activeIndex = filteredNavItems.findIndex(item =>
    location === item.path || (item.path !== "/admin" && location.startsWith(item.path))
  );

  // 收合時顯示的項目：當前頁面 ± 周圍幾個，最多一排（約 8 個）
  const COLLAPSED_COUNT = 8;
  const getCollapsedItems = () => {
    if (activeIndex === -1) return filteredNavItems.slice(0, COLLAPSED_COUNT);
    const start = Math.max(0, Math.min(activeIndex - 2, filteredNavItems.length - COLLAPSED_COUNT));
    return filteredNavItems.slice(start, start + COLLAPSED_COUNT);
  };

  const displayedItems = isExpanded ? filteredNavItems : getCollapsedItems();
  const hasMore = filteredNavItems.length > COLLAPSED_COUNT;

  const navRef = useRef<HTMLElement>(null);
  const [navHeight, setNavHeight] = useState(0);

  useEffect(() => {
    if (!navRef.current) return;
    const observer = new ResizeObserver(() => {
      setNavHeight(navRef.current?.offsetHeight ?? 0);
    });
    observer.observe(navRef.current);
    setNavHeight(navRef.current.offsetHeight);
    return () => observer.disconnect();
  }, [isExpanded]);

  return (
    <>
    <nav ref={navRef} className="border-b bg-card sticky top-0 z-40">
      <div className="container mx-auto px-4 py-2 flex flex-wrap gap-1.5 items-center">
        {displayedItems.map((item) => {
          const isActive = location === item.path || (item.path !== "/admin" && location.startsWith(item.path));
          const Icon = item.icon;
          
          return (
            <Button
              key={item.path}
              variant={isActive ? "default" : "outline"}
              size="sm"
              onClick={() => setLocation(item.path)}
              className="flex-shrink-0 text-xs h-7 px-2"
            >
              {Icon && <Icon className="w-3 h-3 mr-1" />}
              {item.label}
            </Button>
          );
        })}

        {/* 收合/展開按鈕 */}
        {hasMore && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsExpanded(v => !v)}
            className="flex-shrink-0 text-xs h-7 px-2 text-muted-foreground hover:text-foreground"
            title={isExpanded ? "收合導覽列" : `展開全部 ${filteredNavItems.length} 個選項`}
          >
            {isExpanded ? (
              <><ChevronUp className="w-3 h-3 mr-1" />收合</>
            ) : (
              <><ChevronDown className="w-3 h-3 mr-1" />更多 ({filteredNavItems.length - COLLAPSED_COUNT})</>
            )}
          </Button>
        )}
      </div>
    </nav>
    {navHeight > 0 && <div style={{ height: navHeight }} aria-hidden="true" />}
    </>
  );
}
