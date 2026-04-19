import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { useLocation } from "wouter";
import { ArrowLeft, Volume2, VolumeX, Play, Square, Loader2 } from "lucide-react";
import { toast } from "sonner";

const VOICES = [
  { id: "alloy", label: "Alloy", desc: "中性、平衡", emoji: "🎙️" },
  { id: "echo", label: "Echo", desc: "男性、沉穩", emoji: "🔊" },
  { id: "fable", label: "Fable", desc: "英式、溫和", emoji: "📖" },
  { id: "onyx", label: "Onyx", desc: "男性、低沉", emoji: "🎵" },
  { id: "nova", label: "Nova", desc: "女性、活潑", emoji: "✨" },
  { id: "shimmer", label: "Shimmer", desc: "女性、溫柔", emoji: "🌟" },
] as const;

const SAMPLE_TEXTS = [
  "同學你好！今天我們來學習這個章節的重點內容，請跟著我一起思考。",
  "這道題目的關鍵在於理解基本概念，讓我們一步一步來分析。",
  "非常好！你的回答方向是正確的，讓我們繼續深入探討。",
  "別擔心，這個概念一開始確實不容易理解，我們再從頭說明一次。",
];

export default function TTSDemo() {
  const [, setLocation] = useLocation();
  const [text, setText] = useState(SAMPLE_TEXTS[0]);
  const [selectedVoice, setSelectedVoice] = useState<"alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer">("nova");
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const synthesizeMutation = trpc.voice.synthesize.useMutation({
    onSuccess: (data) => {
      // 將 base64 轉為 Blob URL 並播放
      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType });
      const url = URL.createObjectURL(blob);

      // 釋放舊的 URL
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(url);

      // 播放
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.play();
        setIsPlaying(true);
      }
    },
    onError: (err) => {
      toast.error(`語音合成失敗：${err.message}`);
    },
  });

  const handlePlay = () => {
    if (!text.trim()) {
      toast.error("請輸入要朗讀的文字");
      return;
    }
    synthesizeMutation.mutate({ text, voice: selectedVoice });
  };

  const handleStop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white">
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        {/* 頁首 */}
        <div className="flex items-center gap-3 mb-8">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Volume2 className="h-6 w-6 text-blue-600" />
              AI 助教語音測試
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">試聽不同音色的 AI 助教聲音效果</p>
          </div>
        </div>

        {/* 音色選擇 */}
        <Card className="p-5 mb-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">選擇音色</h2>
          <div className="grid grid-cols-3 gap-2">
            {VOICES.map((v) => (
              <button
                key={v.id}
                onClick={() => setSelectedVoice(v.id)}
                className={`rounded-xl p-3 text-left border-2 transition-all ${
                  selectedVoice === v.id
                    ? "border-blue-500 bg-blue-50"
                    : "border-gray-200 bg-white hover:border-blue-200"
                }`}
              >
                <div className="text-xl mb-1">{v.emoji}</div>
                <div className="text-sm font-semibold text-gray-800">{v.label}</div>
                <div className="text-xs text-gray-500">{v.desc}</div>
              </button>
            ))}
          </div>
        </Card>

        {/* 範例文字快選 */}
        <Card className="p-5 mb-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">範例文字（點擊套用）</h2>
          <div className="space-y-2">
            {SAMPLE_TEXTS.map((t, i) => (
              <button
                key={i}
                onClick={() => setText(t)}
                className={`w-full text-left text-sm px-3 py-2 rounded-lg border transition-all ${
                  text === t
                    ? "border-blue-400 bg-blue-50 text-blue-800"
                    : "border-gray-200 bg-gray-50 text-gray-700 hover:border-blue-200"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </Card>

        {/* 文字輸入 */}
        <Card className="p-5 mb-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">自訂文字</h2>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 500))}
            placeholder="輸入要讓 AI 助教朗讀的文字..."
            className="min-h-[100px] resize-none"
          />
          <div className="text-xs text-gray-400 text-right mt-1">{text.length} / 500 字</div>
        </Card>

        {/* 播放控制 */}
        <div className="flex gap-3">
          <Button
            className="flex-1 h-12 text-base gap-2"
            onClick={handlePlay}
            disabled={synthesizeMutation.isPending || !text.trim()}
          >
            {synthesizeMutation.isPending ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                合成中...
              </>
            ) : (
              <>
                <Play className="h-5 w-5" />
                播放語音（{VOICES.find(v => v.id === selectedVoice)?.label}）
              </>
            )}
          </Button>
          {isPlaying && (
            <Button variant="outline" className="h-12 px-4" onClick={handleStop}>
              <Square className="h-5 w-5 text-red-500" />
            </Button>
          )}
        </div>

        {/* 說明 */}
        <div className="mt-6 p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
          <p className="font-semibold mb-1">💡 使用說明</p>
          <ul className="space-y-1 text-xs">
            <li>• 選擇音色後輸入文字，點「播放語音」即可試聽</li>
            <li>• <strong>Nova</strong>（女性活潑）和 <strong>Shimmer</strong>（女性溫柔）適合親切學姐風格</li>
            <li>• <strong>Onyx</strong>（男性低沉）和 <strong>Echo</strong>（男性沉穩）適合嚴格學長風格</li>
            <li>• 每次合成約需 2-5 秒，文字越長越慢</li>
            <li>• 確認喜歡的音色後，可整合到 AI 引導學習頁面</li>
          </ul>
        </div>

        {/* 隱藏的 audio 元素 */}
        <audio
          ref={audioRef}
          onEnded={() => setIsPlaying(false)}
          onError={() => {
            setIsPlaying(false);
            toast.error("播放失敗，請重試");
          }}
        />
      </div>
    </div>
  );
}
