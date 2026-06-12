import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import DashboardLayout from "@/components/DashboardLayout";
import { Upload, Download, FileText, CheckCircle, XCircle, Loader2, ChevronDown, ChevronUp, Wand2, Sparkles } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

interface QaItem {
  question: string;
  answer: string;
}

interface KnowledgePoint {
  title: string;
  startTime: string;
  summary: string;
  qa: QaItem[];
}

interface SrtResult {
  startTime: string;
  filename: string;
  knowledge: KnowledgePoint[];
  correctedSrt: string;
}

interface ProgressItem {
  filename: string;
  status: "pending" | "correcting" | "analyzing" | "done" | "error";
  error?: string;
}

export default function AdminSrtAnalyzer() {
  const [files, setFiles] = useState<File[]>([]);
  const [subject, setSubject] = useState("");
  const [examType, setExamType] = useState("");
  const [enableCorrection, setEnableCorrection] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progressItems, setProgressItems] = useState<ProgressItem[]>([]);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [results, setResults] = useState<SrtResult[]>([]);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []).filter(f =>
      f.name.toLowerCase().endsWith(".srt")
    );
    if (selected.length === 0) {
      toast.error("請選擇 .srt 字幕檔");
      return;
    }
    setFiles(selected);
    setResults([]);
    setProgressItems([]);
    setCurrentProgress(0);
    setTotalCount(0);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files).filter(f =>
      f.name.toLowerCase().endsWith(".srt")
    );
    if (dropped.length === 0) {
      toast.error("請拖入 .srt 字幕檔");
      return;
    }
    setFiles(dropped);
    setResults([]);
    setProgressItems([]);
    setCurrentProgress(0);
    setTotalCount(0);
  };

  const handleAnalyze = async () => {
    if (files.length === 0) {
      toast.error("請先選擇 SRT 檔案");
      return;
    }

    setIsAnalyzing(true);
    setResults([]);
    setCurrentProgress(0);
    setProgressItems(files.map(f => ({ filename: f.name.replace(/\.srt$/i, ""), status: "pending" })));

    const formData = new FormData();
    files.forEach(f => formData.append("files", f));
    if (subject.trim()) formData.append("subject", subject.trim());
    if (examType.trim()) formData.append("examType", examType.trim());
    formData.append("enableCorrection", enableCorrection ? "1" : "0");

    const abort = new AbortController();
    abortRef.current = abort;

    try {
      const resp = await fetch("/api/srt-batch-analyze", {
        method: "POST",
        body: formData,
        credentials: "include",
        signal: abort.signal,
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: "分析失敗" }));
        throw new Error(err.error || "分析失敗");
      }

      const reader = resp.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));
            if (event.type === "start") {
              setTotalCount(event.total);
            } else if (event.type === "progress") {
              setCurrentProgress(event.current);
              setProgressItems(prev => prev.map(item =>
                item.filename === event.filename
                  ? { ...item, status: event.status, error: event.error }
                  : item
              ));
            } else if (event.type === "done") {
              setResults(event.results);
              toast.success(`分析完成！共 ${event.results.length} 個 SRT 檔案`);
            } else if (event.type === "error") {
              toast.error("分析失敗：" + event.message);
            }
          } catch {}
        }
      }
    } catch (err: any) {
      if (err.name !== "AbortError") {
        toast.error("分析失敗：" + err.message);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDownloadJson = () => {
    if (results.length === 0) return;
    // 輸出 filename, startTime, knowledge（含 qa），不含 correctedSrt
    const output = results.map(r => ({
      filename: r.filename,
      startTime: r.startTime,
      knowledge: r.knowledge,
    }));
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    // 單一 SRT 用該檔名，多個用時間戳
    const downloadName = results.length === 1
      ? `${results[0].filename.replace(/\.srt$/i, "")}.json`
      : `srt-analysis-${Date.now()}.json`;
    a.download = downloadName;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("JSON 已下載");
  };

  const handleDownloadCorrectedSrt = (result: SrtResult) => {
    if (!result.correctedSrt) {
      toast.error("無修正後字幕");
      return;
    }
    const blob = new Blob([result.correctedSrt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${result.filename.replace(/\.srt$/i, "")}_corrected.srt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("修正後 SRT 已下載");
  };

  const handleDownloadAllCorrectedSrt = () => {
    results.forEach(r => {
      if (r.correctedSrt) {
        const blob = new Blob([r.correctedSrt], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${r.filename.replace(/\.srt$/i, "")}_corrected.srt`;
        a.click();
        URL.revokeObjectURL(url);
      }
    });
    toast.success("所有修正後 SRT 已下載");
  };

  const progressPercent = totalCount > 0 ? Math.round((currentProgress / totalCount) * 100) : 0;

  const getStatusBadge = (status: ProgressItem["status"]) => {
    switch (status) {
      case "correcting": return <Badge variant="secondary" className="text-xs gap-1"><Wand2 size={10} />修正字幕中</Badge>;
      case "analyzing": return <Badge variant="secondary" className="text-xs gap-1"><Loader2 size={10} className="animate-spin" />分析知識點中</Badge>;
      default: return null;
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto py-8 px-4 space-y-6">
        {/* 標題 */}
        <div>
          <h1 className="text-2xl font-bold">SRT 批次分析</h1>
          <p className="text-muted-foreground mt-1">
            上傳多個 SRT 字幕檔，AI 分析產生知識點與問答題，可選擇開啟字幕校正功能，一鍵下載 JSON
          </p>
        </div>

        {/* 類科設定 */}
        <Card>
          <CardContent className="pt-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="subject">類科名稱 <span className="text-muted-foreground text-xs">（選填，可提升分析精準度）</span></Label>
                <Input
                  id="subject"
                  placeholder="例：行政法、民法、刑法..."
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  disabled={isAnalyzing}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="examType">考試類型 <span className="text-muted-foreground text-xs">（選填）</span></Label>
                <Input
                  id="examType"
                  placeholder="例：國家考試、司法特考..."
                  value={examType}
                  onChange={e => setExamType(e.target.value)}
                  disabled={isAnalyzing}
                />
              </div>
            </div>
            {/* 字幕校正開關 */}
            <div className="mt-4 flex items-center justify-between bg-muted/40 rounded-md px-3 py-3">
              <div className="flex items-center gap-2">
                <Wand2 size={14} className="text-muted-foreground shrink-0" />
                <div>
                  <p className="text-sm font-medium">啟用 AI 字幕校正</p>
                  <p className="text-xs text-muted-foreground">
                    {enableCorrection
                      ? "會先修正同音字、斷詞錯誤（如私法↔司法），再分析知識點。會消耗較多 token。"
                      : "關閉時直接分析，較省 token。建議法律類科開啟。"}
                  </p>
                </div>
              </div>
              <Switch
                checked={enableCorrection}
                onCheckedChange={setEnableCorrection}
                disabled={isAnalyzing}
              />
            </div>
          </CardContent>
        </Card>

        {/* 上傳區域 */}
        <Card>
          <CardContent className="pt-6">
            <div
              className="border-2 border-dashed border-border rounded-lg p-10 text-center cursor-pointer hover:border-primary transition-colors"
              onClick={() => fileInputRef.current?.click()}
              onDrop={handleDrop}
              onDragOver={e => e.preventDefault()}
            >
              <Upload className="mx-auto mb-3 text-muted-foreground" size={36} />
              <p className="text-sm text-muted-foreground">
                拖曳 SRT 檔案到此處，或點擊選擇檔案
              </p>
              <p className="text-xs text-muted-foreground mt-1">支援批次上傳多個 .srt 檔案</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".srt"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>

            {files.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-sm font-medium">已選擇 {files.length} 個檔案：</p>
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {files.map((f, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                      <FileText size={14} />
                      <span>{f.name}</span>
                      <span className="text-xs">({(f.size / 1024).toFixed(1)} KB)</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex gap-3">
              <Button
                onClick={handleAnalyze}
                disabled={files.length === 0 || isAnalyzing}
                className="flex-1"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="mr-2 animate-spin" size={16} />
                    分析中...
                  </>
                ) : (
                  <>
                    <Wand2 className="mr-2" size={16} />
                    開始 AI 修正 + 分析
                  </>
                )}
              </Button>
              {results.length > 0 && (
                <Button variant="outline" onClick={handleDownloadJson} className="gap-2">
                  <Download size={16} />
                  下載 JSON
                </Button>
              )}
              {results.length > 0 && results.some(r => r.correctedSrt) && (
                <Button variant="outline" onClick={handleDownloadAllCorrectedSrt} className="gap-2">
                  <Download size={16} />
                  下載修正 SRT
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 進度顯示 */}
        {(isAnalyzing || progressItems.length > 0) && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                分析進度 {totalCount > 0 && `（${currentProgress} / ${totalCount}）`}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {totalCount > 0 && (
                <Progress value={progressPercent} className="h-2" />
              )}
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {progressItems.map((item, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    {item.status === "pending" && (
                      <div className="w-4 h-4 rounded-full border-2 border-muted-foreground" />
                    )}
                    {(item.status === "correcting" || item.status === "analyzing") && (
                      <Loader2 size={16} className="animate-spin text-blue-500" />
                    )}
                    {item.status === "done" && (
                      <CheckCircle size={16} className="text-green-500" />
                    )}
                    {item.status === "error" && (
                      <XCircle size={16} className="text-red-500" />
                    )}
                    <span className={item.status === "error" ? "text-red-500" : ""}>
                      {item.filename}
                    </span>
                    {getStatusBadge(item.status)}
                    {item.status === "error" && item.error && (
                      <span className="text-xs text-red-400">{item.error}</span>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* 結果預覽 */}
        {results.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">分析結果預覽（{results.length} 個）</CardTitle>
                <div className="flex gap-2">
                  {results.some(r => r.correctedSrt) && (
                    <Button variant="outline" size="sm" onClick={handleDownloadAllCorrectedSrt} className="gap-2">
                      <Download size={14} />
                      修正 SRT
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={handleDownloadJson} className="gap-2">
                    <Download size={14} />
                    JSON
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {results.map((result, i) => (
                <div key={i} className="border rounded-lg overflow-hidden">
                  <button
                    className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-muted/50 transition-colors"
                    onClick={() => setExpandedIndex(expandedIndex === i ? null : i)}
                  >
                    <div className="flex items-center gap-3">
                      <Badge variant="outline" className="text-xs font-mono">{result.startTime}</Badge>
                      <span className="font-medium text-sm">{result.filename}</span>
                      <span className="text-xs text-muted-foreground">
                        {result.knowledge.length} 知識點 · {result.knowledge.reduce((acc, kp) => acc + kp.qa.length, 0)} QA
                      </span>
                      {result.correctedSrt && (
                        <Badge variant="secondary" className="text-xs gap-1">
                          <Wand2 size={10} />已修正
                        </Badge>
                      )}
                    </div>
                    {expandedIndex === i ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {expandedIndex === i && (
                    <div className="px-4 pb-4 space-y-4 border-t bg-muted/20">
                      {/* 下載修正後 SRT 按鈕 */}
                      {result.correctedSrt && (
                        <div className="pt-3">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadCorrectedSrt(result)}
                            className="gap-2 text-xs"
                          >
                            <Download size={12} />
                            下載修正後 SRT（{result.filename}_corrected.srt）
                          </Button>
                        </div>
                      )}

                      {result.knowledge.length > 0 && (
                        <div className="space-y-4">
                          {result.knowledge.map((kp, ki) => (
                            <div key={ki} className="border rounded-md p-3 bg-background">
                              {/* 知識點標題 + 時間 */}
                              <div className="flex items-center gap-2 mb-1">
                                <Badge variant="outline" className="text-xs font-mono">{kp.startTime}</Badge>
                                <span className="font-semibold text-sm">{kp.title}</span>
                              </div>
                              <p className="text-muted-foreground text-xs mb-2">{kp.summary}</p>
                              {/* 對應 QA */}
                              {kp.qa.length > 0 && (
                                <div className="mt-2 space-y-2 border-t pt-2">
                                  <p className="text-xs font-semibold text-muted-foreground uppercase">問答題</p>
                                  {kp.qa.map((q, qi) => (
                                    <div key={qi} className="text-sm">
                                      <p className="font-medium">Q{qi + 1}. {q.question}</p>
                                      <p className="text-muted-foreground text-xs mt-1">A：{q.answer}</p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
