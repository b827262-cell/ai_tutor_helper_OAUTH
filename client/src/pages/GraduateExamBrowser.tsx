import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Download, Search, BookOpen, GraduationCap, Star, CheckCircle2, XCircle, Loader2, Edit } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { toast as showToast } from "sonner";
import { AdminNavbar } from "@/components/AdminNavbar";

// 生成合法的檔名
function generateSafeFilename(title: string, schoolName?: string): string {
  // 移除特殊字元（保留中文、英文、數字、連字號、底線、空格）
  let filename = title.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\-_ ]/g, '');
  
  // 移除多餘的空格
  filename = filename.replace(/\s+/g, ' ').trim();
  
  // 限制長度（最多 100 字元）
  if (filename.length > 100) {
    filename = filename.substring(0, 100);
  }
  
  // 如果檔名為空，使用學校名稱
  if (!filename && schoolName) {
    filename = schoolName;
  }
  
  // 如果仍然為空，使用預設名稱
  if (!filename) {
    filename = '未命名';
  }
  
  // 確保有 .pdf 副檔名
  if (!filename.toLowerCase().endsWith('.pdf')) {
    filename += '.pdf';
  }
  
  return filename;
}

type PdfLink = {
  title: string;
  url: string;
  validationStatus?: 'idle' | 'checking' | 'valid' | 'invalid';
  validationError?: string;
};

export default function GraduateExamBrowser() {
  const [examType, setExamType] = useState<'master' | 'transfer'>('master');
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [selectedSchool, setSelectedSchool] = useState<any>(null);
  const [pdfLinks, setPdfLinks] = useState<PdfLink[]>([]);
  const [showLinksDialog, setShowLinksDialog] = useState(false);

  // 獲取學校列表
  const { data: rawSchools, isLoading } = trpc.graduateExam.getSchools.useQuery({
    examType,
    searchKeyword: searchKeyword || undefined,
  });

  // 獲取統計資訊
  const { data: stats } = trpc.graduateExam.getStats.useQuery();

  // 獲取收藏列表
  const { data: favorites } = trpc.graduateExam.getFavorites.useQuery();

  // tRPC utils（必須在所有 mutation 之前定義）
  const utils = trpc.useUtils();

  // 將收藏的學校置頂
  const schools = useMemo(() => {
    if (!rawSchools || !favorites) return rawSchools;

    const favoriteIds = new Set(favorites.map((fav) => fav.schoolId));
    const favoriteSchools = rawSchools.filter((school) => favoriteIds.has(school.id));
    const otherSchools = rawSchools.filter((school) => !favoriteIds.has(school.id));

    return [...favoriteSchools, ...otherSchools];
  }, [rawSchools, favorites]);

  // 收藏/取消收藏
  const addFavoriteMutation = trpc.graduateExam.addFavorite.useMutation({
    onSuccess: () => {
      utils.graduateExam.getFavorites.invalidate();
      showToast.success('已添加到收藏');
    },
    onError: () => {
      showToast.error('收藏失敗');
    },
  });

  const removeFavoriteMutation = trpc.graduateExam.removeFavorite.useMutation({
    onSuccess: () => {
      utils.graduateExam.getFavorites.invalidate();
      showToast.success('已取消收藏');
    },
    onError: () => {
      showToast.error('取消收藏失敗');
    },
  });

  // 檢查是否已收藏
  const isFavorite = (schoolId: number) => {
    return favorites?.some((fav) => fav.schoolId === schoolId) || false;
  };

  // 爬取 PDF 連結 mutation
  const fetchPdfLinksMutation = trpc.graduateExam.fetchPdfLinks.useMutation();

  // 切換收藏狀態
  const toggleFavorite = (schoolId: number) => {
    if (isFavorite(schoolId)) {
      removeFavoriteMutation.mutate({ schoolId });
    } else {
      addFavoriteMutation.mutate({ schoolId });
    }
  };

  const handleSearch = () => {
    setSearchKeyword(searchInput);
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setSearchKeyword("");
  };

  // 批次下載所有學校
  const batchDownloadMutation = trpc.graduateExam.batchFetchAllSchools.useMutation();

  const handleBatchDownloadAll = async () => {
    try {
      showToast.info(`正在爬取所有學校的 PDF 連結，請稍候...（預計需要 5-10 分鐘）`);

      // 調用 API 批次爬取
      const result = await batchDownloadMutation.mutateAsync({
        examType: examType,
      });

      // 生成合併的 TXT 檔案內容（aria2 格式：URL + 換行 + out=檔名 + 空行）
      const txtContent = [
        `# 研究所考古題 PDF 連結合集（${examType === 'master' ? '碩士班' : '轉學考'}）`,
        `# 總共：${result.totalSchools} 所學校`,
        `# 爬取時間：${new Date().toLocaleString('zh-TW')}`,
        `# 使用方法：`,
        `#   1. 在 FDM 中點選「新增下載」→「輸入 URL 或選擇 Torrent 檔案」→「Browse...」`,
        `#   2. 選擇此 TXT 檔案，FDM 會自動讀取所有 URL 並使用建議的檔名`,
        `#   3. 或者使用 aria2 下載器：aria2c -i 此檔案路徑.txt`,
        '',
        ...result.results.flatMap((school) => {
          if (!school.success || school.links.length === 0) {
            return [
              `# ${school.schoolName}：爬取失敗（${school.error || '未知錯誤'}）`,
              '',
            ];
          }
          return [
            `# ${school.schoolName}（${school.total} 個檔案）`,
            ...school.links.flatMap((link) => {
              const filename = generateSafeFilename(link.title, school.schoolName);
              return [
                link.url,
                `out=${filename}`,
                '', // 空行分隔
              ];
            }),
          ];
        }),
      ].join('\n');

      // 創建 Blob 並下載
      const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `研究所考古題連結合集_${examType === 'master' ? '碩士班' : '轉學考'}_${new Date().toISOString().split('T')[0]}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const successCount = result.results.filter(r => r.success).length;
      const totalLinks = result.results.reduce((sum, r) => sum + r.total, 0);
      showToast.success(`已下載！成功爬取 ${successCount}/${result.totalSchools} 所學校，共 ${totalLinks} 個 PDF 連結`);
    } catch (error) {
      console.error('批次下載失敗:', error);
      showToast.error("批次下載失敗，請稍後再試");
    }
  };

  // 驗證單個 PDF 網址
  const validatePdfUrl = async (url: string): Promise<{ valid: boolean; error?: string }> => {
    try {
      const response = await fetch(url, { method: 'HEAD', mode: 'no-cors' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: '無法訪問此網址' };
    }
  };

  // 驗證所有 PDF 網址
  const handleValidateUrls = async () => {
    showToast.info('正在驗證 PDF 網址...');

    // 更新所有連結狀態為 checking
    setPdfLinks(prev => prev.map(link => ({ ...link, validationStatus: 'checking' as const })));

    // 批次驗證
    const results = await Promise.all(
      pdfLinks.map(async (link, index) => {
        const result = await validatePdfUrl(link.url);
        return { index, ...result };
      })
    );

    // 更新驗證結果
    setPdfLinks(prev => prev.map((link, index) => {
      const result = results[index];
      return {
        ...link,
        validationStatus: result.valid ? 'valid' as const : 'invalid' as const,
        validationError: result.error,
      };
    }));

    const validCount = results.filter(r => r.valid).length;
    const invalidCount = results.length - validCount;

    if (invalidCount === 0) {
      showToast.success(`所有 ${validCount} 個網址都有效`);
    } else {
      showToast.warning(`驗證完成：${validCount} 個有效，${invalidCount} 個無效`);
    }
  };

  // 更新 PDF 網址
  const handleUpdatePdfUrl = (index: number, newUrl: string) => {
    setPdfLinks(prev => prev.map((link, i) => 
      i === index ? { ...link, url: newUrl, validationStatus: 'idle' as const } : link
    ));
  };

  // 下載 TXT 檔案
  const handleDownloadTxt = () => {
    if (!selectedSchool) return;

    // 生成 TXT 檔案內容（aria2 格式：URL + 換行 + out=檔名 + 空行）
    const txtContent = [
      `# ${selectedSchool.schoolName} 考古題 PDF 連結`,
      `# 總共：${pdfLinks.length} 個檔案`,
      `# 爬取時間：${new Date().toLocaleString('zh-TW')}`,
      `# 來源網址：${selectedSchool.websiteUrl}`,
      `# 使用方法：`,
      `#   1. 在 FDM 中點選「新增下載」→「輸入 URL 或選擇 Torrent 檔案」→「Browse...」`,
      `#   2. 選擇此 TXT 檔案，FDM 會自動讀取所有 URL 並使用建議的檔名`,
      `#   3. 或者使用 aria2 下載器：aria2c -i 此檔案路徑.txt`,
      '',
      ...pdfLinks.flatMap((link) => {
        const filename = generateSafeFilename(link.title, selectedSchool.schoolName);
        return [
          link.url,
          `out=${filename}`,
          '', // 空行分隔
        ];
      }),
    ].join('\n');

    // 創建 Blob 並下載
    const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedSchool.schoolName}_考古題連結_${new Date().toISOString().split('T')[0]}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast.success(`已下載 ${pdfLinks.length} 個 PDF 連結`);
    setShowLinksDialog(false);
  };

  const handleDownloadLinks = async (school: any) => {
    try {
      showToast.info(`正在從 ${school.schoolName} 網站爬取 PDF 連結，請稍候...`);

      // 調用 API 爬取連結
      const result = await fetchPdfLinksMutation.mutateAsync({
        url: school.websiteUrl,
        schoolName: school.schoolName,
      });

      if (!result.success || result.links.length === 0) {
        showToast.error(result.error || "未找到 PDF 連結");
        return;
      }

      // 設置選中的學校和 PDF 連結
      setSelectedSchool(school);
      setPdfLinks(result.links.map((link: { title: string; url: string }) => ({
        ...link,
        validationStatus: 'idle' as const,
      })));
      setShowLinksDialog(true);

      showToast.success(`已找到 ${result.total} 個 PDF 連結`);
    } catch (error) {
      console.error('爬取 PDF 連結失敗:', error);
      const errorMessage = error instanceof Error ? error.message : '未知錯誤';
      showToast.error(`爬取失敗：${errorMessage}`);
    }
  };

  return (
    <>
      <AdminNavbar />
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

      {/* 批次下載按鈕 */}
      <div className="flex justify-end">
        <Button
          variant="outline"
          onClick={handleBatchDownloadAll}
          disabled={batchDownloadMutation.isPending}
        >
          <Download className="mr-2 h-4 w-4" />
          {batchDownloadMutation.isPending ? '正在爬取...' : '批次下載所有學校'}
        </Button>
      </div>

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
                    <CardTitle className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <BookOpen className="h-5 w-5 text-primary" />
                        <a
                          href={school.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-primary hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {school.schoolName}
                        </a>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(school.id);
                        }}
                        className="h-8 w-8 p-0"
                      >
                        <Star
                          className={`h-5 w-5 ${
                            isFavorite(school.id)
                              ? 'fill-yellow-400 text-yellow-400'
                              : 'text-muted-foreground'
                          }`}
                        />
                      </Button>
                    </CardTitle>
                    <CardDescription className="line-clamp-2">
                      {school.displayMethod || "點擊下方按鈕下載 PDF 連結列表"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button
                      className="w-full"
                      onClick={() => handleDownloadLinks(school)}
                    >
                      <Download className="h-4 w-4 mr-2" />
                      下載連結 TXT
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
          <p>3. 點擊「下載連結 TXT」按鈕，系統會自動爬取該校網站的所有 PDF 連結</p>
          <p>4. 下載完成後，會得到一個 TXT 檔案，包含所有考古題 PDF 的連結列表</p>
        </CardContent>
      </Card>

      {/* PDF 連結編輯和驗證對話框 */}
      <Dialog open={showLinksDialog} onOpenChange={setShowLinksDialog}>
        <DialogContent className="max-w-6xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedSchool?.schoolName} - PDF 連結列表</DialogTitle>
            <DialogDescription>
              共 {pdfLinks.length} 個 PDF 檔案。您可以編輯網址、驗證有效性，然後下載 TXT 檔案。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* 驗證按鈕 */}
            <div className="flex justify-end">
              <Button onClick={handleValidateUrls} variant="outline">
                <CheckCircle2 className="mr-2 h-4 w-4" />
                驗證所有網址
              </Button>
            </div>

            {/* PDF 連結表格 */}
            <div className="border rounded-md">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px]">#</TableHead>
                    <TableHead className="w-[200px]">標題</TableHead>
                    <TableHead>PDF 網址</TableHead>
                    <TableHead className="w-[80px]">狀態</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pdfLinks.map((link, index) => (
                    <TableRow key={index}>
                      <TableCell>{index + 1}</TableCell>
                      <TableCell className="font-medium">
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-primary hover:underline"
                        >
                          {link.title}
                        </a>
                      </TableCell>
                      <TableCell>
                  <Input
                    value={link.url}
                    onChange={(e) => handleUpdatePdfUrl(index, e.target.value)}
                    className="w-full min-w-0"
                  />
                      </TableCell>
                      <TableCell>
                        {link.validationStatus === 'checking' && (
                          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        )}
                        {link.validationStatus === 'valid' && (
                          <CheckCircle2 className="h-5 w-5 text-green-500" />
                        )}
                        {link.validationStatus === 'invalid' && (
                          <div className="flex items-center gap-1">
                            <XCircle className="h-5 w-5 text-red-500" />
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLinksDialog(false)}>
              取消
            </Button>
            <Button onClick={handleDownloadTxt}>
              <Download className="mr-2 h-4 w-4" />
              下載 TXT 檔案
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
}
