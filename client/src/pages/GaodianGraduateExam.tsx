import { useState } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Download, FileText, Loader2, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

export default function GaodianGraduateExam() {
  const [htmlContent, setHtmlContent] = useState('');
  const [parsedExams, setParsedExams] = useState<any[]>([]);
  const [txtContent, setTxtContent] = useState('');

  const parseHtmlMutation = trpc.gaodianExam.parseGraduateHtml.useMutation({
    onSuccess: (data) => {
      setParsedExams(data.exams);
      setTxtContent(data.txtContent);
    },
  });

  const handleParse = () => {
    if (!htmlContent.trim()) {
      alert('請貼上網頁原始碼');
      return;
    }

    parseHtmlMutation.mutate({
      html: htmlContent,
      format: 'simple',
    });
  };

  const handleDownloadTxt = () => {
    if (!txtContent) {
      alert('請先解析 HTML');
      return;
    }

    const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gaodian_graduate_exams_${new Date().getTime()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="container mx-auto py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">高點研究所考古題</h1>
        <p className="text-muted-foreground">
          從高點研究所網站複製網頁原始碼，系統將自動解析 PDF 連結並生成 IDM 下載檔案
        </p>
      </div>

      <div className="grid gap-6">
        {/* 步驟說明 */}
        <Card>
          <CardHeader>
            <CardTitle>使用說明</CardTitle>
            <CardDescription>
              按照以下步驟操作，快速批次下載研究所考古題 PDF
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal list-inside space-y-2 text-sm">
              <li>前往 <a href="https://master.get.com.tw/exam/List.aspx" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">高點研究所考古題網站</a></li>
              <li>使用網站的搜尋功能，篩選您需要的考古題（例如：114年、資訊管理）</li>
              <li>在網頁上按右鍵 → 選擇「檢視網頁原始碼」（或按 Ctrl+U）</li>
              <li>全選（Ctrl+A）並複製（Ctrl+C）所有原始碼</li>
              <li>貼上到下方的文字框中，點擊「解析 HTML」按鈕</li>
              <li>下載生成的 TXT 檔案，使用 IDM 批次下載所有 PDF</li>
            </ol>
          </CardContent>
        </Card>

        {/* HTML 輸入區 */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>貼上網頁原始碼</CardTitle>
                <CardDescription>
                  從高點研究所網站複製的 HTML 內容
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleParse}
                  disabled={parseHtmlMutation.isPending || !htmlContent.trim()}
                >
                  {parseHtmlMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  <FileText className="mr-2 h-4 w-4" />
                  解析 HTML
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setHtmlContent('');
                    setParsedExams([]);
                    setTxtContent('');
                  }}
                >
                  清除
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              placeholder="在此貼上網頁原始碼..."
              value={htmlContent}
              onChange={(e) => setHtmlContent(e.target.value)}
              className="min-h-[120px] font-mono text-sm"
            />

            {parseHtmlMutation.isError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  解析失敗：{parseHtmlMutation.error.message}
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* 解析結果 */}
        {parsedExams.length > 0 && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>解析結果</CardTitle>
                  <CardDescription>
                    找到 {parsedExams.length} 個 PDF 檔案
                  </CardDescription>
                </div>
                <Button onClick={handleDownloadTxt}>
                  <Download className="mr-2 h-4 w-4" />
                  下載 TXT（供 IDM 使用）
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[50px]">#</TableHead>
                      <TableHead>學校</TableHead>
                      <TableHead>系所</TableHead>
                      <TableHead>考試科目</TableHead>
                      <TableHead className="w-[100px]">年度</TableHead>
                      <TableHead className="w-[100px]">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsedExams.map((exam, index) => (
                      <TableRow key={index}>
                        <TableCell className="font-medium">{index + 1}</TableCell>
                        <TableCell>{exam.schoolName || '-'}</TableCell>
                        <TableCell>{exam.departmentName || '-'}</TableCell>
                        <TableCell>{exam.subjectName || exam.title}</TableCell>
                        <TableCell>{exam.year ? `${exam.year}年` : '-'}</TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => window.open(exam.pdfUrl, '_blank')}
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
