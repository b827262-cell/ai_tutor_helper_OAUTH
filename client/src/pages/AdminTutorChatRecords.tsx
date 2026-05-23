import { useState, useCallback, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Streamdown } from "streamdown";
import {
  Search, ChevronDown, ChevronUp, MessageSquare,
  BookOpen, User, Calendar, Eye, EyeOff, Download, X,
  BarChart2, Loader2, RefreshCw
} from "lucide-react";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts";

const COLORS = ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#3b82f6", "#ef4444", "#14b8a6"];

type Tab = "records" | "stats";

export default function AdminTutorChatRecords() {
  const [activeTab, setActiveTab] = useState<Tab>("records");
  const [page, setPage] = useState(1);
  const [bookId] = useState<number | undefined>();
  const [expandedSession, setExpandedSession] = useState<number | null>(null);
  const [showHidden, setShowHidden] = useState(false);

  // 搜尋框（即時輸入）
  const [accountInput, setAccountInput] = useState("");
  const [bookInput, setBookInput] = useState("");

  // 已套用的篩選
  const [appliedAccount, setAppliedAccount] = useState("");
  const [appliedBook, setAppliedBook] = useState("");

  // 統計狀態
  const [statsResult, setStatsResult] = useState<{ categories: { name: string; count: number; examples: string[] }[]; total: number } | null>(null);
  const [statsChartType, setStatsChartType] = useState<"pie" | "bar">("bar");

  const statsMutation = trpc.tutorAdminRecords.getQuestionStats.useMutation({
    onSuccess: (data) => setStatsResult(data),
  });

  // 全量匯出
  const exportMutation = trpc.tutorAdminRecords.exportAll.useQuery(
    { bookId, search: appliedAccount || undefined, bookSearch: appliedBook || undefined },
    { enabled: false }
  );
  const exportTriggered = useRef(false);

  const applyFilters = useCallback(() => {
    setPage(1);
    setAppliedAccount(accountInput.trim());
    setAppliedBook(bookInput.trim());
  }, [accountInput, bookInput]);

  const clearFilters = useCallback(() => {
    setAccountInput("");
    setBookInput("");
    setAppliedAccount("");
    setAppliedBook("");
    setPage(1);
  }, []);

  const { data: records, isLoading } = trpc.tutorAdminRecords.getAll.useQuery({
    page,
    pageSize: 20,
    bookId,
    search: appliedAccount || undefined,
    bookSearch: appliedBook || undefined,
  });

  const { data: sessionDetail } = trpc.tutorAdminRecords.getSessionDetail.useQuery(
    { sessionId: expandedSession! },
    { enabled: expandedSession !== null }
  );

  const formatDate = (ts: number) =>
    new Date(ts).toLocaleString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  // 全量 CSV 匯出
  const handleExportAll = async () => {
    exportTriggered.current = true;
    const result = await exportMutation.refetch();
    const data = result.data;
    if (!data || data.length === 0) return;
    const header = ["問答ID", "使用者", "Email", "書本", "問題內容", "時間", "是否隱藏"];
    const rows = data.map(r => [
      r.messageId,
      r.userName ?? "",
      r.userEmail ?? "",
      r.bookTitle ?? "",
      `"${(r.question ?? "").replace(/"/g, '""')}"`,
      formatDate(r.createdAt),
      r.isHidden ? "是" : "否",
    ]);
    const csv = [header, ...rows].map(r => r.join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `問答記錄_${new Date().toLocaleDateString("zh-TW").replace(/\//g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasActiveFilter = appliedAccount || appliedBook || bookId;

  const runStats = () => {
    statsMutation.mutate({
      bookId,
      search: appliedAccount || undefined,
      bookSearch: appliedBook || undefined,
      sampleSize: 200,
    });
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* 標題列 */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold">AI 助教問答記錄</h1>
          <p className="text-sm text-muted-foreground mt-1">所有學生的 AI 助教對話記錄（包含學生已隱藏的對話）</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleExportAll}
            disabled={exportMutation.isFetching}
          >
            {exportMutation.isFetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            匯出 CSV
          </Button>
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
      </div>

      {/* 搜尋篩選列 */}
      <div className="flex flex-wrap gap-3 mb-4 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground font-medium">帳號（暱稱 / Email）</label>
          <div className="relative">
            <User className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              className="pl-9 w-56"
              placeholder="搜尋暱稱或 Email..."
              value={accountInput}
              onChange={(e) => setAccountInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && applyFilters()}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground font-medium">科目 / 書本名稱</label>
          <div className="relative">
            <BookOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              className="pl-9 w-56"
              placeholder="搜尋書本名稱..."
              value={bookInput}
              onChange={(e) => setBookInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && applyFilters()}
            />
          </div>
        </div>
        <div className="flex gap-2 items-end">
          <Button size="sm" className="gap-1.5" onClick={applyFilters}>
            <Search className="w-4 h-4" />
            搜尋
          </Button>
          {hasActiveFilter && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={clearFilters}>
              <X className="w-4 h-4" />
              清除
            </Button>
          )}
        </div>
      </div>

      {/* 已套用篩選標籤 */}
      {hasActiveFilter && (
        <div className="flex flex-wrap gap-2 mb-4">
          {appliedAccount && (
            <Badge variant="secondary" className="gap-1">
              帳號：{appliedAccount}
              <button onClick={() => { setAccountInput(""); setAppliedAccount(""); setPage(1); }}>
                <X className="w-3 h-3" />
              </button>
            </Badge>
          )}
          {appliedBook && (
            <Badge variant="secondary" className="gap-1">
              書本：{appliedBook}
              <button onClick={() => { setBookInput(""); setAppliedBook(""); setPage(1); }}>
                <X className="w-3 h-3" />
              </button>
            </Badge>
          )}
        </div>
      )}

      {/* Tab 切換 */}
      <div className="flex gap-1 border-b border-border mb-6">
        <button
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === "records" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          onClick={() => setActiveTab("records")}
        >
          <MessageSquare className="w-4 h-4 inline mr-1.5" />
          問答記錄
        </button>
        <button
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === "stats" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          onClick={() => setActiveTab("stats")}
        >
          <BarChart2 className="w-4 h-4 inline mr-1.5" />
          問題分類統計
        </button>
      </div>

      {/* ── 問答記錄 Tab ── */}
      {activeTab === "records" && (
        <>
          {isLoading ? (
            <div className="text-center py-12 text-muted-foreground">載入中...</div>
          ) : !records || records.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>沒有符合條件的問答記錄</p>
            </div>
          ) : (
            <div className="space-y-3">
              {records.map((row) => (
                <div
                  key={row.messageId}
                  className={`border border-border rounded-lg overflow-hidden ${row.isHidden ? "opacity-60 bg-muted/30" : "bg-card"}`}
                >
                  <div className="px-4 py-3 flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <User className="w-3.5 h-3.5" />
                          <span className="font-medium text-foreground">{row.userName ?? "未知用戶"}</span>
                          {(row as any).userEmail && (
                            <span className="text-muted-foreground">({(row as any).userEmail})</span>
                          )}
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

          <div className="flex items-center justify-center gap-3 mt-6">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
            <span className="text-sm text-muted-foreground">第 {page} 頁</span>
            <Button variant="outline" size="sm" disabled={!records || records.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
          </div>
        </>
      )}

      {/* ── 問題分類統計 Tab ── */}
      {activeTab === "stats" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              使用 AI 分析最近 200 筆問題，自動歸納出主題類別分佈。
              {hasActiveFilter && <span className="text-primary ml-1">（依目前篩選條件）</span>}
            </p>
            <Button size="sm" className="gap-1.5" onClick={runStats} disabled={statsMutation.isPending}>
              {statsMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              {statsResult ? "重新分析" : "開始分析"}
            </Button>
          </div>

          {statsMutation.isPending && (
            <div className="text-center py-16 text-muted-foreground">
              <Loader2 className="w-10 h-10 animate-spin mx-auto mb-3 text-primary" />
              <p className="font-medium">AI 正在分析問題類別...</p>
              <p className="text-xs mt-1">約需 10-20 秒</p>
            </div>
          )}

          {statsResult && !statsMutation.isPending && (
            <>
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">共分析 <span className="font-semibold text-foreground">{statsResult.total}</span> 筆問題，歸納出 <span className="font-semibold text-foreground">{statsResult.categories.length}</span> 個類別</p>
                <div className="flex gap-1 border border-border rounded-lg p-0.5">
                  <button
                    className={`px-3 py-1 text-xs rounded-md transition-colors ${statsChartType === "bar" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}
                    onClick={() => setStatsChartType("bar")}
                  >長條圖</button>
                  <button
                    className={`px-3 py-1 text-xs rounded-md transition-colors ${statsChartType === "pie" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}
                    onClick={() => setStatsChartType("pie")}
                  >圓餅圖</button>
                </div>
              </div>

              {/* 圖表 */}
              <div className="bg-card border border-border rounded-xl p-4">
                {statsChartType === "bar" ? (
                  <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={statsResult.categories} layout="vertical" margin={{ left: 20, right: 30 }}>
                      <XAxis type="number" tick={{ fontSize: 12 }} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={120} />
                      <Tooltip formatter={(v) => [`${v} 筆`, "問題數"]} />
                      <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                        {statsResult.categories.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height={320}>
                    <PieChart>
                      <Pie
                        data={statsResult.categories}
                        dataKey="count"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={120}
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        labelLine={false}
                      >
                        {statsResult.categories.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => [`${v} 筆`, "問題數"]} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* 類別明細 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {statsResult.categories.map((cat, i) => (
                  <div key={i} className="border border-border rounded-xl p-4 bg-card">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                      <span className="font-semibold text-sm">{cat.name}</span>
                      <Badge variant="secondary" className="ml-auto">{cat.count} 筆</Badge>
                    </div>
                    {cat.examples && cat.examples.length > 0 && (
                      <ul className="space-y-1">
                        {cat.examples.slice(0, 2).map((ex, j) => (
                          <li key={j} className="text-xs text-muted-foreground line-clamp-1">· {ex}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {!statsResult && !statsMutation.isPending && (
            <div className="text-center py-16 text-muted-foreground border border-dashed border-border rounded-xl">
              <BarChart2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium">點擊「開始分析」讓 AI 自動歸納問題類別</p>
              <p className="text-xs mt-1">可先設定篩選條件，針對特定科目或帳號進行分析</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
