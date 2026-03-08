import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GraduationCap, Lock, CheckCircle, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";

// 班內生驗證頁面（真正的密碼驗證）
export default function ClassStudentVerify() {
  const [, navigate] = useLocation();
  const [classCode, setClassCode] = useState("");
  const [verified, setVerified] = useState(false);

  // 從 URL 取得參數
  const params = new URLSearchParams(window.location.search);
  const courseId = params.get("courseId");
  const teacherId = params.get("teacherId");
  const materialId = params.get("materialId");
  const returnUrl = params.get("returnUrl") || "/teacher-material-learning";

  // 驗證課程密碼（課程群組用）
  const verifyCourseCodeMutation = trpc.lectureCourses.verifyClassCode.useMutation({
    onSuccess: () => {
      setVerified(true);
      // 儲存驗證狀態
      if (courseId) {
        const verifiedCourses: string[] = JSON.parse(sessionStorage.getItem("class_verified_courses") || "[]");
        if (!verifiedCourses.includes(courseId)) {
          verifiedCourses.push(courseId);
          sessionStorage.setItem("class_verified_courses", JSON.stringify(verifiedCourses));
        }
      }
      if (materialId) {
        const verifiedMaterials: string[] = JSON.parse(sessionStorage.getItem("class_verified_materials") || "[]");
        if (!verifiedMaterials.includes(materialId)) {
          verifiedMaterials.push(materialId);
          sessionStorage.setItem("class_verified_materials", JSON.stringify(verifiedMaterials));
        }
      }
      toast.success("驗證成功！正在進入...");
      setTimeout(() => {
        if (teacherId && courseId) {
          navigate(`/teacher-learning-zone/${teacherId}?courseId=${courseId}`);
        } else {
          navigate(returnUrl);
        }
      }, 1200);
    },
    onError: (err) => {
      toast.error(err.message || "驗證失敗，請確認驗證碼是否正確");
    },
  });

  const handleVerify = () => {
    if (!classCode.trim()) {
      toast.error("請輸入班級驗證碼");
      return;
    }
    const id = courseId ? parseInt(courseId) : materialId ? parseInt(materialId) : null;
    if (!id) {
      toast.error("無效的驗證請求");
      return;
    }
    verifyCourseCodeMutation.mutate({ courseId: id, classCode: classCode.trim() });
  };

  const handleBack = () => {
    if (teacherId) {
      navigate("/teacher-material-learning");
    } else {
      navigate("/student/learning-materials");
    }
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
            此課程僅限班內學員存取，請輸入班級驗證碼進行驗證
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-1">
              <KeyRound className="w-4 h-4" />
              班級驗證碼
            </label>
            <Input
              placeholder="請輸入老師提供的班級驗證碼"
              value={classCode}
              onChange={e => setClassCode(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleVerify()}
              autoFocus
            />
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2">
            <Lock className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
            <p className="text-xs text-amber-700">
              班級驗證碼由老師或管理員提供。驗證成功後，您可以免費存取此課程的所有教材，無需扣除點數。
            </p>
          </div>
          <Button
            className="w-full bg-orange-600 hover:bg-orange-700 text-white"
            onClick={handleVerify}
            disabled={verifyCourseCodeMutation.isPending}
          >
            {verifyCourseCodeMutation.isPending ? "驗證中..." : "驗證並進入課程"}
          </Button>
          <Button
            variant="ghost"
            className="w-full text-muted-foreground"
            onClick={handleBack}
          >
            返回
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
