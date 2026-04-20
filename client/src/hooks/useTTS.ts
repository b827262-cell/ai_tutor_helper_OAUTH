import { useCallback, useEffect, useRef, useState } from "react";

// ===== localStorage 設定 key =====
export const TTS_SETTINGS_KEY = "tts_user_settings";

export interface TTSUserSettings {
  rate: number;       // 0.5 ~ 2.0，預設 1.3
  pitch: number;      // 0.5 ~ 2.0，預設 1.0
  autoSpeak: boolean; // 自動朗讀 AI 回覆，預設 false
}

export const TTS_DEFAULT_SETTINGS: TTSUserSettings = {
  rate: 1.3,
  pitch: 1.0,
  autoSpeak: false,
};

export function getTTSSettings(): TTSUserSettings {
  try {
    const raw = localStorage.getItem(TTS_SETTINGS_KEY);
    if (!raw) return { ...TTS_DEFAULT_SETTINGS };
    return { ...TTS_DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...TTS_DEFAULT_SETTINGS };
  }
}

export function saveTTSSettings(settings: Partial<TTSUserSettings>) {
  const current = getTTSSettings();
  const next = { ...current, ...settings };
  localStorage.setItem(TTS_SETTINGS_KEY, JSON.stringify(next));
  // 通知其他 hook 實例更新
  window.dispatchEvent(new CustomEvent("tts-settings-changed", { detail: next }));
}

// ===== 語音解鎖狀態（全域，只需解鎖一次） =====
let _speechUnlocked = false;

/**
 * 解鎖 speechSynthesis：在用戶互動事件中呼叫，播放一個靜音語音
 * 讓後續的自動朗讀不被瀏覽器安全政策封鎖
 */
export function unlockSpeech() {
  if (_speechUnlocked || !("speechSynthesis" in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    u.rate = 10;
    u.onend = () => { _speechUnlocked = true; };
    u.onerror = () => { _speechUnlocked = true; }; // 即使失敗也標記已嘗試
    window.speechSynthesis.speak(u);
  } catch {
    _speechUnlocked = true;
  }
}

// ===== 語言偵測 =====
/**
 * 偵測文字是否以英文為主（英文字元佔比超過 60%）
 * 用於自動切換英文聲音
 */
export function detectLanguage(text: string): "en" | "zh" {
  if (!text || text.trim().length === 0) return "zh";
  // 移除空白、數字、標點符號後計算
  const cleaned = text.replace(/[\s\d\p{P}]/gu, "");
  if (cleaned.length === 0) return "zh";
  // 計算英文字母數量
  const englishChars = (cleaned.match(/[a-zA-Z]/g) || []).length;
  const ratio = englishChars / cleaned.length;
  return ratio >= 0.6 ? "en" : "zh";
}

// ===== 法條數字中文化 =====
const ONES = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const TENS = ["", "十", "二十", "三十", "四十", "五十", "六十", "七十", "八十", "九十"];
const HUNDREDS = ["", "一百", "二百", "三百", "四百", "五百", "六百", "七百", "八百", "九百"];

function intToChinese(n: number): string {
  if (n === 0) return "零";
  if (n < 10) return ONES[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const o = n % 10;
    return (t === 1 ? "十" : TENS[t]) + (o > 0 ? ONES[o] : "");
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const rest = n % 100;
    const tenPart = rest === 0 ? "" : (rest < 10 ? "零" + ONES[rest] : intToChinese(rest));
    return HUNDREDS[h] + tenPart;
  }
  // 1000+：千位
  const q = Math.floor(n / 1000);
  const rest = n % 1000;
  const restStr = rest === 0 ? "" : (rest < 100 ? "零" + intToChinese(rest) : intToChinese(rest));
  return ONES[q] + "千" + restStr;
}

/**
 * 將法條文字中的阿拉伯數字轉為中文
 * 例：「第123條第2項」→「第一百二十三條第二項」
 */
export function convertLawNumbersToChinese(text: string): string {
  return text
    .replace(/第\s*(\d+)\s*條/g, (_, n) => `第${intToChinese(parseInt(n, 10))}條`)
    .replace(/第\s*(\d+)\s*項/g, (_, n) => `第${intToChinese(parseInt(n, 10))}項`)
    .replace(/第\s*(\d+)\s*款/g, (_, n) => `第${intToChinese(parseInt(n, 10))}款`)
    .replace(/第\s*(\d+)\s*目/g, (_, n) => `第${intToChinese(parseInt(n, 10))}目`)
    .replace(/第\s*(\d+)\s*章/g, (_, n) => `第${intToChinese(parseInt(n, 10))}章`)
    .replace(/第\s*(\d+)\s*節/g, (_, n) => `第${intToChinese(parseInt(n, 10))}節`);
}

// ===== 助教角色語音設定（固定音調，語速由用戶設定覆蓋） =====
const TUTOR_VOICE_SETTINGS: Record<string, { voiceKeywords: string[]; pitch: number }> = {
  "親切學姐": { voiceKeywords: ["Yating", "Google 國語", "zh-TW"], pitch: 1.0 },
  "親切學長": { voiceKeywords: ["Zhiwei", "Google 國語", "zh-TW"], pitch: 0.95 },
  "嚴格學姐": { voiceKeywords: ["Yating", "zh-TW"], pitch: 1.0 },
  "嚴格學長": { voiceKeywords: ["Zhiwei", "zh-TW"], pitch: 0.9 },
  "幽默學姐": { voiceKeywords: ["Yating", "Google 國語", "zh-TW"], pitch: 1.0 },
  "幽默學長": { voiceKeywords: ["Zhiwei", "Google 國語", "zh-TW"], pitch: 1.0 },
};

// 預設（無角色時）→ 優先 Yating 女聲
const DEFAULT_VOICE_KEYWORDS = ["Yating", "Google 國語", "zh-TW", "zh"];

// 英文聲音優先順序：Google US English > Google UK English > en-US > en
const ENGLISH_VOICE_KEYWORDS = ["Google US English", "Google UK English Female", "en-US", "en-GB", "en"];

function findBestVoice(voices: SpeechSynthesisVoice[], keywords: string[]): SpeechSynthesisVoice | null {
  for (const keyword of keywords) {
    const found = voices.find(v => v.name.includes(keyword) || v.lang === keyword || v.lang.startsWith(keyword));
    if (found) return found;
  }
  return voices[0] || null;
}

export function useTTS(tutorName?: string) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [userSettings, setUserSettings] = useState<TTSUserSettings>(getTTSSettings);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const load = () => {
      const v = window.speechSynthesis.getVoices();
      if (v.length > 0) setVoices(v);
    };
    load();
    window.speechSynthesis.onvoiceschanged = load;

    // 監聽設定變更事件（其他元件呼叫 saveTTSSettings 時同步更新）
    const onSettingsChanged = (e: Event) => {
      setUserSettings((e as CustomEvent<TTSUserSettings>).detail);
    };
    window.addEventListener("tts-settings-changed", onSettingsChanged);

    // 監聽用戶第一次互動，自動解鎖語音
    const onFirstInteraction = () => {
      unlockSpeech();
      // 解鎖後移除監聽（只需一次）
      document.removeEventListener("click", onFirstInteraction);
      document.removeEventListener("keydown", onFirstInteraction);
      document.removeEventListener("touchstart", onFirstInteraction);
    };
    document.addEventListener("click", onFirstInteraction);
    document.addEventListener("keydown", onFirstInteraction);
    document.addEventListener("touchstart", onFirstInteraction);

    return () => {
      window.speechSynthesis.cancel();
      window.removeEventListener("tts-settings-changed", onSettingsChanged);
      document.removeEventListener("click", onFirstInteraction);
      document.removeEventListener("keydown", onFirstInteraction);
      document.removeEventListener("touchstart", onFirstInteraction);
    };
  }, []);

  const speak = useCallback((text: string, index?: number) => {
    if (!("speechSynthesis" in window) || !text.trim()) return;
    window.speechSynthesis.cancel();

    const settings = getTTSSettings(); // 每次朗讀都取最新設定

    // ===== 語言偵測：英文為主時切換英文聲音 =====
    const lang = detectLanguage(text);
    let voice: SpeechSynthesisVoice | null;
    let pitch: number;

    if (lang === "en") {
      // 英文模式：使用 Google US English，語速稍慢（英文 1.3x 偏快）
      voice = findBestVoice(voices, ENGLISH_VOICE_KEYWORDS);
      pitch = settings.pitch;
    } else {
      // 中文模式：使用助教角色聲音或預設 Yating
      const tutorConfig = tutorName ? TUTOR_VOICE_SETTINGS[tutorName] : null;
      const voiceKeywords = tutorConfig ? tutorConfig.voiceKeywords : DEFAULT_VOICE_KEYWORDS;
      pitch = tutorConfig ? tutorConfig.pitch : settings.pitch;
      voice = findBestVoice(voices, voiceKeywords);
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = settings.rate;
    utterance.pitch = pitch;
    if (voice) utterance.voice = voice;
    // 設定語言（幫助瀏覽器正確選擇發音）
    utterance.lang = lang === "en" ? "en-US" : "zh-TW";

    utterance.onstart = () => { setIsSpeaking(true); setSpeakingIndex(index ?? null); };
    utterance.onend = () => { setIsSpeaking(false); setSpeakingIndex(null); };
    utterance.onerror = (e) => {
      // 忽略 interrupted 錯誤（用戶主動停止時觸發）
      if (e.error !== "interrupted") {
        setIsSpeaking(false);
        setSpeakingIndex(null);
      }
    };

    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }, [voices, tutorName]);

  const stop = useCallback(() => {
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setSpeakingIndex(null);
  }, []);

  return {
    speak,
    stop,
    isSpeaking,
    speakingIndex,
    voicesLoaded: voices.length > 0,
    autoSpeak: userSettings.autoSpeak,
    userSettings,
  };
}
