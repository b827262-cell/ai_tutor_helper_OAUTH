import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BarChart3, BookOpen, FileText, Users, Eye, RefreshCw } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const contentTypeLabel = (type?: string | null) => type === "handout" ? "講義" : "書本";

function StatCard({
  title,
  value,
  icon: Icon,
}: {
  title: string;
  value: number;
  icon: LucideIcon;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-blue-50 text-blue-600">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm text-slate-500">{title}</div>
            <div className="text-2xl font-semibold text-slate-900">{value.toLocaleString()}</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function AdminReadingStats() {
  const [days, setDays] = useState(30);
  const [contentType, setContentType] = useState<"book" | "handout" | undefined>(undefined);

  const { data, isLoading, refetch, isFetching } = trpc.readingAnalyticsAdmin.getStats.useQuery({
    days,
    contentType,
  });

  const overview = data?.overview ?? { opens: 0, pageViews: 0, activeUsers: 0, activeItems: 0 };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
              <BarChart3 className="h-6 w-6 text-blue-600" />
              閱讀統計
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              統計書本與講義的開啟次數、頁面瀏覽、閱讀人數和熱門頁碼。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[7, 30, 90].map((day) => (
              <Button
                key={day}
                size="sm"
                variant={days === day ? "default" : "outline"}
                onClick={() => setDays(day)}
              >
                {day} 天
              </Button>
            ))}
            <Button size="sm" variant={contentType === undefined ? "default" : "outline"} onClick={() => setContentType(undefined)}>
              全部
            </Button>
            <Button size="sm" variant={contentType === "book" ? "default" : "outline"} onClick={() => setContentType("book")}>
              書本
            </Button>
            <Button size="sm" variant={contentType === "handout" ? "default" : "outline"} onClick={() => setContentType("handout")}>
              講義
            </Button>
            <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
              更新
            </Button>
          </div>
        </div>

        <div className="mb-5 grid gap-3 md:grid-cols-4">
          <StatCard title="開啟次數" value={overview.opens} icon={BookOpen} />
          <StatCard title="頁面瀏覽" value={overview.pageViews} icon={Eye} />
          <StatCard title="閱讀人數" value={overview.activeUsers} icon={Users} />
          <StatCard title="被閱讀內容" value={overview.activeItems} icon={FileText} />
        </div>

        <div className="mb-5 grid gap-3 md:grid-cols-2">
          {data?.byContentType.map((row) => (
            <Card key={row.contentType}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm text-slate-500">{contentTypeLabel(row.contentType)}</div>
                    <div className="mt-1 text-xl font-semibold text-slate-900">
                      {row.pageViews.toLocaleString()} 次頁面瀏覽
                    </div>
                  </div>
                  <Badge variant="secondary">{row.activeUsers.toLocaleString()} 人</Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">內容排行</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>內容</TableHead>
                    <TableHead className="w-20">類型</TableHead>
                    <TableHead className="w-24 text-right">頁面</TableHead>
                    <TableHead className="w-24 text-right">人數</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow><TableCell colSpan={4} className="py-8 text-center text-slate-400">載入中...</TableCell></TableRow>
                  ) : data?.ranking.length ? data.ranking.map((row) => (
                    <TableRow key={`${row.bookId}_${row.contentType}`}>
                      <TableCell className="max-w-[320px] truncate font-medium">{row.title || `ID ${row.bookId}`}</TableCell>
                      <TableCell>{contentTypeLabel(row.contentType)}</TableCell>
                      <TableCell className="text-right">{row.pageViews.toLocaleString()}</TableCell>
                      <TableCell className="text-right">{row.activeUsers.toLocaleString()}</TableCell>
                    </TableRow>
                  )) : (
                    <TableRow><TableCell colSpan={4} className="py-8 text-center text-slate-400">尚無閱讀資料</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">熱門頁面</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>內容</TableHead>
                    <TableHead className="w-20">頁碼</TableHead>
                    <TableHead className="w-24 text-right">瀏覽</TableHead>
                    <TableHead className="w-24 text-right">人數</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.pageHotspots.length ? data.pageHotspots.map((row) => (
                    <TableRow key={`${row.bookId}_${row.pageNumber}`}>
                      <TableCell className="max-w-[300px] truncate">{row.title || `ID ${row.bookId}`}</TableCell>
                      <TableCell>{row.pageNumber ?? "-"}</TableCell>
                      <TableCell className="text-right">{row.pageViews.toLocaleString()}</TableCell>
                      <TableCell className="text-right">{row.activeUsers.toLocaleString()}</TableCell>
                    </TableRow>
                  )) : (
                    <TableRow><TableCell colSpan={4} className="py-8 text-center text-slate-400">尚無頁面資料</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        <Card className="mt-5">
          <CardHeader>
            <CardTitle className="text-base">最近閱讀</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>學生</TableHead>
                  <TableHead>內容</TableHead>
                  <TableHead className="w-24">動作</TableHead>
                  <TableHead className="w-24">頁碼</TableHead>
                  <TableHead className="w-44">時間</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.recentReaders.length ? data.recentReaders.map((row, idx) => (
                  <TableRow key={`${row.userId}_${row.bookId}_${row.createdAt}_${idx}`}>
                    <TableCell>{row.userNickname || row.userName || `學生 ${row.userId}`}</TableCell>
                    <TableCell className="max-w-[360px] truncate">{row.title || `ID ${row.bookId}`}</TableCell>
                    <TableCell>{row.eventType === "open" ? "開啟" : "瀏覽"}</TableCell>
                    <TableCell>{row.pageNumber ?? "-"}</TableCell>
                    <TableCell className="text-slate-500">{row.createdAt}</TableCell>
                  </TableRow>
                )) : (
                  <TableRow><TableCell colSpan={5} className="py-8 text-center text-slate-400">尚無最近閱讀紀錄</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
