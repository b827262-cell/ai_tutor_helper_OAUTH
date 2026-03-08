import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GraduationCap, Lock, CheckCircle, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";

// 班內生驗證頁面（支援課程群組 courseId 和學習資料 materialId 兩種模式）
export default function ClassStudentVerify() {
  const [, navigate] = useLocation();
  const [classCode, setClassCode] = useState("");
  const [verified, setVerified] = useState(false);

  // 從 URL 取得參數
  const params = new URLSearchParams(window.location.search);
  const courseId = params.get("courseId");
  const teacherId = params.get("teacherId");
  const materialId = params.get("materialId");
  const returnUrl = params.get("returnUrl") || "/student/learning-materials";

  // 判斷驗證模式
  const isMaterialMode = !!materialId && !courseId;

  // 驗證課程群組密碼（lectureCourses 用）
  const verifyCourseCodeMutation = trpc.lectureCourses.verifyClassCode.useMutation({
    onSuccess: () => {
      handleVerifySuccess();
    },
    onError: (err) => {
      toast.error(err.message || "驗證失敗，請確認驗證碼是否正確");
    },
  });

  // 驗證學習資料密碼（learningMaterials 用）
  const verifyMaterialCodeMutation = trpc.learningMaterials.verifyClassCode.useMutation({
    onSuccess: () => {
      handleVerifySuccess();
    },
    onError: (err) => {
      toast.error(err.message || "驗證失敗，請確認驗證碼是否正確");
    },
  });

  const handleVerifySuccess = () => {
    setVerified(true);
    // 儲存驗證狀態到 sessionStorage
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
      } else if (materialId) {
        navigate(`/student/learning-materials/${materialId}`);
      } else {
        navigate(returnUrl);
      }
    }, 1200);
  };

  const handleVerify = () => {
    if (!classCode.trim()) {
      toast.error("請輸入班級驗證碼");
      return;
    }
    if (isMaterialMode) {
      // 學習資料模式
      verifyMaterialCodeMutation.mutate({
        materialId: parseInt(materialId!),
        code: classCode.trim(),
      });
    } else if (courseId) {
      // 課程群組模式
      verifyCourseCodeMutation.mutate({
        courseId: parseInt(courseId),
        classCode: classCode.trim(),
      });
    } else {
      toast.error("無效的驗證請求");
    }
  };

  const handleBack = () => {
    if (teacherId) {
      navigate("/teacher-material-learning");
    } else {
      navigate("/student/learning-materials");
    }
  };

  const isPending = verifyCourseCodeMutation.isPending || verifyMaterialCodeMutation.isPending;

  if (verified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-50 to-emerald-100">
        <Card className="w-full max-w-md shadow-lg">
          <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
            <CheckCircle className="h-16 w-16 text-green-500" />
            <h2 className="text-xl font-bold text-green-700">驗證成功！</h2>
            <p className="text-muted-foreground text-center">正在進入，請稍候...</p>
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
            此{isMaterialMode ? "資料" : "課程"}僅限班內學員存取，請輸入班級驗證碼進行驗證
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
              班級驗證碼由老師或管理員提供。驗證成功後，您可以免費存取此{isMaterialMode ? "資料" : "課程的所有教材"}，無需扣除點數。
            </p>
          </div>
          <Button
            className="w-full bg-orange-600 hover:bg-orange-700 text-white"
            onClick={handleVerify}
            disabled={isPending}
          >
            {isPending ? "驗證中..." : "驗證並進入"}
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
