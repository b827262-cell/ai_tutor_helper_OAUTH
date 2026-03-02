import { useState } from "react";
import { AdminNavbar } from "@/components/AdminNavbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";

// ===== 圖片資料定義 =====

type EmotionKey = "happy" | "excited" | "serious" | "thinking" | "confused";

interface StyleInfo {
  key: string;
  label: string;
  gender: "sister" | "brother";
  personality: "kind" | "strict" | "funny";
  personalityLabel: string;
  fullBodyUrl: string;
  emotions: Record<EmotionKey, string>;
}

const EMOTION_LABELS: Record<EmotionKey, string> = {
  happy: "開心 / 預設",
  excited: "興奮 / 答對",
  serious: "嚴肅 / 注意",
  thinking: "思考 / 解釋",
  confused: "困惑 / 疑問",
};

const STYLES: StyleInfo[] = [
  {
    key: "sister_kind",
    label: "親切學姊",
    gender: "sister",
    personality: "kind",
    personalityLabel: "親切",
    fullBodyUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/sister_kind_nobg_dc89bc41.png",
    emotions: {
      happy:    "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_kind_happy-VdmDbUKzeb9y5W7BYTajKs.png",
      excited:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_kind_excited-AD3qZBC6ti7tUmJ4AqsfsX.png",
      serious:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_kind_serious-7hXA2n6Bm52iQZV8YHaMX6.png",
      thinking: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_kind_thinking-WiwTyBV3QuFq2gfTVYnE3m.png",
      confused: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_kind_confused-7oxVW65pmCtKMaMPeAxBzu.png",
    },
  },
  {
    key: "sister_strict",
    label: "嚴格學姊",
    gender: "sister",
    personality: "strict",
    personalityLabel: "嚴格",
    fullBodyUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/new_sister_strict_8db6e4b1.png",
    emotions: {
      happy:    "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_strict_happy-abomwVKzKU6rXE67kXPNeh.png",
      excited:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_strict_excited-k5KKVQFK9dceDET5FMQAdy.png",
      serious:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_strict_serious-bv2FEx5fokRQ2ydjSQWkb5.png",
      thinking: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/sister_strict_thinking_new_84c07dd4.png",
      confused: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/sister_strict_confused_new_a17b7432.png",
    },
  },
  {
    key: "sister_funny",
    label: "幽默學姊",
    gender: "sister",
    personality: "funny",
    personalityLabel: "幽默",
    fullBodyUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/new_sister_funny_200f415a.png",
    emotions: {
      happy:    "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_funny_happy-4xV9CqeMESnuTPVEuQCuqc.png",
      excited:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_funny_excited-gnCetDjhyU2tTyfXkqDfWX.png",
      serious:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_funny_serious-DUqLexWDBwaBC2uZv2aoDQ.png",
      thinking: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_funny_thinking-Lo96nyVKgdwHPtDp6N2SPj.png",
      confused: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_sister_funny_confused-U3JPwX2eZHjBnTBxS7sUqr.png",
    },
  },
  {
    key: "brother_kind",
    label: "親切學長",
    gender: "brother",
    personality: "kind",
    personalityLabel: "親切",
    fullBodyUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/new_brother_kind_ce1ec807.png",
    emotions: {
      happy:    "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_kind_happy-EVGs5NoFBNfC33rFefeC9S.png",
      excited:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_kind_excited-FT5WX4R9kzE6wc3TzNBQSX.png",
      serious:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_kind_serious-Yg8cUC8vUsACTBbA57Bdui.png",
      thinking: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_kind_thinking-cqQRCfZeSviUqFZVzpa8BK.png",
      confused: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_kind_confused-jf2DgqHjyYfbVjKWobXoqD.png",
    },
  },
  {
    key: "brother_strict",
    label: "嚴格學長",
    gender: "brother",
    personality: "strict",
    personalityLabel: "嚴格",
    fullBodyUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/new_brother_strict_635ef3e4.png",
    emotions: {
      happy:    "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_strict_happy-bdnTUKRaHzgh6Zzw4euv38.png",
      excited:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_strict_excited-n72cuTeNbvQ8r2sDkN4mHn.png",
      serious:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_strict_serious-aWWTw7mFgS7b4XLQEkaJH8.png",
      thinking: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_strict_thinking-W2We39upTEwu4Rr3eqsz7C.png",
      confused: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_strict_confused-5uzooJoq9QrYmTcit5K5Pp.png",
    },
  },
  {
    key: "brother_funny",
    label: "幽默學長",
    gender: "brother",
    personality: "funny",
    personalityLabel: "幽默",
    fullBodyUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/new_brother_funny_f92b620d.png",
    emotions: {
      happy:    "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_funny_happy-NEChacVXwh2FnHVV6RRkab.png",
      excited:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_funny_excited-LfM9Nik4faofxHYLG6qerf.png",
      serious:  "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_funny_serious-NsCqxZKKX6FHgpfTKWk5VV.png",
      thinking: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_funny_thinking-jyQPwagm5dnZVkJP53A4YM.png",
      confused: "https://d2xsxph8kpxj0f.cloudfront.net/310519663151580849/hA3j4EwQxarQLg5a4HQRR2/emotion_brother_funny_confused-hDzt6Tnauqk3TQjdR52mjw.png",
    },
  },
];

const PERSONALITY_COLORS: Record<string, string> = {
  kind:   "bg-green-100 text-green-700 border-green-200",
  strict: "bg-red-100 text-red-700 border-red-200",
  funny:  "bg-yellow-100 text-yellow-700 border-yellow-200",
};

const GENDER_COLORS: Record<string, string> = {
  sister:  "bg-pink-100 text-pink-700 border-pink-200",
  brother: "bg-blue-100 text-blue-700 border-blue-200",
};

// ===== 主元件 =====

export default function AdminAvatarPreview() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [selectedStyle, setSelectedStyle] = useState<StyleInfo | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [filterGender, setFilterGender] = useState<"all" | "sister" | "brother">("all");

  // 權限檢查
  if (user && user.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">僅限管理員存取</p>
      </div>
    );
  }

  const filteredStyles = STYLES.filter(
    (s) => filterGender === "all" || s.gender === filterGender
  );

  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />

      <div className="container mx-auto px-4 py-8 max-w-7xl">
        {/* 頁面標題 */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold mb-1">AI 助教圖片預覽</h1>
          <p className="text-muted-foreground text-sm">
            共 6 種風格 × 1 張人物圖 + 5 種情緒表情 = 36 張圖片
          </p>
        </div>

        {/* 篩選列 */}
        <div className="flex items-center gap-2 mb-6">
          <span className="text-sm text-muted-foreground">篩選：</span>
          {(["all", "sister", "brother"] as const).map((g) => (
            <Button
              key={g}
              size="sm"
              variant={filterGender === g ? "default" : "outline"}
              onClick={() => setFilterGender(g)}
            >
              {g === "all" ? "全部" : g === "sister" ? "學姊" : "學長"}
            </Button>
          ))}
        </div>

        {/* 風格卡片列表 */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredStyles.map((style) => (
            <div
              key={style.key}
              className="border rounded-xl overflow-hidden bg-card shadow-sm hover:shadow-md transition-shadow"
            >
              {/* 卡片標題列 */}
              <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/30">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-base">{style.label}</span>
                  <Badge variant="outline" className={GENDER_COLORS[style.gender]}>
                    {style.gender === "sister" ? "學姊" : "學長"}
                  </Badge>
                  <Badge variant="outline" className={PERSONALITY_COLORS[style.personality]}>
                    {style.personalityLabel}
                  </Badge>
                </div>
                <span className="text-xs text-muted-foreground font-mono">{style.key}</span>
              </div>

              {/* 人物全身圖 + 情緒表情 */}
              <div className="p-4">
                {/* 全身圖 */}
                <div className="mb-4">
                  <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">
                    人物半身圖（空白頁顯示）
                  </p>
                  <div
                    className="flex justify-center items-end bg-gradient-to-b from-slate-50 to-slate-100 rounded-lg overflow-hidden cursor-zoom-in"
                    style={{ height: 200 }}
                    onClick={() => setLightboxUrl(style.fullBodyUrl)}
                  >
                    <img
                      src={style.fullBodyUrl}
                      alt={`${style.label} 人物圖`}
                      className="h-full object-contain object-bottom"
                      loading="lazy"
                    />
                  </div>
                </div>

                {/* 情緒表情 */}
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">
                    情緒表情頭像（對話頁顯示）
                  </p>
                  <div className="grid grid-cols-5 gap-2">
                    {(Object.keys(EMOTION_LABELS) as EmotionKey[]).map((emo) => (
                      <div
                        key={emo}
                        className="flex flex-col items-center gap-1 cursor-zoom-in"
                        onClick={() => setLightboxUrl(style.emotions[emo])}
                      >
                        <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-border bg-slate-50 hover:border-primary transition-colors">
                          <img
                            src={style.emotions[emo]}
                            alt={`${style.label} ${EMOTION_LABELS[emo]}`}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </div>
                        <span className="text-[10px] text-muted-foreground text-center leading-tight">
                          {EMOTION_LABELS[emo].split(" / ")[0]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 展開詳細按鈕 */}
              <div className="px-4 pb-4">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => setSelectedStyle(style)}
                >
                  查看大圖 / 圖片網址
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 大圖燈箱 */}
      <Dialog open={!!lightboxUrl} onOpenChange={() => setLightboxUrl(null)}>
        <DialogContent className="max-w-2xl p-2 bg-black/90 border-0">
          <DialogTitle className="sr-only">圖片預覽</DialogTitle>
          <DialogDescription className="sr-only">大圖預覽</DialogDescription>
          {lightboxUrl && (
            <img
              src={lightboxUrl}
              alt="大圖預覽"
              className="w-full h-auto max-h-[80vh] object-contain rounded"
            />
          )}
        </DialogContent>
      </Dialog>

      {/* 詳細資訊 Dialog */}
      <Dialog open={!!selectedStyle} onOpenChange={() => setSelectedStyle(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {selectedStyle && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <DialogTitle className="text-xl font-bold">{selectedStyle.label}</DialogTitle>
                <Badge variant="outline" className={GENDER_COLORS[selectedStyle.gender]}>
                  {selectedStyle.gender === "sister" ? "學姊" : "學長"}
                </Badge>
                <Badge variant="outline" className={PERSONALITY_COLORS[selectedStyle.personality]}>
                  {selectedStyle.personalityLabel}
                </Badge>
              </div>

              {/* 人物圖 */}
              <div className="mb-6">
                <h3 className="text-sm font-semibold text-muted-foreground mb-2">人物半身圖</h3>
                <div className="flex gap-4 items-start">
                  <div
                    className="flex-shrink-0 w-32 h-40 bg-slate-100 rounded-lg overflow-hidden cursor-zoom-in"
                    onClick={() => setLightboxUrl(selectedStyle.fullBodyUrl)}
                  >
                    <img
                      src={selectedStyle.fullBodyUrl}
                      alt={selectedStyle.label}
                      className="w-full h-full object-contain object-bottom"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground mb-1">圖片網址：</p>
                    <code className="text-xs bg-muted px-2 py-1 rounded block break-all">
                      {selectedStyle.fullBodyUrl}
                    </code>
                  </div>
                </div>
              </div>

              {/* 情緒表情 */}
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground mb-3">情緒表情頭像（5 種）</h3>
                <div className="space-y-3">
                  {(Object.keys(EMOTION_LABELS) as EmotionKey[]).map((emo) => (
                    <div key={emo} className="flex gap-3 items-center">
                      <div
                        className="flex-shrink-0 w-14 h-14 rounded-full overflow-hidden border-2 border-border bg-slate-50 cursor-zoom-in"
                        onClick={() => setLightboxUrl(selectedStyle.emotions[emo])}
                      >
                        <img
                          src={selectedStyle.emotions[emo]}
                          alt={EMOTION_LABELS[emo]}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium mb-0.5">{EMOTION_LABELS[emo]}</p>
                        <code className="text-xs bg-muted px-2 py-0.5 rounded block break-all">
                          {selectedStyle.emotions[emo]}
                        </code>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
