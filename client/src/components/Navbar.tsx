import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Brain, Home, MessageSquare, BookOpen, Library, BarChart3, AlertCircle, LogOut, MessageCircle } from "lucide-react";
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
import { useState } from "react";

export default function Navbar() {
  const [location, setLocation] = useLocation();
  const { user } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      toast.success("已登出");
      window.location.href = "/";
    },
  });

  const navItems = [
    { path: "/", label: "首頁", icon: Home },
    { path: "/chat", label: "對話", icon: MessageSquare },
    { path: "/admin/knowledge-base", label: "知識庫", icon: Library, adminOnly: true },
    { path: "/admin/question-bank", label: "題目庫", icon: BookOpen, adminOnly: true },
    { path: "/stats", label: "學習統計", icon: BarChart3 },
    { path: "/wrong-questions", label: "錯題本", icon: AlertCircle },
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
          <span>iBrain智能助教</span>
        </Link>

        {/* Navigation Links */}
        <div className="flex items-center gap-1">
          {navItems.map((item) => {
            // 如果是管理員專用功能，檢查權限
            if (item.adminOnly && user?.role !== "admin") {
              return null;
            }

            const Icon = item.icon;
            return (
              <Button
                key={item.path}
                variant={isActive(item.path) ? "default" : "ghost"}
                size="sm"
                onClick={() => setLocation(item.path)}
                className="gap-1 flex-col sm:flex-row h-auto py-1 px-2 sm:px-3"
                title={item.label}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] sm:text-sm">{item.label}</span>
              </Button>
            );
          })}
        </div>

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
                    {user.role === "admin" ? "管理員" : "學生"}
                  </span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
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
