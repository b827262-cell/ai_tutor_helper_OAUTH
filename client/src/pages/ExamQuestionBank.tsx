import { useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { MyQuestionBankTab } from "./MyQuestionBankTab";

export default function ExamQuestionBank() {
  const [, navigate] = useLocation();

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50 to-white">
      {/* 頂部導覽 */}
      <div className="sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-amber-100 px-4 py-3 flex items-center gap-3">
        <button
          onClick={() => navigate("/exam-paper")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          返回考古題
        </button>
        <div className="flex items-center gap-2">
          <span className="text-lg">📚</span>
          <h1 className="text-base font-semibold text-foreground">我的考古題庫</h1>
        </div>
        <p className="text-xs text-muted-foreground ml-auto hidden sm:block">
          從考古題截圖問 AI 後，選擇「選擇題（自創題庫）」模式，即可將 AI 出的題目存入此題庫
        </p>
      </div>

      {/* 題庫主體（複用 MyQuestionBankTab） */}
      <div className="max-w-5xl mx-auto px-4 py-6">
        <MyQuestionBankTab source="exam" />
      </div>
    </div>
  );
}
