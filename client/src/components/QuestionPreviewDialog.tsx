/**
 * 題目預覽對話框
 * 顯示拆解的題目列表，讓用戶確認後再儲存
 */

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "./ui/dialog";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Badge } from "./ui/badge";
import { ScrollArea } from "./ui/scroll-area";
import { AlertCircle, CheckCircle, AlertTriangle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

interface PreviewQuestion {
  number: string;
  question: string;
  type: "multiple_choice" | "short_answer" | "essay";
  score: string;
  optionA?: string;
  optionB?: string;
  optionC?: string;
  optionD?: string;
  correctAnswer?: string;
  hasImage: boolean;
  requiresDrawing: boolean;
  validationStatus: "valid" | "incomplete" | "needs_review";
  validationIssues: string[];
  validationWarnings: string[];
  isValid: boolean;
  pdfId: number;
  category: string;
}

interface ValidationSummary {
  total: number;
  valid: number;
  incomplete: number;
  needsReview: number;
  validPercentage: number;
}

interface QuestionPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  previewQuestions: PreviewQuestion[];
  validationSummary: ValidationSummary;
  pdfId: number;
  pdfTitle: string;
  onSaveSuccess?: () => void;
}

export function QuestionPreviewDialog({
  open,
  onOpenChange,
  previewQuestions,
  validationSummary,
  pdfId,
  pdfTitle,
  onSaveSuccess,
}: QuestionPreviewDialogProps) {
  const [selectedQuestions, setSelectedQuestions] = useState<Set<number>>(
    new Set(previewQuestions.map((_, index) => index))
  );

  const saveQuestionsMutation = trpc.knowledgeBase.saveExtractedQuestions.useMutation({
    onSuccess: (data) => {
      toast.success(data.message);
      onOpenChange(false);
      onSaveSuccess?.();
    },
    onError: (error) => {
      toast.error(`儲存失敗：${error.message}`);
    },
  });

  const handleToggleQuestion = (index: number) => {
    const newSelected = new Set(selectedQuestions);
    if (newSelected.has(index)) {
      newSelected.delete(index);
    } else {
      newSelected.add(index);
    }
    setSelectedQuestions(newSelected);
  };

  const handleSelectAll = () => {
    setSelectedQuestions(new Set(previewQuestions.map((_, index) => index)));
  };

  const handleSelectNone = () => {
    setSelectedQuestions(new Set());
  };

  const handleSelectValidOnly = () => {
    const validIndices = previewQuestions
      .map((q, index) => (q.validationStatus === "valid" ? index : -1))
      .filter(i => i !== -1);
    setSelectedQuestions(new Set(validIndices));
  };

  const handleSave = () => {
    const questionsToSave = Array.from(selectedQuestions).map(index => previewQuestions[index]);
    
    if (questionsToSave.length === 0) {
      toast.error("請至少選擇一道題目");
      return;
    }

    saveQuestionsMutation.mutate({
      pdfId,
      questions: questionsToSave,
    });
  };

  const getValidationIcon = (status: string) => {
    switch (status) {
      case "valid":
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case "incomplete":
        return <AlertCircle className="w-4 h-4 text-red-500" />;
      case "needs_review":
        return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getValidationBadge = (status: string) => {
    switch (status) {
      case "valid":
        return <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">完整</Badge>;
      case "incomplete":
        return <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">不完整</Badge>;
      case "needs_review":
        return <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200">需審核</Badge>;
      default:
        return null;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>題目預覽 - {pdfTitle}</DialogTitle>
          <div className="flex items-center gap-4 text-sm text-muted-foreground mt-2">
            <span>共 {validationSummary.total} 題</span>
            <span className="text-green-600">完整：{validationSummary.valid} 題</span>
            <span className="text-yellow-600">需審核：{validationSummary.needsReview} 題</span>
            <span className="text-red-600">不完整：{validationSummary.incomplete} 題</span>
          </div>
        </DialogHeader>

        <div className="flex items-center gap-2 py-2 border-b">
          <Button variant="outline" size="sm" onClick={handleSelectAll}>
            全選
          </Button>
          <Button variant="outline" size="sm" onClick={handleSelectNone}>
            取消全選
          </Button>
          <Button variant="outline" size="sm" onClick={handleSelectValidOnly}>
            只選完整題目
          </Button>
          <span className="text-sm text-muted-foreground ml-auto">
            已選擇 {selectedQuestions.size} 題
          </span>
        </div>

        <ScrollArea className="flex-1 pr-4">
          <div className="space-y-4">
            {previewQuestions.map((q, index) => (
              <div
                key={index}
                className={`border rounded-lg p-4 ${
                  selectedQuestions.has(index) ? "border-primary bg-primary/5" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  <Checkbox
                    checked={selectedQuestions.has(index)}
                    onCheckedChange={() => handleToggleQuestion(index)}
                    className="mt-1"
                  />
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">題號 {q.number}</span>
                      {getValidationBadge(q.validationStatus)}
                      {getValidationIcon(q.validationStatus)}
                      <Badge variant="secondary">{q.type === "multiple_choice" ? "選擇題" : q.type === "short_answer" ? "簡答題" : "申論題"}</Badge>
                      {q.score && <Badge variant="outline">{q.score}</Badge>}
                    </div>

                    <div className="text-sm">
                      <strong>題目：</strong>
                      {q.question || <span className="text-red-500">（題目內容為空）</span>}
                    </div>

                    {q.type === "multiple_choice" && (
                      <div className="text-sm space-y-1">
                        {q.optionA && <div><strong>A.</strong> {q.optionA}</div>}
                        {q.optionB && <div><strong>B.</strong> {q.optionB}</div>}
                        {q.optionC && <div><strong>C.</strong> {q.optionC}</div>}
                        {q.optionD && <div><strong>D.</strong> {q.optionD}</div>}
                        {q.correctAnswer && (
                          <div className="text-green-600">
                            <strong>答案：</strong>{q.correctAnswer}
                          </div>
                        )}
                      </div>
                    )}

                    {q.validationIssues.length > 0 && (
                      <div className="text-sm text-red-600 space-y-1">
                        <strong>問題：</strong>
                        <ul className="list-disc list-inside">
                          {q.validationIssues.map((issue, i) => (
                            <li key={i}>{issue}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {q.validationWarnings.length > 0 && (
                      <div className="text-sm text-yellow-600 space-y-1">
                        <strong>警告：</strong>
                        <ul className="list-disc list-inside">
                          {q.validationWarnings.map((warning, i) => (
                            <li key={i}>{warning}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            onClick={handleSave}
            disabled={selectedQuestions.size === 0 || saveQuestionsMutation.isPending}
          >
            {saveQuestionsMutation.isPending ? "儲存中..." : `儲存選中的 ${selectedQuestions.size} 題`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
