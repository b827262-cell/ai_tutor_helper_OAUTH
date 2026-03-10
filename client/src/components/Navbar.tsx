import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Brain, Home, MessageSquare, BookOpen, Library, BarChart3, AlertCircle, LogOut, MessageCircle, GraduationCap, FileEdit, Coins, Users, ShoppingCart, Bookmark, Headphones, ShieldOff } from "lucide-react";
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
  
  // 自動發放首次贈點 + 每日贈點（登入後呼叫一次）
  const autoGrantMutation = trpc.credits.autoGrant.useMutation({
    onSuccess: (data) => {
      if (data.initialGranted) {
        toast.success(`🎉 首次登入贈送 ${data.initialAmount} 點！`);
      }
      if (data.dailyGranted) {
        toast.success(`☀️ 今日贈送 ${data.dailyAmount} 點！`);
      }
      if (data.initialGranted || data.dailyGranted) {
        creditsQuery.refetch();
      }
    },
  });

  // 讀取購買點數開關設定（公開查詢）
  const purchaseEnabledQuery = trpc.credits.getPurchaseEnabled.useQuery(undefined, {
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });
  const purchaseEnabled = purchaseEnabledQuery.data?.enabled ?? false;

  // 當用戶登入時，自動觸發贈點
  const autoGrantCalledRef = React.useRef(false);
  React.useEffect(() => {
    if (user && !autoGrantCalledRef.current && !autoGrantMutation.isPending) {
      autoGrantCalledRef.current = true;
      autoGrantMutation.mutate();
    }
    if (!user) {
      autoGrantCalledRef.current = false;
    }
  }, [user]);
  
  // 外部開關（學生用）
  const featureTogglesQuery = trpc.featureToggles.getAll.useQuery(undefined, {
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: false,
  });
  const featureToggles = featureTogglesQuery.data?.toggles;
  const isAdmin = user?.role === "admin";
  // 管理員開關（含內部）
  const adminTogglesQuery = trpc.featureToggles.getAllAdmin.useQuery(undefined, {
    enabled: isAdmin,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      toast.success("已登出");
      window.location.href = "/";
    },
  });

  const togglesLoaded = featureTogglesQuery.isFetched;
  // 管理員：外部開啟 OR 內部開啟 都顯示導覽項目；學生：只看外部開關
  const studentPortalEnabled = (() => {
    if (!togglesLoaded) return false;
    if (isAdmin && adminTogglesQuery.isFetched) {
      const ext = adminTogglesQuery.data?.external?.student_portal === true;
      const int = adminTogglesQuery.data?.internal?.student_portal === true;
      return ext || int;
    }
    return featureToggles?.student_portal === true;
  })();
  const navItems = [
    { path: "/", label: "首頁", icon: Home },
    // { path: "/chat", label: "對話", icon: MessageSquare }, // 隱藏：改由首頁點助教頭像進入
    ...(studentPortalEnabled ? [{ path: "/student", label: "智能專區", icon: BarChart3 }] : []),

  ];

  // 管理員專用選項（在側邊導覽列顯示）
  const adminNavItems = [
    { path: "/graduate-exam", label: "研究所考古題", icon: GraduationCap },
  ];

  const isActive = (path: string) => {
    if (path === "/") return location === "/";
    const basePath = path.split('?')[0];
    return location.startsWith(basePath);
  };

  return (
    <nav className="border-b border-border bg-background sticky top-0 z-50 shadow-sm">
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
            
            const handleNavClick = () => {
              setLocation(item.path);
            };
            return (
              <Button
                key={item.path}
                variant={isActive(item.path) ? "default" : "ghost"}
                size="sm"
                onClick={handleNavClick}
                className="gap-1 flex-col sm:flex-row h-auto py-1 px-2 sm:px-3 relative"
                title={item.label}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] sm:text-sm">{item.label}</span>
                {/* 未讀公告徵章 - 已隱藏 */}
                {false && isStudentPortal && unreadCount > 0 && (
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
              {purchaseEnabled && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/credits-purchase" className="cursor-pointer font-semibold text-primary">
                      <ShoppingCart className="w-4 h-4 mr-2" />
                      購買點數
                    </Link>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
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
                  <DropdownMenuItem onClick={() => setLocation("/admin/auditory-hall")}>
                    <Headphones className="w-4 h-4 mr-2" />
                    試聽館管理
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/admin/conversation-logs")}>
                    <MessageCircle className="w-4 h-4 mr-2" />
                    對話完整記錄
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLocation("/admin/banned-users")}>
                    <ShieldOff className="w-4 h-4 mr-2 text-red-500" />
                    <span className="text-red-600">封鎖名單</span>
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
