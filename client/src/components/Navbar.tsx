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
import React, { useState, useEffect, useRef, useCallback } from "react";

// 全域事件：扣款通知（帶扣除點數）
export const DEDUCT_CREDITS_EVENT = "ibrain:deductCredits";
export function emitDeductCredits(amount: number = 1) {
  window.dispatchEvent(new CustomEvent(DEDUCT_CREDITS_EVENT, { detail: { amount } }));
}

export default function Navbar() {
  const [location, setLocation] = useLocation();
  const { user } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const utils = trpc.useUtils();

  // 金幣動畫狀態
  const [flyingCoins, setFlyingCoins] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const [numberAnimating, setNumberAnimating] = useState(false);
  const coinBtnRef = useRef<HTMLButtonElement>(null);
  const flyIdRef = useRef(0);

  // 獲取未讀公告數量
  const unreadCountQuery = trpc.announcement.getUnreadCount.useQuery(undefined, {
    enabled: !!user,
    refetchInterval: 60000,
  });

  // 獲取點數餘額
  const creditsQuery = trpc.credits.getBalance.useQuery(undefined, {
    enabled: !!user,
  });

  // 自動發放首次贈點 + 每日贈點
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

  // 讀取購買點數開關
  const purchaseEnabledQuery = trpc.credits.getPurchaseEnabled.useQuery(undefined, {
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });
  const purchaseEnabled = purchaseEnabledQuery.data?.enabled ?? false;

  // 當用戶登入時，自動觸發贈點
  const autoGrantCalledRef = useRef(false);
  useEffect(() => {
    if (user && !autoGrantCalledRef.current && !autoGrantMutation.isPending) {
      autoGrantCalledRef.current = true;
      autoGrantMutation.mutate();
    }
    if (!user) {
      autoGrantCalledRef.current = false;
    }
  }, [user]);

  // 監聽扣款事件 → 播放金幣飛走動畫 + 立即更新點數
  const handleDeductCredits = useCallback((e: Event) => {
    const amount = (e as CustomEvent).detail?.amount ?? 1;

    // 取得金幣按鈕的位置，讓金幣從按鈕位置飛出
    const rect = coinBtnRef.current?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : 40;

    // 生成 amount 枚金幣（每枚稍微錯開）
    const newCoins = Array.from({ length: amount }, (_, i) => ({
      id: ++flyIdRef.current,
      x: x + (i - (amount - 1) / 2) * 18,
      y,
    }));
    setFlyingCoins(prev => [...prev, ...newCoins]);

    // 數字縮放動畫
    setNumberAnimating(true);
    setTimeout(() => setNumberAnimating(false), 500);

    // 立即樂觀更新點數（減少 amount）
    utils.credits.getBalance.setData(undefined, (old) => {
      if (!old) return old;
      return {
        ...old,
        balance: Math.max(0, old.balance - amount),
        permanentCredits: Math.max(0, old.permanentCredits - amount),
      };
    });

    // 0.8 秒後清除飛走的金幣 DOM，並從後端重新抓取最新點數
    setTimeout(() => {
      setFlyingCoins(prev => prev.filter(c => !newCoins.find(n => n.id === c.id)));
      utils.credits.getBalance.invalidate();
    }, 800);
  }, [utils]);

  useEffect(() => {
    window.addEventListener(DEDUCT_CREDITS_EVENT, handleDeductCredits);
    return () => window.removeEventListener(DEDUCT_CREDITS_EVENT, handleDeductCredits);
  }, [handleDeductCredits]);

  // 外部開關
  const featureTogglesQuery = trpc.featureToggles.getAll.useQuery(undefined, {
    staleTime: 0, gcTime: 0, refetchOnMount: 'always',
    refetchOnWindowFocus: true, refetchInterval: false,
  });
  const featureToggles = featureTogglesQuery.data?.toggles;
  const isAdmin = user?.role === "admin";
  const adminTogglesQuery = trpc.featureToggles.getAllAdmin.useQuery(undefined, {
    enabled: isAdmin, staleTime: 0, gcTime: 0,
    refetchOnMount: 'always', refetchOnWindowFocus: true,
  });

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      toast.success("已登出");
      window.location.href = "/";
    },
  });

  const togglesLoaded = featureTogglesQuery.isFetched;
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
    ...(studentPortalEnabled ? [{ path: "/student", label: "智能專區", icon: BarChart3 }] : []),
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
              </Button>
            );
          })}
        </div>

        {/* Credits Display with Dropdown + 金幣飛走動畫 */}
        {user && (
          <div className="relative">
            {/* 飛走的金幣（fixed 定位，從按鈕位置飛出） */}
            {flyingCoins.map(coin => (
              <span
                key={coin.id}
                className="coin-fly-away"
                style={{ left: coin.x, top: coin.y, position: 'fixed' }}
              >
                🪙
              </span>
            ))}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={coinBtnRef}
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-2 px-3 py-1 bg-primary/10 rounded-full hover:bg-primary/20"
                >
                  <Coins className="w-4 h-4 text-primary" />
                  <span
                    className={`text-sm font-semibold transition-colors ${numberAnimating ? 'coin-number-decrease' : ''}`}
                    key={numberAnimating ? 'animating' : 'static'}
                  >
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
          </div>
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
                    {user.teachingRole === "teacher" ? "老師" :
                     user.teachingRole === "assistant" ? "助教" :
                     user.role === "admin" ? "管理員" : "學生"}
                  </span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />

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

              {user.teachingRole === "assistant" && (
                <>
                  <DropdownMenuItem onClick={() => setLocation("/admin/student-questions")}>
                    <MessageSquare className="w-4 h-4 mr-2" />
                    學生問題
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}

              {user.role === "admin" && (
                <>
                  <DropdownMenuItem onClick={() => setLocation("/admin")}>
                    管理後台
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
