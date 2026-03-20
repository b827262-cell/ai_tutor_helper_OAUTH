import React, { useState } from "react";
import { trpc } from "@/lib/trpc";
import { AdminNavbar } from "@/components/AdminNavbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ChevronLeft, ChevronRight, Search, RefreshCw, CheckCircle, Clock, XCircle } from "lucide-react";

type StatusFilter = "all" | "passed" | "pending" | "failed";

export default function AdminSmartBookVerifications() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [bookIdFilter, setBookIdFilter] = useState<string>("");
  const pageSize = 20;

  const { data, isLoading, refetch } = trpc.smartBookAdmin.getVerificationRecords.useQuery({
    page,
    pageSize,
    status: statusFilter,
    bookId: bookIdFilter ? parseInt(bookIdFilter) : undefined,
  });

  const { data: booksData } = trpc.smartBookAdmin.list.useQuery();

  const totalPages = data ? Math.ceil(data.total / pageSize) : 1;

  const statusBadge = (status: string) => {
    if (status === "passed") return <Badge className="bg-green-100 text-green-700 border-green-200"><CheckCircle className="w-3 h-3 mr-1" />已通過</Badge>;
    if (status === "pending") return <Badge className="bg-yellow-100 text-yellow-700 border-yellow-200"><Clock className="w-3 h-3 mr-1" />待驗證</Badge>;
    return <Badge className="bg-red-100 text-red-700 border-red-200"><XCircle className="w-3 h-3 mr-1" />失敗</Badge>;
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleString("zh-TW", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit",
    });
  };

  const isExpired = (expiredAt: string | null) => {
    if (!expiredAt) return false;
    return new Date(expiredAt) < new Date();
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminNavbar />
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* 標題 */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">學生驗證記錄</h1>
          <p className="text-gray-500 mt-1">查看所有學生的智能書本驗證狀態與到期時間</p>
        </div>

        {/* 篩選列 */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6 flex flex-wrap gap-3 items-center">
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 whitespace-nowrap">驗證狀態：</span>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v as StatusFilter); setPage(1); }}>
              <SelectTrigger className="w-32 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部</SelectItem>
                <SelectItem value="passed">已通過</SelectItem>
                <SelectItem value="pending">待驗證</SelectItem>
                <SelectItem value="failed">失敗</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 whitespace-nowrap">篩選書本：</span>
            <Select value={bookIdFilter || "all"} onValueChange={(v) => { setBookIdFilter(v === "all" ? "" : v); setPage(1); }}>
              <SelectTrigger className="w-48 h-9">
                <SelectValue placeholder="全部書本" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部書本</SelectItem>
                {(booksData?.books || []).map((book: any) => (
                  <SelectItem key={book.id} value={String(book.id)}>{book.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button variant="outline" size="sm" onClick={() => refetch()} className="ml-auto h-9">
            <RefreshCw className="w-4 h-4 mr-1" />重新整理
          </Button>
        </div>

        {/* 統計卡片 */}
        {data && (
          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-white rounded-xl border border-gray-200 p-4 text-center">
              <div className="text-2xl font-bold text-gray-900">{data.total}</div>
              <div className="text-sm text-gray-500 mt-1">總驗證記錄</div>
            </div>
            <div className="bg-white rounded-xl border border-green-200 p-4 text-center">
              <div className="text-2xl font-bold text-green-600">
                {data.records.filter((r: any) => r.status === "passed").length}
              </div>
              <div className="text-sm text-gray-500 mt-1">本頁已通過</div>
            </div>
            <div className="bg-white rounded-xl border border-yellow-200 p-4 text-center">
              <div className="text-2xl font-bold text-yellow-600">
                {data.records.filter((r: any) => r.status === "passed" && r.expiredAt && isExpired(r.expiredAt)).length}
              </div>
              <div className="text-sm text-gray-500 mt-1">本頁已到期</div>
            </div>
          </div>
        )}

        {/* 記錄表格 */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-gray-400">
              <RefreshCw className="w-5 h-5 animate-spin mr-2" />載入中...
            </div>
          ) : !data?.records?.length ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
              <Search className="w-10 h-10 mb-3 opacity-40" />
              <p>目前沒有驗證記錄</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-4 py-3 font-medium text-gray-600">學生</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">書本</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">狀態</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">嘗試次數</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">通過時間</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">到期時間</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">申請時間</th>
                  </tr>
                </thead>
                <tbody>
                  {data.records.map((record: any) => (
                    <tr key={record.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{record.userNickname || record.userName || "未知"}</div>
                        <div className="text-xs text-gray-400">{record.userEmail || ""}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-gray-700 max-w-[200px] truncate">{record.bookTitle || `書本 #${record.bookId}`}</div>
                      </td>
                      <td className="px-4 py-3">
                        {statusBadge(record.status)}
                      </td>
                      <td className="px-4 py-3 text-center text-gray-600">
                        {record.attemptCount}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {formatDate(record.passedAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {record.expiredAt ? (
                          <span className={isExpired(record.expiredAt) ? "text-red-500 font-medium" : "text-gray-600"}>
                            {formatDate(record.expiredAt)}
                            {isExpired(record.expiredAt) && <span className="ml-1 text-xs">(已到期)</span>}
                          </span>
                        ) : (
                          <span className="text-green-600">永久有效</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-400 whitespace-nowrap text-xs">
                        {formatDate(record.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 分頁 */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4">
            <span className="text-sm text-gray-500">
              共 {data?.total || 0} 筆記錄，第 {page} / {totalPages} 頁
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
