import { FileText } from "lucide-react";

type HandoutCoverProps = {
  title?: string | null;
  author?: string | null;
  totalPages?: number | null;
  className?: string;
  compact?: boolean;
};

export function HandoutCover({
  title,
  author,
  totalPages,
  className = "",
  compact = false,
}: HandoutCoverProps) {
  const meta = totalPages ? `${totalPages} 頁` : author;

  return (
    <div
      className={`relative flex h-full w-full flex-col overflow-hidden border border-slate-200 bg-white text-slate-800 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.75)] ${className}`}
    >
      <div className="h-1.5 w-full bg-slate-700" />
      <div className={`flex flex-1 flex-col ${compact ? "p-1.5" : "p-3"}`}>
        <div
          className={`inline-flex w-fit items-center gap-1 rounded-full bg-slate-100 font-medium text-slate-600 ${
            compact ? "px-1 py-0.5 text-[8px]" : "px-2 py-1 text-[10px]"
          }`}
        >
          <FileText className={compact ? "h-2.5 w-2.5" : "h-3.5 w-3.5"} />
          講義
        </div>

        <div className="mt-auto min-w-0">
          <p
            className={`font-semibold leading-snug text-slate-900 ${
              compact ? "line-clamp-2 text-[9px]" : "line-clamp-4 text-xs"
            }`}
          >
            {title || "上課講義"}
          </p>
          {meta ? (
            <p className={`mt-1 truncate text-slate-500 ${compact ? "text-[8px]" : "text-[10px]"}`}>
              {meta}
            </p>
          ) : null}
        </div>
      </div>
      <div className="h-5 border-t border-slate-100 bg-slate-50" />
    </div>
  );
}
