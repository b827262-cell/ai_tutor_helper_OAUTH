import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  Loader2,
  PenLine,
  Search,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";

type HandwrittenNote = {
  id: number;
  bookId: number | null;
  bookTitle?: string | null;
  bookCoverUrl?: string | null;
  title?: string | null;
  pageNumber: number;
  imageUrl?: string | null;
  backgroundImageUrl?: string | null;
  drawingJson?: string | null;
  source?: string | null;
  updatedAt?: string | Date | null;
  createdAt?: string | Date | null;
};

type DrawPoint = { x: number; y: number };
type DrawItem = {
  type?: string;
  points?: DrawPoint[];
  color?: string;
  width?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
};
type TextItem = {
  text?: string;
  x?: number;
  y?: number;
  color?: string;
  fontSize?: number;
};
type NotePage = {
  items?: DrawItem[];
  textItems?: TextItem[];
};

const PREVIEW_WIDTH = 820;
const PREVIEW_HEIGHT = 1120;
const LEGACY_INK_MIN_PIXELS = 30;
const LEGACY_INK_MAX_COVERAGE = 0.08;

function parseDrawingPages(drawingJson?: string | null): NotePage[] {
  if (!drawingJson) return [];
  try {
    const parsed = JSON.parse(drawingJson);
    if (Array.isArray(parsed)) return parsed as NotePage[];
    if (Array.isArray(parsed?.pages)) return parsed.pages as NotePage[];
  } catch {
    return [];
  }
  return [];
}

function drawWatermark(ctx: CanvasRenderingContext2D, label: string) {
  const watermark = label.trim();
  if (!watermark) return;
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = "#0f172a";
  ctx.font = "20px sans-serif";
  ctx.translate(-80, 120);
  ctx.rotate(-Math.PI / 8);
  for (let y = 0; y < PREVIEW_HEIGHT + 360; y += 170) {
    for (let x = 0; x < PREVIEW_WIDTH + 360; x += 260) {
      ctx.fillText(watermark, x, y);
    }
  }
  ctx.restore();
}

function renderDrawingJson(
  canvas: HTMLCanvasElement,
  drawingJson?: string | null,
  watermark?: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  drawWatermark(ctx, watermark ?? "");

  const page = parseDrawingPages(drawingJson)[0];
  if (!page) return;

  for (const item of page.items ?? []) {
    const width = Math.max(1, Number(item.width ?? 3));
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = width;
    ctx.strokeStyle = item.type === "eraser" ? "#ffffff" : item.color ?? "#ef4444";
    ctx.globalAlpha = item.type === "highlighter" ? 0.45 : 1;

    if (item.points && item.points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(item.points[0].x, item.points[0].y);
      for (const point of item.points.slice(1)) {
        ctx.lineTo(point.x, point.y);
      }
      ctx.stroke();
    } else if (
      typeof item.x1 === "number" &&
      typeof item.y1 === "number" &&
      typeof item.x2 === "number" &&
      typeof item.y2 === "number"
    ) {
      const x = Math.min(item.x1, item.x2);
      const y = Math.min(item.y1, item.y2);
      const w = Math.abs(item.x2 - item.x1);
      const h = Math.abs(item.y2 - item.y1);
      if (item.type === "rect") {
        ctx.strokeRect(x, y, w, h);
      } else if (item.type === "circle" || item.type === "ellipse") {
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(item.x2, item.y2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  for (const item of page.textItems ?? []) {
    if (!item.text) continue;
    ctx.save();
    ctx.fillStyle = item.color ?? "#111827";
    ctx.font = `${Math.max(10, Number(item.fontSize ?? 18))}px sans-serif`;
    ctx.fillText(item.text, Number(item.x ?? 0), Number(item.y ?? 0));
    ctx.restore();
  }
}

async function renderLegacyInkImage(
  canvas: HTMLCanvasElement,
  imageUrl: string,
  watermark?: string,
): Promise<"ready" | "tooMuchInk" | "failed"> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return "failed";

  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = imageUrl;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("image-load-failed"));
  });

  const scale = Math.min(PREVIEW_WIDTH / image.naturalWidth, PREVIEW_HEIGHT / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const x = Math.round((PREVIEW_WIDTH - width) / 2);
  const y = Math.round((PREVIEW_HEIGHT - height) / 2);

  const tempCanvas = document.createElement("canvas");
  tempCanvas.width = PREVIEW_WIDTH;
  tempCanvas.height = PREVIEW_HEIGHT;
  const tempCtx = tempCanvas.getContext("2d");
  if (!tempCtx) return "failed";
  tempCtx.clearRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  tempCtx.drawImage(image, x, y, width, height);

  const data = tempCtx.getImageData(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  let keptPixels = 0;
  for (let i = 0; i < data.data.length; i += 4) {
    const r = data.data[i];
    const g = data.data[i + 1];
    const b = data.data[i + 2];
    const a = data.data[i + 3];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    const coloredInk =
      a > 20 &&
      max > 70 &&
      saturation > 0.22 &&
      max - min > 30 &&
      !(r > 235 && g > 235 && b > 235);

    if (coloredInk) {
      keptPixels += 1;
      data.data[i + 3] = Math.max(a, 180);
    } else {
      data.data[i + 3] = 0;
    }
  }

  const coverage = keptPixels / (PREVIEW_WIDTH * PREVIEW_HEIGHT);
  if (keptPixels < LEGACY_INK_MIN_PIXELS) return "failed";
  if (coverage > LEGACY_INK_MAX_COVERAGE) return "tooMuchInk";

  ctx.clearRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  drawWatermark(ctx, watermark ?? "");
  ctx.putImageData(data, 0, 0);
  return "ready";
}

function SafeNotePreview({
  drawingJson,
  legacyImageUrl,
  title,
  watermark,
  className,
  onClick,
}: {
  drawingJson?: string | null;
  legacyImageUrl?: string | null;
  title: string;
  watermark?: string;
  className?: string;
  onClick?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [legacyStatus, setLegacyStatus] = useState<"idle" | "ready" | "tooMuchInk" | "failed">("idle");
  const hasDrawing = parseDrawingPages(drawingJson).length > 0;

  useEffect(() => {
    if (!canvasRef.current || !hasDrawing) return;
    renderDrawingJson(canvasRef.current, drawingJson, watermark);
  }, [drawingJson, hasDrawing, watermark]);

  useEffect(() => {
    if (!canvasRef.current || hasDrawing || !legacyImageUrl) return;
    let cancelled = false;
    setLegacyStatus("idle");
    renderLegacyInkImage(canvasRef.current, legacyImageUrl, watermark)
      .then((status) => {
        if (!cancelled) setLegacyStatus(status);
      })
      .catch(() => {
        if (!cancelled) setLegacyStatus("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [hasDrawing, legacyImageUrl, watermark]);

  if (hasDrawing || legacyImageUrl) {
    return (
      <div className={`relative h-full w-full bg-white ${className ?? ""}`} onClick={onClick}>
        <canvas
          ref={canvasRef}
          width={PREVIEW_WIDTH}
          height={PREVIEW_HEIGHT}
          className="h-full w-full object-contain"
          aria-label={title}
        />
        {!hasDrawing && legacyStatus === "idle" && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-sm text-slate-500">
            正在抽取筆跡
          </div>
        )}
        {!hasDrawing && legacyStatus === "failed" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-white px-4 text-center text-sm text-slate-500">
            <PenLine className="mb-2 h-6 w-6 text-slate-300" />
            <span>舊筆記無法分離筆跡</span>
            <span className="mt-1 text-xs text-slate-400">此筆記只有合成圖，已隱藏 PDF 底圖。</span>
          </div>
        )}
        {!hasDrawing && legacyStatus === "tooMuchInk" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-white px-4 text-center text-sm text-slate-500">
            <PenLine className="mb-2 h-6 w-6 text-slate-300" />
            <span>筆跡面積過大</span>
            <span className="mt-1 text-xs text-slate-400">為避免帶出整頁內容，請回原頁查看。</span>
          </div>
        )}
      </div>
    );
  }

  if (!hasDrawing) {
    return (
      <div
        className={`flex h-full w-full flex-col items-center justify-center bg-white px-4 text-center text-sm text-slate-500 ${className ?? ""}`}
      >
        <PenLine className="mb-2 h-6 w-6 text-slate-300" />
        <span>舊筆記需重建</span>
        <span className="mt-1 text-xs text-slate-400">此筆記只有合成圖，已隱藏 PDF 底圖。</span>
      </div>
    );
  }

  return null;
}

function formatDate(value: string | Date | null | undefined) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("zh-TW", {
    month: "2-digit",
    day: "2-digit",
  });
}

export default function HandwrittenNotes() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [keyword, setKeyword] = useState("");
  const [lightbox, setLightbox] = useState<{ title: string; drawingJson?: string | null; imageUrl?: string | null; watermark?: string } | null>(null);
  const utils = trpc.useUtils();

  const { data = [], isLoading } = trpc.pdfImageNotes.listAll.useQuery(undefined, {
    enabled: !!user,
    staleTime: 0,
    refetchOnMount: true,
  });

  const deleteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listAll.invalidate();
      toast.success("手寫筆記已刪除");
    },
    onError: () => toast.error("刪除失敗"),
  });

  const notes = useMemo(() => {
    const source = (data as unknown as HandwrittenNote[])
      .filter((note) => note.bookId && (note.source ?? "book") !== "lecture")
      .sort((a, b) => {
        const aTime = new Date(a.updatedAt ?? a.createdAt ?? 0).getTime();
        const bTime = new Date(b.updatedAt ?? b.createdAt ?? 0).getTime();
        return bTime - aTime;
      });

    const q = keyword.trim().toLowerCase();
    if (!q) return source;
    return source.filter((note) => {
      const text = [
        note.bookTitle,
        note.title,
        `第${note.pageNumber}頁`,
        String(note.pageNumber),
      ].join(" ").toLowerCase();
      return text.includes(q);
    });
  }, [data, keyword]);

  const groupedNotes = useMemo(() => {
    const groups = new Map<number, { title: string; coverUrl?: string | null; notes: HandwrittenNote[] }>();
    for (const note of notes) {
      const bookId = Number(note.bookId);
      if (!groups.has(bookId)) {
        groups.set(bookId, {
          title: note.bookTitle || `教材 ${bookId}`,
          coverUrl: note.bookCoverUrl,
          notes: [],
        });
      }
      groups.get(bookId)!.notes.push(note);
    }
    return Array.from(groups.entries());
  }, [notes]);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
        請先登入
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <div className="relative max-h-full max-w-5xl" onClick={(event) => event.stopPropagation()}>
            <SafeNotePreview
              drawingJson={lightbox.drawingJson}
              legacyImageUrl={lightbox.imageUrl}
              title={lightbox.title}
              watermark={lightbox.watermark}
              className="max-h-[86vh] max-w-[90vw] rounded-lg bg-white object-contain shadow-2xl"
            />
            <button
              onClick={() => setLightbox(null)}
              className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
              aria-label="關閉預覽"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <PenLine className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">手寫筆記總覽</h1>
            <p className="text-sm text-slate-500">集中查看書本與講義中的手寫筆記，各教材內的筆記仍會保留在原位。</p>
          </div>
          <Badge variant="secondary" className="ml-auto">
            {notes.length} 張
          </Badge>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜尋書名、筆記標題或頁碼..."
              className="h-10 pl-9"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="flex h-64 items-center justify-center text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            載入手寫筆記中
          </div>
        ) : groupedNotes.length === 0 ? (
          <div className="flex h-80 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-center">
            <PenLine className="mb-3 h-12 w-12 text-slate-300" />
            <p className="font-medium text-slate-600">目前沒有手寫筆記</p>
            <p className="mt-1 text-sm text-slate-400">進入書本或講義後，在手寫筆記分頁建立筆記。</p>
          </div>
        ) : (
          <div className="space-y-8">
            {groupedNotes.map(([bookId, group]) => (
              <section key={bookId}>
                <div className="mb-3 flex items-center gap-3">
                  {group.coverUrl ? (
                    <img src={group.coverUrl} alt="" className="h-12 w-9 rounded object-cover shadow-sm" />
                  ) : (
                    <div className="flex h-12 w-9 items-center justify-center rounded bg-white shadow-sm">
                      <BookOpen className="h-5 w-5 text-slate-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold">{group.title}</h2>
                    <p className="text-sm text-slate-500">{group.notes.length} 張手寫筆記</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="ml-auto"
                    onClick={() => navigate(`/tutor/chat/${bookId}?tab=drawing_notes`)}
                  >
                    本書筆記
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {group.notes.map((note) => {
                    const label = note.title || `第 ${note.pageNumber} 頁筆記`;
                    const watermark = `${(user as any)?.studentCode ?? (user as any)?.name ?? "iBrain"} / ${group.title} / 第 ${note.pageNumber} 頁`;
                    const hasSafeDrawing = parseDrawingPages(note.drawingJson).length > 0;
                    const hasSafePreview = hasSafeDrawing || Boolean(note.imageUrl);
                    return (
                      <article key={note.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                        <button
                          className={`group relative block w-full overflow-hidden bg-slate-100 ${hasSafePreview ? "aspect-[4/3]" : "h-28 cursor-default"}`}
                          onClick={() => {
                            if (hasSafePreview) {
                              setLightbox({ title: label, drawingJson: note.drawingJson, imageUrl: note.imageUrl, watermark });
                            }
                          }}
                          disabled={!hasSafePreview}
                        >
                          <SafeNotePreview
                            drawingJson={note.drawingJson}
                            legacyImageUrl={note.imageUrl}
                            title={label}
                            watermark={watermark}
                            className="h-full w-full object-cover"
                          />
                          {hasSafePreview && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/20 group-hover:opacity-100">
                              <ZoomIn className="h-7 w-7" />
                            </span>
                          )}
                        </button>
                        <div className="space-y-2 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{label}</p>
                              <p className="text-xs text-slate-500">
                                PDF 第 {note.pageNumber} 頁
                                {formatDate(note.updatedAt ?? note.createdAt) && ` · ${formatDate(note.updatedAt ?? note.createdAt)}`}
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 gap-1"
                              onClick={() => navigate(`/tutor/chat/${bookId}?page=${note.pageNumber}`)}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              回到該頁
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-red-500 hover:bg-red-50 hover:text-red-600"
                              onClick={() => {
                                if (confirm("確定刪除這張手寫筆記嗎？")) {
                                  deleteMutation.mutate({ id: note.id });
                                }
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
