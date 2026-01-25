/**
 * 管理後台導覽列組件
 * 在所有管理後台頁面顯示，方便快速切換
 */

import { Button } from "@/components/ui/button";
import { Home, BookOpen, MessageSquare, BarChart3, Image } from "lucide-react";
import { useLocation } from "wouter";

export function AdminNavbar() {
  const [location, setLocation] = useLocation();

  const navItems = [
    { path: "/admin", label: "管理員後台", icon: Home },
    { path: "/admin/categories", label: "類科管理", icon: null },
    { path: "/admin/questions", label: "問題管理", icon: BookOpen },
    { path: "/admin/exam-questions", label: "考題管理", icon: BookOpen },
    { path: "/admin/knowledge-base", label: "知識庫管理", icon: BookOpen },
    { path: "/admin/feedback", label: "意見回饋", icon: MessageSquare },
    { path: "/admin/announcements", label: "公告管理", icon: null },
    { path: "/admin/banners", label: "Banner管理", icon: Image },
  ];

  return (
    <nav className="border-b bg-card sticky top-16 z-40">
      <div className="container mx-auto px-4 py-3 flex items-center gap-2 overflow-x-auto">
        {navItems.map((item) => {
          const isActive = location === item.path || (item.path !== "/admin" && location.startsWith(item.path));
          const Icon = item.icon;
          
          return (
            <Button
              key={item.path}
              variant={isActive ? "default" : "outline"}
              size="sm"
              onClick={() => setLocation(item.path)}
              className="flex-shrink-0"
            >
              {Icon && <Icon className="w-4 h-4 mr-2" />}
              {item.label}
            </Button>
          );
        })}
      </div>
    </nav>
  );
}
