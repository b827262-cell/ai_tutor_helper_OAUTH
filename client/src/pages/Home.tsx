import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Brain, MessageSquare } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

export default function Home() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();
  const createConversationMutation = trpc.conversation.create.useMutation();

  const handleStartChat = async () => {
    try {
      const result = await createConversationMutation.mutateAsync({});
      setLocation(`/chat/${result.conversationId}`);
    } catch (error) {
      toast.error("創建對話失敗，請稍後再試");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted overflow-x-hidden">

      {/* 主要內容 */}
      <main className="container mx-auto px-4 py-16">
        {/* Hero區域 */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-primary/10 mb-6">
            <Brain className="w-10 h-10 text-primary" />
          </div>
          <h2 className="text-4xl md:text-5xl font-bold mb-6">
            iBrain 智匯
          </h2>
          <p className="text-lg text-muted-foreground max-w-3xl mx-auto mb-4">
            整合智能、知識、學習與備考的全方位平台
          </p>
          <p className="text-base text-muted-foreground max-w-3xl mx-auto mb-8">
            匯聚豐沛知識庫與專業師資，整合智能科技、多元知識、高效學習與精準備考，打造您的全方位學習中心。
          </p>
          <Button size="lg" onClick={handleStartChat} disabled={createConversationMutation.isPending}>
            <MessageSquare className="w-5 h-5 mr-2" />
            立即開始
          </Button>
        </div>



        {/* 使用流程 */}
        <div className="max-w-4xl mx-auto">
          <h3 className="text-2xl font-bold text-center mb-8">簡單三步驟</h3>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                1
              </div>
              <h4 className="font-semibold mb-2">建立對話</h4>
              <p className="text-sm text-muted-foreground">
                點擊「新對話」開始，選擇AI模式
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                2
              </div>
              <h4 className="font-semibold mb-2">上傳題目</h4>
              <p className="text-sm text-muted-foreground">
                上傳圖片或文件，或直接輸入問題
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                3
              </div>
              <h4 className="font-semibold mb-2">獲得解答</h4>
              <p className="text-sm text-muted-foreground">
                AI提供詳細解題步驟和說明
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* 頁尾 */}
      <footer className="border-t border-border mt-16">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
          <p>AI課輔助教系統 - 讓學習更輕鬆</p>
        </div>
      </footer>
    </div>
  );
}
