import { useCallback, useEffect, useRef, useState } from "react";

// 每個助教角色的語音設定
const TUTOR_VOICE_SETTINGS: Record<string, { voiceKeywords: string[]; rate: number; pitch: number }> = {
  // 親切學姐/學長 → Yating（最自然女聲），語速 1.05x
  "親切學姐": { voiceKeywords: ["Yating", "Google 國語", "zh-TW"], rate: 1.05, pitch: 1.1 },
  "親切學長": { voiceKeywords: ["Zhiwei", "Google 國語", "zh-TW"], rate: 1.05, pitch: 0.95 },
  // 嚴格學姐/學長 → Yating，語速 1.2x
  "嚴格學姐": { voiceKeywords: ["Yating", "zh-TW"], rate: 1.2, pitch: 1.05 },
  "嚴格學長": { voiceKeywords: ["Zhiwei", "zh-TW"], rate: 1.2, pitch: 0.9 },
  // 幽默學姐/學長 → Yating，語速 1.1x
  "幽默學姐": { voiceKeywords: ["Yating", "Google 國語", "zh-TW"], rate: 1.1, pitch: 1.15 },
  "幽默學長": { voiceKeywords: ["Zhiwei", "Google 國語", "zh-TW"], rate: 1.1, pitch: 1.0 },
};

// 預設（無角色時）→ 優先 Yating 女聲，語速 1.05x（最自然）
const DEFAULT_SETTINGS = { voiceKeywords: ["Yating", "Google 國語", "zh-TW", "zh"], rate: 1.05, pitch: 1.0 };

function findBestVoice(voices: SpeechSynthesisVoice[], keywords: string[]): SpeechSynthesisVoice | null {
  for (const keyword of keywords) {
    const found = voices.find(v => v.name.includes(keyword) || v.lang === keyword);
    if (found) return found;
  }
  // fallback: 任何中文語音
  return voices.find(v => v.lang.startsWith("zh")) || voices[0] || null;
}

export function useTTS(tutorName?: string) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const load = () => {
      const v = window.speechSynthesis.getVoices();
      if (v.length > 0) setVoices(v);
    };
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => { window.speechSynthesis.cancel(); };
  }, []);

  const speak = useCallback((text: string, index?: number) => {
    if (!("speechSynthesis" in window) || !text.trim()) return;
    window.speechSynthesis.cancel();

    const settings = tutorName
      ? (TUTOR_VOICE_SETTINGS[tutorName] ?? DEFAULT_SETTINGS)
      : DEFAULT_SETTINGS;

    const voice = findBestVoice(voices, settings.voiceKeywords);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = settings.rate;
    utterance.pitch = settings.pitch;
    if (voice) utterance.voice = voice;

    utterance.onstart = () => { setIsSpeaking(true); setSpeakingIndex(index ?? null); };
    utterance.onend = () => { setIsSpeaking(false); setSpeakingIndex(null); };
    utterance.onerror = () => { setIsSpeaking(false); setSpeakingIndex(null); };

    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }, [voices, tutorName]);

  const stop = useCallback(() => {
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setSpeakingIndex(null);
  }, []);

  return { speak, stop, isSpeaking, speakingIndex, voicesLoaded: voices.length > 0 };
}
