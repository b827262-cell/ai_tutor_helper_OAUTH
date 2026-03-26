/**
 * VideoPlayer - 通用影片播放器
 * 支援三種格式：
 *   1. YouTube (youtube.com / youtu.be)
 *   2. HLS 串流 (.m3u8) - 如 ibrain CloudFront
 *   3. 一般 MP4 直連
 *
 * 使用方式：
 *   <VideoPlayer url={videoUrl} seekTo={seekSec} onTimeUpdate={setSec} />
 */

import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

interface VideoPlayerProps {
  /** 影片 URL：YouTube 連結、.m3u8 HLS URL 或 .mp4 直連 */
  url: string;
  /** 跳轉到指定秒數（改變此值即觸發跳轉） */
  seekTo?: number;
  /** 播放時間更新回呼（秒） */
  onTimeUpdate?: (sec: number) => void;
  className?: string;
}

// ---- 判斷影片類型 ----
function detectVideoType(url: string): "youtube" | "hls" | "mp4" | "unknown" {
  if (!url) return "unknown";
  const lower = url.toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "youtube";
  if (lower.includes(".m3u8")) return "hls";
  if (lower.includes(".mp4") || lower.includes(".webm") || lower.includes(".ogg")) return "mp4";
  // 嘗試判斷 ibrain CloudFront HLS（無副檔名但含 cloudfront）
  if (lower.includes("cloudfront.net") || lower.includes("playlist") || lower.includes("chunklist")) return "hls";
  return "mp4"; // 預設嘗試 mp4
}

// ---- 取得 YouTube embed URL ----
function getYouTubeEmbedUrl(url: string, startSec?: number): string {
  let videoId = "";
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      videoId = u.pathname.slice(1);
    } else {
      videoId = u.searchParams.get("v") || "";
    }
  } catch {
    const m = url.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    videoId = m ? m[1] : "";
  }
  if (!videoId) return url;
  const start = startSec && startSec > 0 ? `&start=${Math.floor(startSec)}` : "";
  return `https://www.youtube.com/embed/${videoId}?enablejsapi=1&rel=0${start}`;
}

export default function VideoPlayer({ url, seekTo, onTimeUpdate, className }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const prevSeekRef = useRef<number | undefined>(undefined);

  const type = detectVideoType(url);

  // ---- HLS / MP4 播放器初始化 ----
  useEffect(() => {
    if (type === "youtube") return;
    const video = videoRef.current;
    if (!video) return;

    setError(null);
    setLoading(true);

    // 清除舊的 HLS 實例
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (type === "hls") {
      if (Hls.isSupported()) {
        const hls = new Hls({
          // 加入 Referer，讓 ibrain CloudFront 允許存取
          xhrSetup: (xhr) => {
            xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
          },
          // 緩衝設定
          maxBufferLength: 30,
          maxMaxBufferLength: 60,
        });
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setLoading(false);
          video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            setError(`HLS 串流錯誤：${data.details}`);
            setLoading(false);
          }
        });
        hlsRef.current = hls;
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        // Safari 原生支援 HLS
        video.src = url;
        video.addEventListener("loadedmetadata", () => setLoading(false));
        video.play().catch(() => {});
      } else {
        setError("您的瀏覽器不支援 HLS 串流，請使用 Chrome 或 Firefox");
        setLoading(false);
      }
    } else {
      // MP4 直連
      video.src = url;
      video.addEventListener("loadedmetadata", () => setLoading(false), { once: true });
      video.addEventListener("error", () => {
        setError("影片載入失敗，請確認連結是否正確");
        setLoading(false);
      }, { once: true });
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [url, type]);

  // ---- 時間跳轉（seekTo 改變時觸發） ----
  useEffect(() => {
    if (seekTo === undefined || seekTo === prevSeekRef.current) return;
    prevSeekRef.current = seekTo;

    if (type === "youtube") {
      // YouTube iframe API 跳轉
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "command", func: "seekTo", args: [seekTo, true] }),
        "*"
      );
    } else {
      const video = videoRef.current;
      if (video) {
        video.currentTime = seekTo;
        video.play().catch(() => {});
      }
    }
  }, [seekTo, type]);

  // ---- 時間更新回呼 ----
  useEffect(() => {
    if (type === "youtube" || !onTimeUpdate) return;
    const video = videoRef.current;
    if (!video) return;
    const handler = () => onTimeUpdate(Math.floor(video.currentTime));
    video.addEventListener("timeupdate", handler);
    return () => video.removeEventListener("timeupdate", handler);
  }, [type, onTimeUpdate]);

  if (!url) {
    return (
      <div className={`flex items-center justify-center bg-gray-100 rounded-lg text-gray-400 text-sm ${className ?? "aspect-video"}`}>
        尚未設定影片連結
      </div>
    );
  }

  // ---- YouTube ----
  if (type === "youtube") {
    return (
      <div className={`relative ${className ?? "aspect-video"}`}>
        <iframe
          ref={iframeRef}
          src={getYouTubeEmbedUrl(url)}
          className="w-full h-full rounded-lg"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          title="YouTube 影片"
        />
      </div>
    );
  }

  // ---- HLS / MP4 ----
  return (
    <div className={`relative bg-black rounded-lg overflow-hidden ${className ?? "aspect-video"}`}>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-10">
          <div className="flex flex-col items-center gap-2 text-white text-sm">
            <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
            <span>載入中...</span>
          </div>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/90 z-10 p-4">
          <div className="text-center text-white">
            <p className="text-red-400 font-medium mb-1">⚠️ 播放失敗</p>
            <p className="text-sm text-gray-300">{error}</p>
          </div>
        </div>
      )}
      <video
        ref={videoRef}
        className="w-full h-full"
        controls
        controlsList="nodownload"
        playsInline
        onTimeUpdate={() => {
          if (onTimeUpdate && videoRef.current) {
            onTimeUpdate(Math.floor(videoRef.current.currentTime));
          }
        }}
        onLoadedMetadata={() => setLoading(false)}
        onError={() => {
          setError("影片載入失敗，請確認連結是否正確");
          setLoading(false);
        }}
      />
    </div>
  );
}

/** 判斷 URL 是否為 ibrain HLS 連結（給 UI 提示用） */
export function isHlsUrl(url: string): boolean {
  return detectVideoType(url) === "hls";
}

/** 判斷 URL 是否為 YouTube 連結 */
export function isYouTubeUrl(url: string): boolean {
  return detectVideoType(url) === "youtube";
}
