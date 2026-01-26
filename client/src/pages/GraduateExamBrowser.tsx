import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, Search, BookOpen, GraduationCap } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export default function GraduateExamBrowser() {
  const [examType, setExamType] = useState<"master" | "transfer">("master");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");

  // 獲取學校列表
  const { data: schools, isLoading } = trpc.graduateExam.getSchools.useQuery({
    examType,
    searchKeyword: searchKeyword || undefined,
  });

  // 獲取統計資訊
  const { data: stats } = trpc.graduateExam.getStats.useQuery();

  const handleSearch = () => {
    setSearchKeyword(searchInput);
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setSearchKeyword("");
  };

  return (
    <div className="container mx-auto py-8 space-y-6">
      {/* 頁面標題和統計 */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-8 w-8 text-primary" />
          <h1 className="text-3xl font-bold">研究所考古題查詢</h1>
        </div>
        <p className="text-muted-foreground">
          瀏覽全台 {stats?.totalSchools || 0} 所學校的研究所考古題網站
        </p>
        {stats && (
          <div className="flex gap-4 text-sm text-muted-foreground">
            <span>碩士班：{stats.masterSchools} 所</span>
            <span>轉學考：{stats.transferSchools} 所</span>
          </div>
        )}
      </div>

      {/* 搜尋欄 */}
      <Card>
        <CardHeader>
          <CardTitle>搜尋學校</CardTitle>
          <CardDescription>輸入學校名稱進行搜尋</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="例如：台灣大學、政治大學"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleSearch();
                  }
                }}
                className="pl-10"
              />
            </div>
            <Button onClick={handleSearch}>搜尋</Button>
            {searchKeyword && (
              <Button variant="outline" onClick={handleClearSearch}>
                清除
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 考試類型分頁 */}
      <Tabs value={examType} onValueChange={(value) => setExamType(value as "master" | "transfer")}>
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="master">碩士班</TabsTrigger>
          <TabsTrigger value="transfer">轉學考</TabsTrigger>
        </TabsList>

        <TabsContent value={examType} className="mt-6">
          {/* 學校列表 */}
          {isLoading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i}>
                  <CardHeader>
                    <Skeleton className="h-6 w-3/4" />
                    <Skeleton className="h-4 w-full mt-2" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-10 w-full" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : schools && schools.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {schools.map((school) => (
                <Card key={school.id} className="hover:shadow-lg transition-shadow">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <BookOpen className="h-5 w-5 text-primary" />
                      {school.schoolName}
                    </CardTitle>
                    <CardDescription className="line-clamp-2">
                      {school.displayMethod || "點擊下方按鈕前往考古題網站"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button
                      className="w-full"
                      onClick={() => window.open(school.websiteUrl, "_blank")}
                    >
                      <ExternalLink className="h-4 w-4 mr-2" />
                      前往考古題網站
                    </Button>
                    {school.notes && (
                      <p className="text-xs text-muted-foreground mt-2">{school.notes}</p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>找不到符合條件的學校</p>
                <p className="text-sm mt-2">請嘗試其他搜尋關鍵字</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* 使用說明 */}
      <Card className="bg-muted/50">
        <CardHeader>
          <CardTitle className="text-lg">使用說明</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>1. 選擇考試類型（碩士班或轉學考）</p>
          <p>2. 使用搜尋欄快速找到目標學校</p>
          <p>3. 點擊「前往考古題網站」按鈕，系統會在新分頁中打開該校的考古題網站</p>
          <p>4. 每個學校的考古題網站結構不同，請參考「網頁呈現方式」說明進行瀏覽</p>
        </CardContent>
      </Card>
    </div>
  );
}
