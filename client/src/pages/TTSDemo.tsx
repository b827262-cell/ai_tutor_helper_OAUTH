import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { useLocation } from "wouter";
import { ArrowLeft, Volume2, Square, Play, RefreshCw } from "lucide-react";
import { toast } from "sonner";

const SAMPLE_TEXTS = [
  "同學你好！今天我們來學習這個章節的重點內容，請跟著我一起思考。",
  "這道題目的關鍵在於理解基本概念，讓我們一步一步來分析。",
  "非常好！你的回答方向是正確的，讓我們繼續深入探討。",
  "別擔心，這個概念一開始確實不容易理解，我們再從頭說明一次。",
  "Great job! Let's continue to the next topic.",
];

export default function TTSDemo() {
  const [, setLocation] = useLocation();
  const [text, setText] = useState(SAMPLE_TEXTS[0]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>("");
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  // 載入可用語音列表
  useEffect(() => {
    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      if (available.length > 0) {
        setVoices(available);
        // 優先選擇中文語音
        const zhVoice = available.find(v =>
          v.lang.startsWith("zh") || v.name.includes("Chinese") || v.name.includes("中文")
        );
        if (zhVoice) setSelectedVoice(zhVoice.name);
        else setSelectedVoice(available[0].name);
      }
    };

    loadVoices();
    // Chrome 需要等 voiceschanged 事件
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.cancel();
    };
  }, []);

  const handlePlay = () => {
    if (!text.trim()) {
      toast.error("請輸入要朗讀的文字");
      return;
    }
    if (!("speechSynthesis" in window)) {
      toast.error("您的瀏覽器不支援語音合成功能");
      return;
    }

    // 停止目前播放
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    utterance.pitch = pitch;

    // 設定選擇的語音
    const voice = voices.find(v => v.name === selectedVoice);
    if (voice) utterance.voice = voice;

    utterance.onstart = () => setIsPlaying(true);
    utterance.onend = () => setIsPlaying(false);
    utterance.onerror = () => {
      setIsPlaying(false);
      toast.error("播放失敗，請重試");
    };

    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  const handleStop = () => {
    window.speechSynthesis.cancel();
    setIsPlaying(false);
  };

  // 依語言分組語音
  const zhVoices = voices.filter(v => v.lang.startsWith("zh"));
  const enVoices = voices.filter(v => v.lang.startsWith("en"));
  const otherVoices = voices.filter(v => !v.lang.startsWith("zh") && !v.lang.startsWith("en"));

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
              <span className="text-xs font-normal bg-green-100 text-green-700 px-2 py-0.5 rounded-full">免費</span>
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">使用瀏覽器內建語音，完全免費</p>
          </div>
        </div>

        {/* 語音選擇 */}
        <Card className="p-5 mb-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-700">選擇語音</h2>
            <span className="text-xs text-gray-400">共 {voices.length} 種可用語音</span>
          </div>

          {voices.length === 0 ? (
            <div className="text-center py-4 text-gray-400 text-sm">
              <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" />
              載入語音列表中...
            </div>
          ) : (
            <select
              value={selectedVoice}
              onChange={e => setSelectedVoice(e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-300"
            >
              {zhVoices.length > 0 && (
                <optgroup label="🇹🇼 中文語音（推薦）">
                  {zhVoices.map(v => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
              {enVoices.length > 0 && (
                <optgroup label="🇺🇸 英文語音">
                  {enVoices.map(v => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
              {otherVoices.length > 0 && (
                <optgroup label="其他語音">
                  {otherVoices.map(v => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
        </Card>

        {/* 語速和音調 */}
        <Card className="p-5 mb-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">語速與音調</h2>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>語速</span>
                <span className="font-medium text-blue-600">{rate.toFixed(1)}x</span>
              </div>
              <input
                type="range" min="0.5" max="2" step="0.1"
                value={rate}
                onChange={e => setRate(parseFloat(e.target.value))}
                className="w-full accent-blue-500"
              />
              <div className="flex justify-between text-xs text-gray-400 mt-0.5">
                <span>慢 0.5x</span><span>正常 1.0x</span><span>快 2.0x</span>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>音調</span>
                <span className="font-medium text-blue-600">{pitch.toFixed(1)}</span>
              </div>
              <input
                type="range" min="0.5" max="2" step="0.1"
                value={pitch}
                onChange={e => setPitch(parseFloat(e.target.value))}
                className="w-full accent-blue-500"
              />
              <div className="flex justify-between text-xs text-gray-400 mt-0.5">
                <span>低沉 0.5</span><span>正常 1.0</span><span>高亢 2.0</span>
              </div>
            </div>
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
            onChange={e => setText(e.target.value.slice(0, 500))}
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
            disabled={voices.length === 0 || !text.trim()}
          >
            <Play className="h-5 w-5" />
            {isPlaying ? "播放中..." : "播放語音"}
          </Button>
          {isPlaying && (
            <Button variant="outline" className="h-12 px-4 border-red-200 hover:bg-red-50" onClick={handleStop}>
              <Square className="h-5 w-5 text-red-500" />
            </Button>
          )}
        </div>

        {/* 說明 */}
        <div className="mt-6 p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
          <p className="font-semibold mb-1">💡 使用說明</p>
          <ul className="space-y-1 text-xs">
            <li>• 瀏覽器內建語音，<strong>完全免費</strong>，不消耗任何 API 費用</li>
            <li>• 中文語音品質依作業系統而異（macOS 中文語音較自然）</li>
            <li>• 若要更自然的 AI 語音，可升級使用 OpenAI TTS（約 $0.015/千字）</li>
            <li>• 確認流程符合需求後，可整合到 AI 引導學習頁面的「🔊 朗讀」按鈕</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
