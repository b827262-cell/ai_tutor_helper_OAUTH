import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Brain, Home, MessageSquare, BookOpen, Library, BarChart3, AlertCircle, LogOut, MessageCircle, GraduationCap, FileEdit, Coins, Users } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { FeedbackDialog } from "@/components/FeedbackDialog";
import React, { useState } from "react";

export default function Navbar() {
  const [location, setLocation] = useLocation();
  const { user } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  
  // 獲取未讀公告數量
  const unreadCountQuery = trpc.announcement.getUnreadCount.useQuery(undefined, {
    enabled: !!user,
    refetchInterval: 60000, // 每 60 秒重新獲取
  });
  
  // 獲取點數餘額
  const creditsQuery = trpc.credits.getBalance.useQuery(undefined, {
    enabled: !!user,
  });
  
  // 首次登入贈點
  const claimInitialGrantMutation = trpc.credits.claimInitialGrant.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.success(data.message);
        creditsQuery.refetch();
      }
    },
  });

  // 檢查是否已領取首次贈點
  const checkInitialGrantQuery = trpc.credits.checkInitialGrant.useQuery(undefined, {
    enabled: !!user,
  });
  
  // 當用戶登入時，自動檢查並領取首次贈點（改為檢查 hasReceived 而非預數是否為 0）
  React.useEffect(() => {
    if (user && checkInitialGrantQuery.data?.hasReceived === false) {
      claimInitialGrantMutation.mutate();
    }
  }, [user, checkInitialGrantQuery.data?.hasReceived]);
  
  // 功能開關設定（每次掛載都重新請求，確保開關狀態即時生效）
  const featureTogglesQuery = trpc.featureToggles.getAll.useQuery(undefined, {
    staleTime: 0, // 不使用快取，每次都重新請求
    gcTime: 0, // 不保留快取，查詢完成後立即清除
    refetchOnMount: 'always', // 每次組件掛載都強制重新請求（覆蓋全域 false 設定）
    refetchOnWindowFocus: true, // 切換視窗後也重新請求
    refetchInterval: false, // 不自動輪詢
  });
  const featureToggles = featureTogglesQuery.data?.toggles;
  const isAdmin = user?.role === "admin";

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      toast.success("已登出");
      window.location.href = "/";
    },
  });

  // 根據功能開關決定導覽項目（管理員永遠看得到所有功能）
  // 注意：featureToggles 載入中時 (undefined) 預設隱藏（避免閃爍顯示後消失）
  // 但若用戶是管理員，永遠顯示
  const togglesLoaded = featureTogglesQuery.isFetched;
  // 安全判斷：只有明確為 true 時才顯示（避免 undefined !== false 導致誤判）
  // 未載入完成時（!togglesLoaded）預設隱藏，避免閃爍顯示後消失
  const studentPortalEnabled = isAdmin || (togglesLoaded && featureToggles?.student_portal === true);
  const navItems = [
    { path: "/", label: "首頁", icon: Home },
    { path: "/chat", label: "對話", icon: MessageSquare },
    ...(studentPortalEnabled ? [{ path: "/student", label: "智能專區", icon: BarChart3 }] : []),
  ];

  // 管理員專用選項（在側邊導覽列顯示）
  const adminNavItems = [
    { path: "/graduate-exam", label: "研究所考古題", icon: GraduationCap },
  ];

  const isActive = (path: string) => {
    if (path === "/") return location === "/";
    return location.startsWith(path);
  };

  return (
    <nav className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
      <div className="container flex h-16 items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 font-bold text-lg hover:opacity-80 transition-opacity">
          <Brain className="w-6 h-6 text-primary" />
          <span>iBrain 智匯</span>
        </Link>

        {/* Navigation Links */}
        <div className="flex items-center gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isStudentPortal = item.path === "/student";
            const unreadCount = unreadCountQuery.data?.unreadCount || 0;
            
            return (
              <Button
                key={item.path}
                variant={isActive(item.path) ? "default" : "ghost"}
                size="sm"
                onClick={() => setLocation(item.path)}
                className="gap-1 flex-col sm:flex-row h-auto py-1 px-2 sm:px-3 relative"
                title={item.label}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] sm:text-sm">{item.label}</span>
                {/* 未讀公告徵章 */}
                {isStudentPortal && unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex items-center justify-center w-5 h-5 text-[10px] font-bold text-white bg-red-500 rounded-full">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Button>
            );
          })}
        </div>

        {/* Credits Display with Dropdown */}
        {user && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="flex items-center gap-2 px-3 py-1 bg-primary/10 rounded-full hover:bg-primary/20">
                <Coins className="w-4 h-4 text-primary" />
                <span className="text-sm font-semibold">
                  {creditsQuery.data?.balance ?? 0}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>點數明細</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <div className="px-2 py-2 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">永久點數</span>
                  <span className="text-sm font-semibold">{creditsQuery.data?.permanentCredits ?? 0}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">每日點數</span>
                  <span className="text-sm font-semibold">{creditsQuery.data?.dailyCredits ?? 0}</span>
                </div>
                <DropdownMenuSeparator />
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold">總點數</span>
                  <span className="text-sm font-semibold text-primary">{creditsQuery.data?.balance ?? 0}</span>
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/credits-history" className="cursor-pointer">
                  查看點數歷史
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        
        {/* Feedback Button */}
        {user && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFeedbackOpen(true)}
            className="gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span className="hidden sm:inline">意見回饋</span>
          </Button>
        )}

        {/* User Menu */}
        {user && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="rounded-full">
                <Avatar>
                  <AvatarFallback>
                    {user.name?.charAt(0).toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>
                <div className="flex flex-col">
                  <span>{user.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {/* 優先顯示 teachingRole，如果沒有則顯示 role */}
                    {user.teachingRole === "teacher" ? "老師" : 
                     user.teachingRole === "assistant" ? "助教" : 
                     user.role === "admin" ? "管理員" : 
                     "學生"}
                  </span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              
              {/* 老師專屬導航 */}
              {user.teachingRole === "teacher" && (
                <>
                  <DropdownMenuItem onClick={() => setLocation("/teacher/questions")}>
                    <FileEdit className="w-4 h-4 mr-2" />
                    我的考題
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/admin/student-questions")}>
                    <MessageSquare className="w-4 h-4 mr-2" />
                    學生問題
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              
              {/* 助教專屬導航 */}
              {user.teachingRole === "assistant" && (
                <>
                  <DropdownMenuItem onClick={() => setLocation("/admin/student-questions")}>
                    <MessageSquare className="w-4 h-4 mr-2" />
                    學生問題
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              
              {/* 管理員專屬導航 */}
              {user.role === "admin" && (
                <>
                  <DropdownMenuItem onClick={() => setLocation("/admin")}>
                    管理後台
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/admin/teachers")}>
                    <Users className="w-4 h-4 mr-2" />
                    老師管理
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/material-conversation-management")}>
                    <MessageSquare className="w-4 h-4 mr-2" />
                    教材學習對話管理
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem
                onClick={() => logoutMutation.mutate()}
                className="text-destructive"
              >
                <LogOut className="w-4 h-4 mr-2" />
                登出
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      
      {/* Feedback Dialog */}
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </nav>
  );
}
