import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GraduationCap, Lock, CheckCircle } from "lucide-react";
import { toast } from "sonner";

// 班內生驗證頁面（假驗證：任何帳密都能進）
export default function ClassStudentVerify() {
  const [, navigate] = useLocation();
  const [studentId, setStudentId] = useState("");
  const [password, setPassword] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  // 從 URL 取得 courseId 和 returnUrl
  const params = new URLSearchParams(window.location.search);
  const courseId = params.get("courseId");
  const teacherId = params.get("teacherId");
  const returnUrl = params.get("returnUrl") || "/teacher-material-learning";

  const handleVerify = async () => {
    if (!studentId.trim()) {
      toast.error("請輸入學員編號");
      return;
    }
    setIsVerifying(true);
    // 假驗證：等待 1 秒後直接通過
    await new Promise(resolve => setTimeout(resolve, 1000));
    setIsVerifying(false);
    setVerified(true);
    // 儲存驗證狀態到 sessionStorage
    const verifiedCourses: string[] = JSON.parse(sessionStorage.getItem("class_verified_courses") || "[]");
    if (courseId && !verifiedCourses.includes(courseId)) {
      verifiedCourses.push(courseId);
      sessionStorage.setItem("class_verified_courses", JSON.stringify(verifiedCourses));
    }
    toast.success("驗證成功！正在進入課程...");
    // 2 秒後跳轉
    setTimeout(() => {
      if (teacherId && courseId) {
        navigate(`/teacher-learning-zone/${teacherId}?courseId=${courseId}`);
      } else {
        navigate(returnUrl);
      }
    }, 1500);
  };

  if (verified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-50 to-emerald-100">
        <Card className="w-full max-w-md shadow-lg">
          <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
            <CheckCircle className="h-16 w-16 text-green-500" />
            <h2 className="text-xl font-bold text-green-700">驗證成功！</h2>
            <p className="text-muted-foreground text-center">正在進入課程，請稍候...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 to-amber-100">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center pb-2">
          <div className="flex justify-center mb-3">
            <div className="bg-orange-100 rounded-full p-4">
              <GraduationCap className="h-10 w-10 text-orange-600" />
            </div>
          </div>
          <CardTitle className="text-2xl">班內生驗證</CardTitle>
          <CardDescription className="text-base mt-1">
            此課程僅限班內學員存取，請輸入您的學員編號與密碼進行驗證
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">學員編號</label>
            <Input
              placeholder="請輸入學員編號（例如：S12345）"
              value={studentId}
              onChange={e => setStudentId(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleVerify()}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">密碼</label>
            <Input
              type="password"
              placeholder="請輸入密碼"
              value={password}
              onChange={e => setPassword(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleVerify()}
            />
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2">
            <Lock className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
            <p className="text-xs text-amber-700">
              驗證成功後，您可以免費存取此課程的所有教材，無需扣除點數。
            </p>
          </div>
          <Button
            className="w-full bg-orange-600 hover:bg-orange-700 text-white"
            onClick={handleVerify}
            disabled={isVerifying}
          >
            {isVerifying ? "驗證中..." : "驗證並進入課程"}
          </Button>
          <Button
            variant="ghost"
            className="w-full text-muted-foreground"
            onClick={() => navigate("/teacher-material-learning")}
          >
            返回教材專區
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
