/**
 * useTrialUpgradePrompt
 * 偵測試玩訪客點數是否剩餘 2 點（含）以下，
 * 並控制「試玩轉正提示」彈窗的顯示邏輯。
 *
 * 規則：
 * 1. 只對 identityType === 'trial' 的用戶生效
 * 2. 點數餘額 <= 2 時觸發
 * 3. 同一個 session 內只彈出一次（避免重複打擾）
 * 4. 用戶關閉後記錄在 sessionStorage，不再重複顯示
 */
import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";

const SESSION_KEY = "trialUpgradePromptShown";
const TRIGGER_THRESHOLD = 2; // 剩餘點數 <= 此值時觸發

export function useTrialUpgradePrompt() {
  const [showModal, setShowModal] = useState(false);

  // 取得當前用戶資料
  const { data: meData } = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  // 取得點數餘額（每 30 秒重新查詢一次）
  const { data: balanceData } = trpc.credits.getBalance.useQuery(undefined, {
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    // 只對試玩訪客生效
    const isTrial = (meData as any)?.identityType === "trial";
    if (!isTrial) return;

    // 尚未取得點數資料
    if (!balanceData) return;

    const balance = balanceData.balance ?? 0;

    // 點數超過門檻，不觸發
    if (balance > TRIGGER_THRESHOLD) return;

    // 本 session 已顯示過，不重複彈出
    const alreadyShown = sessionStorage.getItem(SESSION_KEY) === "true";
    if (alreadyShown) return;

    // 觸發彈窗
    setShowModal(true);
    sessionStorage.setItem(SESSION_KEY, "true");
  }, [meData, balanceData]);

  const handleClose = () => {
    setShowModal(false);
  };

  return {
    showModal,
    handleClose,
    currentBalance: balanceData?.balance ?? 0,
  };
}
