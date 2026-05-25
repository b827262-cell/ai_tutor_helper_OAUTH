/**
 * TrialUpgradeModal
 * 試玩訪客點數剩餘 2 點時，自動彈出提示引導選擇正式身分
 * 觸發條件：identityType === 'trial' && balance <= 2
 */
import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  BookOpen,
  GraduationCap,
  ShoppingCart,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Zap,
  Gift,
  Star,
} from "lucide-react";

type Step = "select" | "ibrain" | "gaodian" | "book_buyer";

interface TrialUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  currentBalance: number;
}

export function TrialUpgradeModal({
  open,
  onClose,
  currentBalance,
}: TrialUpgradeModalProps) {
  const [step, setStep] = useState<Step>("select");
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [voucherCode, setVoucherCode] = useState("");

  const utils = trpc.useUtils();

  const setIdentityMutation = trpc.auth.setIdentity.useMutation({
    onSuccess: (data) => {
      utils.auth.me.invalidate();
      utils.credits.getBalance.invalidate();
      const labels: Record<string, string> = {
        ibrain: "知識達學員",
        gaodian: "高點學員",
        book_buyer: "購書者",
      };
      toast.success(`🎉 升級成功！身分設定完成`, {
        description: `您已成功升級為「${labels[data.identityType] ?? data.identityType}」，大量點數已自動發放！`,
        duration: 6000,
      });
      onClose();
    },
    onError: (error) => {
      toast.error(`設定失敗：${error.message}`);
    },
  });

  const handleSubmitIbrain = () => {
    if (!account.trim()) {
      toast.error("請輸入帳號（身分證號）");
      return;
    }
    if (!password.trim()) {
      toast.error("請輸入密碼");
      return;
    }
    setIdentityMutation.mutate({
      identityType: "ibrain",
      memberAccount: account.trim(),
      memberPassword: password,
    });
  };

  const handleSubmitGaodian = () => {
    if (!account.trim()) {
      toast.error("請輸入會員帳號（E-mail）");
      return;
    }
    if (!password.trim()) {
      toast.error("請輸入會員密碼");
      return;
    }
    setIdentityMutation.mutate({
      identityType: "gaodian",
      memberAccount: account.trim(),
      memberPassword: password,
    });
  };

  const handleSubmitBookBuyer = () => {
    if (!voucherCode.trim()) {
      toast.error("請輸入購書憑證編號");
      return;
    }
    setIdentityMutation.mutate({
      identityType: "book_buyer",
      voucherCode: voucherCode.trim(),
    });
  };

  const resetForm = () => {
    setAccount("");
    setPassword("");
    setVoucherCode("");
  };

  const goBack = () => {
    resetForm();
    setStep("select");
  };

  // 每次開啟時重置到選擇畫面
  useEffect(() => {
    if (open) {
      setStep("select");
      resetForm();
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent
        className="max-w-md w-full rounded-2xl p-0 overflow-hidden"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {/* 頂部警示標題區 */}
        <div className="bg-gradient-to-br from-orange-500 via-red-500 to-pink-600 px-6 pt-6 pb-5 text-white">
          <div className="flex items-center gap-3 mb-2">
            <div className="bg-white/20 rounded-full p-2 animate-pulse">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <DialogTitle className="text-lg font-bold text-white m-0">
              {step === "select"
                ? "試玩點數即將用完！"
                : step === "ibrain"
                ? "知識達學員登入"
                : step === "gaodian"
                ? "高點學員登入"
                : "輸入購書憑證"}
            </DialogTitle>
          </div>
          <DialogDescription className="text-orange-100 text-xs m-0 leading-relaxed">
            {step === "select" ? (
              <>
                您目前剩餘{" "}
                <span className="font-bold text-white text-sm">
                  {currentBalance} 點
                </span>
                ，升級正式身分即可獲得大量點數，繼續暢享 AI 學習！
              </>
            ) : (
              "請填寫以下資訊完成驗證，升級後立即獲得點數"
            )}
          </DialogDescription>
        </div>

        <div className="px-6 py-5">
          {/* 身分選擇畫面 */}
          {step === "select" && (
            <div className="space-y-3">
              {/* 升級優惠說明 */}
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 mb-1">
                <Gift className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                <p className="text-xs text-amber-700 leading-relaxed">
                  <strong>升級即送大量點數！</strong>
                  選擇正式身分後，系統將自動發放對應點數，讓您繼續無限學習。
                </p>
              </div>

              {/* 知識達學員 */}
              <button
                onClick={() => {
                  resetForm();
                  setStep("ibrain");
                }}
                className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-blue-200 bg-blue-50 hover:bg-blue-100 hover:border-blue-400 transition-all text-left group"
              >
                <div className="bg-blue-100 group-hover:bg-blue-200 rounded-full p-2.5 transition-colors">
                  <BookOpen className="w-5 h-5 text-blue-600" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-gray-800">知識達學員</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    使用知識達帳號登入，獲得大量永久點數
                  </p>
                </div>
                <Star className="w-4 h-4 text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>

              {/* 高點學員 */}
              <button
                onClick={() => {
                  resetForm();
                  setStep("gaodian");
                }}
                className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-amber-200 bg-amber-50 hover:bg-amber-100 hover:border-amber-400 transition-all text-left group"
              >
                <div className="bg-amber-100 group-hover:bg-amber-200 rounded-full p-2.5 transition-colors">
                  <GraduationCap className="w-5 h-5 text-amber-600" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-gray-800">高點學員</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    使用高點會員帳號登入，獲得大量永久點數
                  </p>
                </div>
                <Star className="w-4 h-4 text-amber-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>

              {/* 購書者 */}
              <button
                onClick={() => {
                  resetForm();
                  setStep("book_buyer");
                }}
                className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-green-200 bg-green-50 hover:bg-green-100 hover:border-green-400 transition-all text-left group"
              >
                <div className="bg-green-100 group-hover:bg-green-200 rounded-full p-2.5 transition-colors">
                  <ShoppingCart className="w-5 h-5 text-green-600" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-gray-800">購書者</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    輸入購書憑證，獲得對應點數
                  </p>
                </div>
                <Star className="w-4 h-4 text-green-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>

              {/* 稍後再說（關閉按鈕） */}
              <button
                onClick={onClose}
                className="w-full text-center text-xs text-gray-400 hover:text-gray-600 py-2 transition-colors"
              >
                稍後再說（繼續使用剩餘點數）
              </button>
            </div>
          )}

          {/* 知識達學員登入 */}
          {step === "ibrain" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-sm font-medium">帳號</Label>
                <Input
                  placeholder="身分證號（公司會員請輸入統一編號）"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  autoComplete="username"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">密碼</Label>
                <Input
                  type="password"
                  placeholder="注意字母大小寫有別"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSubmitIbrain();
                  }}
                />
              </div>
              <div className="flex gap-3 pt-1">
                <Button
                  variant="outline"
                  onClick={goBack}
                  className="flex-1"
                >
                  <ArrowLeft className="w-4 h-4 mr-1" />
                  返回
                </Button>
                <Button
                  onClick={handleSubmitIbrain}
                  disabled={setIdentityMutation.isPending}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {setIdentityMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-1" />
                      確定送出
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* 高點學員登入 */}
          {step === "gaodian" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-sm font-medium">會員帳號</Label>
                <Input
                  type="email"
                  placeholder="請輸入 E-mail"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  autoComplete="email"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium">會員密碼</Label>
                <Input
                  type="password"
                  placeholder="英文字母區分大小寫"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSubmitGaodian();
                  }}
                />
              </div>
              <div className="flex gap-3 pt-1">
                <Button
                  variant="outline"
                  onClick={goBack}
                  className="flex-1"
                >
                  <ArrowLeft className="w-4 h-4 mr-1" />
                  返回
                </Button>
                <Button
                  onClick={handleSubmitGaodian}
                  disabled={setIdentityMutation.isPending}
                  className="flex-1 bg-amber-600 hover:bg-amber-700 text-white"
                >
                  {setIdentityMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-1" />
                      確定送出
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* 購書者憑證 */}
          {step === "book_buyer" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-sm font-medium">購書憑證編號</Label>
                <Input
                  placeholder="請輸入購書憑證（發票統一編號）"
                  value={voucherCode}
                  onChange={(e) => setVoucherCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSubmitBookBuyer();
                  }}
                />
              </div>
              <div className="flex gap-3 pt-1">
                <Button
                  variant="outline"
                  onClick={goBack}
                  className="flex-1"
                >
                  <ArrowLeft className="w-4 h-4 mr-1" />
                  返回
                </Button>
                <Button
                  onClick={handleSubmitBookBuyer}
                  disabled={setIdentityMutation.isPending}
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                >
                  {setIdentityMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-1" />
                      確定送出
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
