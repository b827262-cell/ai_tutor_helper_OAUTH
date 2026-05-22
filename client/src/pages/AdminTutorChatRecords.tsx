import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Streamdown } from "streamdown";
import {
  Search, ChevronDown, ChevronUp, MessageSquare,
  BookOpen, User, Calendar, Eye, EyeOff
} from "lucide-react";

export default function AdminTutorChatRecords() {
  const [page, setPage] = useState(1);
  const [bookId, setBookId] = useState<number | undefined>();
  const [bookIdInput, setBookIdInput] = useState("");
  const [expandedSession, setExpandedSession] = useState<number | null>(null);
  const [showHidden, setShowHidden] = useState(false);

  const { data: records, isLoading } = trpc.tutorAdminRecords.getAll.useQuery({
    page,
    pageSize: 20,
    bookId,
  });

  // 取得展開的 session 完整對話
  const { data: sessionDetail } = trpc.tutorAdminRecords.getSessionDetail.useQuery(
    { sessionId: expandedSession! },
    { enabled: expandedSession !== null }
  );

  const formatDate = (ts: number) =>
    new Date(ts).toLocaleString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold">AI 助教問答記錄</h1>
          <p className="text-sm text-muted-foreground mt-1">所有學生的 AI 助教對話記錄（包含學生已隱藏的對話）</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => setShowHidden(!showHidden)}
        >
          {showHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          {showHidden ? "隱藏已刪除" : "顯示已刪除"}
        </Button>
      </div>

      {/* 篩選 */}
      <div className="flex gap-3 mb-6">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="書本 ID 篩選..."
            value={bookIdInput}
            onChange={(e) => setBookIdInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const n = parseInt(bookIdInput);
                setBookId(isNaN(n) ? undefined : n);
                setPage(1);
              }
            }}
          />
        </div>
        <Button variant="outline" onClick={() => { setBookId(undefined); setBookIdInput(""); setPage(1); }}>
          清除篩選
        </Button>
      </div>

      {/* 記錄列表 */}
      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">載入中...</div>
      ) : !records || records.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>沒有問答記錄</p>
        </div>
      ) : (
        <div className="space-y-3">
          {records.map((row) => (
            <div
              key={row.messageId}
              className={`border border-border rounded-lg overflow-hidden ${row.isHidden ? "opacity-60 bg-muted/30" : "bg-card"}`}
            >
              {/* 問題標頭 */}
              <div className="px-4 py-3 flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <User className="w-3.5 h-3.5" />
                      <span>{row.userName ?? "未知用戶"}</span>
                    </div>
                    {row.bookTitle && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span className="truncate max-w-[160px]">{row.bookTitle}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{formatDate(row.createdAt)}</span>
                    </div>
                    {row.isHidden ? (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">已隱藏</Badge>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium line-clamp-2">{row.question}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 flex-shrink-0"
                  onClick={() => setExpandedSession(expandedSession === row.sessionId ? null : row.sessionId)}
                >
                  {expandedSession === row.sessionId ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </Button>
              </div>

              {/* 展開完整對話 */}
              {expandedSession === row.sessionId && (
                <div className="border-t border-border bg-muted/20 px-4 py-3 space-y-3 max-h-[500px] overflow-y-auto">
                  {sessionDetail ? (
                    sessionDetail.messages.map((msg) => (
                      <div key={msg.id} className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-background border border-border"}`}>
                          {msg.role === "assistant" ? (
                            <Streamdown>{msg.content}</Streamdown>
                          ) : (
                            <p>{msg.content}</p>
                          )}
                          <p className="text-[10px] opacity-60 mt-1">{formatDate(msg.createdAt)}</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground text-center py-2">載入對話中...</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 分頁 */}
      <div className="flex items-center justify-center gap-3 mt-6">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
        <span className="text-sm text-muted-foreground">第 {page} 頁</span>
        <Button variant="outline" size="sm" disabled={!records || records.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
      </div>
    </div>
  );
}
