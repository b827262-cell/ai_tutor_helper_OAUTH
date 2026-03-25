import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Plus,
  Trash2,
  Edit2,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Video,
  FileText,
  GripVertical,
  Eye,
  EyeOff,
  Clock,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Upload,
} from "lucide-react";

type View = "courses" | "units" | "unit-detail";

function secToTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function AdminVideoCourse() {
  const [view, setView] = useState<View>("courses");
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);

  // ---- 課程列表 ----
  const { data: courses, refetch: refetchCourses } = trpc.videoCourseAdmin.listCourses.useQuery();
  const createCourse = trpc.videoCourseAdmin.createCourse.useMutation({
    onSuccess: () => { refetchCourses(); setShowCourseDialog(false); toast({ title: "課程已建立" }); },
    onError: (e) => toast({ title: "建立失敗", description: e.message, variant: "destructive" }),
  });
  const updateCourse = trpc.videoCourseAdmin.updateCourse.useMutation({
    onSuccess: () => { refetchCourses(); setShowCourseDialog(false); toast({ title: "已更新" }); },
  });
  const deleteCourse = trpc.videoCourseAdmin.deleteCourse.useMutation({
    onSuccess: () => { refetchCourses(); toast({ title: "課程已刪除" }); },
  });

  const [showCourseDialog, setShowCourseDialog] = useState(false);
  const [editingCourse, setEditingCourse] = useState<{ id?: number; title: string; description: string } | null>(null);
  const [deleteCourseId, setDeleteCourseId] = useState<number | null>(null);

  // ---- 單元列表 ----
  const { data: units, refetch: refetchUnits } = trpc.videoCourseAdmin.listUnits.useQuery(
    { courseId: selectedCourseId! },
    { enabled: !!selectedCourseId }
  );
  const createUnit = trpc.videoCourseAdmin.createUnit.useMutation({
    onSuccess: () => { refetchUnits(); setShowUnitDialog(false); toast({ title: "單元已建立" }); },
    onError: (e) => toast({ title: "建立失敗", description: e.message, variant: "destructive" }),
  });
  const updateUnit = trpc.videoCourseAdmin.updateUnit.useMutation({
    onSuccess: () => { refetchUnits(); setShowUnitDialog(false); toast({ title: "已更新" }); },
  });
  const deleteUnit = trpc.videoCourseAdmin.deleteUnit.useMutation({
    onSuccess: () => { refetchUnits(); toast({ title: "單元已刪除" }); },
  });
  const processUnit = trpc.videoCourseAdmin.processUnit.useMutation({
    onSuccess: (data) => {
      refetchUnits();
      if (view === "unit-detail") refetchUnitDetail();
      toast({ title: `AI 處理完成！生成 ${data.pointsCount} 個知識點`, description: `單元標題：${data.title}` });
    },
    onError: (e) => toast({ title: "AI 處理失敗", description: e.message, variant: "destructive" }),
  });

  const [showUnitDialog, setShowUnitDialog] = useState(false);
  const [editingUnit, setEditingUnit] = useState<{
    id?: number;
    title: string;
    videoUrl: string;
    srtContent: string;
  } | null>(null);
  const [deleteUnitId, setDeleteUnitId] = useState<number | null>(null);
  const srtFileRef = useRef<HTMLInputElement>(null);

  // ---- 單元詳情 ----
  const { data: unitDetail, refetch: refetchUnitDetail } = trpc.videoCourseAdmin.getUnit.useQuery(
    { id: selectedUnitId! },
    { enabled: !!selectedUnitId }
  );
  const updateKP = trpc.videoCourseAdmin.updateKnowledgePoint.useMutation({
    onSuccess: () => { refetchUnitDetail(); setEditingKP(null); toast({ title: "已更新" }); },
  });
  const deleteKP = trpc.videoCourseAdmin.deleteKnowledgePoint.useMutation({
    onSuccess: () => { refetchUnitDetail(); toast({ title: "知識點已刪除" }); },
  });

  const [editingKP, setEditingKP] = useState<{
    id: number; title: string; summary: string; startSec: number; endSec: number;
  } | null>(null);

  const selectedCourse = courses?.find(c => c.id === selectedCourseId);

  // ---- 處理 SRT 上傳 ----
  const handleSrtUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result as string;
      setEditingUnit(prev => prev ? { ...prev, srtContent: content } : prev);
    };
    reader.readAsText(file, "utf-8");
  };

  // ==================== 渲染 ====================

  // 課程列表頁
  if (view === "courses") {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">智能函授管理</h1>
            <p className="text-gray-500 mt-1 text-sm">管理影音課程、上傳字幕、AI 生成知識點</p>
          </div>
          <Button onClick={() => { setEditingCourse({ title: "", description: "" }); setShowCourseDialog(true); }}>
            <Plus className="w-4 h-4 mr-2" /> 新增課程
          </Button>
        </div>

        {!courses?.length ? (
          <div className="text-center py-20 text-gray-400">
            <Video className="w-12 h-12 mx-auto mb-3 opacity-40" />
            <p>尚未建立任何課程</p>
          </div>
        ) : (
          <div className="space-y-3">
            {courses.map(course => (
              <div key={course.id} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-4 hover:shadow-sm transition-shadow">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-gray-900 truncate">{course.title}</h3>
                    <Badge variant={course.isPublished ? "default" : "secondary"}>
                      {course.isPublished ? "已發布" : "草稿"}
                    </Badge>
                  </div>
                  {course.description && <p className="text-sm text-gray-500 mt-1 truncate">{course.description}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="ghost" size="sm" onClick={() => {
                    updateCourse.mutate({ id: course.id, isPublished: course.isPublished ? 0 : 1 });
                  }}>
                    {course.isPublished ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => {
                    setEditingCourse({ id: course.id, title: course.title, description: course.description ?? "" });
                    setShowCourseDialog(true);
                  }}>
                    <Edit2 className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => setDeleteCourseId(course.id)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                  <Button size="sm" onClick={() => { setSelectedCourseId(course.id); setView("units"); }}>
                    管理單元 <ChevronRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 課程 Dialog */}
        <Dialog open={showCourseDialog} onOpenChange={setShowCourseDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingCourse?.id ? "編輯課程" : "新增課程"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">課程名稱</label>
                <Input
                  value={editingCourse?.title ?? ""}
                  onChange={e => setEditingCourse(prev => prev ? { ...prev, title: e.target.value } : prev)}
                  placeholder="例：資通安全管理 第一回"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">課程說明（選填）</label>
                <Textarea
                  value={editingCourse?.description ?? ""}
                  onChange={e => setEditingCourse(prev => prev ? { ...prev, description: e.target.value } : prev)}
                  placeholder="課程簡介..."
                  rows={3}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCourseDialog(false)}>取消</Button>
              <Button onClick={() => {
                if (!editingCourse?.title.trim()) return;
                if (editingCourse.id) {
                  updateCourse.mutate({ id: editingCourse.id, title: editingCourse.title, description: editingCourse.description });
                } else {
                  createCourse.mutate({ title: editingCourse.title, description: editingCourse.description });
                }
              }} disabled={createCourse.isPending || updateCourse.isPending}>
                {(createCourse.isPending || updateCourse.isPending) ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                儲存
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 刪除確認 */}
        <AlertDialog open={!!deleteCourseId} onOpenChange={() => setDeleteCourseId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>確認刪除課程？</AlertDialogTitle>
              <AlertDialogDescription>此操作將刪除課程及其所有單元和知識點，無法復原。</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction className="bg-red-500 hover:bg-red-600" onClick={() => {
                if (deleteCourseId) deleteCourse.mutate({ id: deleteCourseId });
                setDeleteCourseId(null);
              }}>刪除</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // 單元列表頁
  if (view === "units") {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Button variant="ghost" size="sm" onClick={() => setView("courses")}>
            <ChevronLeft className="w-4 h-4 mr-1" /> 返回課程列表
          </Button>
          <div className="h-5 w-px bg-gray-300" />
          <div className="flex-1">
            <h1 className="text-xl font-bold text-gray-900">{selectedCourse?.title}</h1>
            <p className="text-gray-500 text-sm">影音單元管理</p>
          </div>
          <Button onClick={() => {
            setEditingUnit({ title: "", videoUrl: "", srtContent: "" });
            setShowUnitDialog(true);
          }}>
            <Plus className="w-4 h-4 mr-2" /> 新增單元
          </Button>
        </div>

        {!units?.length ? (
          <div className="text-center py-20 text-gray-400">
            <FileText className="w-12 h-12 mx-auto mb-3 opacity-40" />
            <p>尚未建立任何單元</p>
            <p className="text-sm mt-1">點擊「新增單元」貼上 YouTube 連結並上傳 SRT 字幕</p>
          </div>
        ) : (
          <div className="space-y-3">
            {units.map((unit, idx) => (
              <div key={unit.id} className="bg-white rounded-xl border border-gray-200 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-50 text-blue-600 font-bold text-sm shrink-0 mt-0.5">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-gray-900">{unit.title}</h3>
                      {unit.aiStatus === "done" && <Badge className="bg-green-100 text-green-700 border-green-200"><CheckCircle2 className="w-3 h-3 mr-1" />AI 已處理</Badge>}
                      {unit.aiStatus === "processing" && <Badge className="bg-yellow-100 text-yellow-700 border-yellow-200"><Loader2 className="w-3 h-3 mr-1 animate-spin" />處理中</Badge>}
                      {unit.aiStatus === "error" && <Badge variant="destructive"><AlertCircle className="w-3 h-3 mr-1" />處理失敗</Badge>}
                      {unit.aiStatus === "pending" && unit.srtContent && <Badge variant="secondary">待 AI 處理</Badge>}
                    </div>
                    <div className="flex items-center gap-4 mt-1 text-sm text-gray-500">
                      {unit.videoUrl && <span className="flex items-center gap-1"><Video className="w-3 h-3" /> 有影片</span>}
                      {unit.srtContent && <span className="flex items-center gap-1"><FileText className="w-3 h-3" /> 有字幕</span>}
                      {unit.pointsCount > 0 && <span className="flex items-center gap-1"><BookOpen className="w-3 h-3" /> {unit.pointsCount} 個知識點</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {unit.srtContent && unit.aiStatus !== "processing" && (
                      <Button size="sm" variant="outline" className="text-purple-600 border-purple-200 hover:bg-purple-50"
                        onClick={() => processUnit.mutate({ unitId: unit.id })}
                        disabled={processUnit.isPending}>
                        {processUnit.isPending && processUnit.variables?.unitId === unit.id
                          ? <Loader2 className="w-4 h-4 animate-spin mr-1" />
                          : <Sparkles className="w-4 h-4 mr-1" />}
                        AI 一鍵處理
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => {
                      setSelectedUnitId(unit.id);
                      setView("unit-detail");
                    }}>
                      查看 <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => {
                      setEditingUnit({ id: unit.id, title: unit.title, videoUrl: unit.videoUrl ?? "", srtContent: "" });
                      setShowUnitDialog(true);
                    }}>
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600"
                      onClick={() => setDeleteUnitId(unit.id)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 單元 Dialog */}
        <Dialog open={showUnitDialog} onOpenChange={setShowUnitDialog}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingUnit?.id ? "編輯單元" : "新增單元"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">單元標題</label>
                <Input
                  value={editingUnit?.title ?? ""}
                  onChange={e => setEditingUnit(prev => prev ? { ...prev, title: e.target.value } : prev)}
                  placeholder="例：網路通訊基礎概念 — 前言"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">YouTube 影片連結</label>
                <Input
                  value={editingUnit?.videoUrl ?? ""}
                  onChange={e => setEditingUnit(prev => prev ? { ...prev, videoUrl: e.target.value } : prev)}
                  placeholder="https://youtu.be/..."
                />
                <p className="text-xs text-gray-400 mt-1">支援 YouTube 不公開連結</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">SRT 字幕檔</label>
                <div className="flex items-center gap-3">
                  <Button type="button" variant="outline" size="sm" onClick={() => srtFileRef.current?.click()}>
                    <Upload className="w-4 h-4 mr-2" /> 選擇 .srt 檔案
                  </Button>
                  {editingUnit?.srtContent && (
                    <span className="text-sm text-green-600 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> 已載入字幕
                    </span>
                  )}
                </div>
                <input ref={srtFileRef} type="file" accept=".srt" className="hidden" onChange={handleSrtUpload} />
                <p className="text-xs text-gray-400 mt-1">上傳後可使用「AI 一鍵處理」自動校正字幕並生成知識點</p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowUnitDialog(false)}>取消</Button>
              <Button onClick={() => {
                if (!editingUnit?.title.trim() || !selectedCourseId) return;
                if (editingUnit.id) {
                  const updateData: any = { id: editingUnit.id, title: editingUnit.title, videoUrl: editingUnit.videoUrl };
                  if (editingUnit.srtContent) updateData.srtContent = editingUnit.srtContent;
                  updateUnit.mutate(updateData);
                } else {
                  createUnit.mutate({
                    courseId: selectedCourseId,
                    title: editingUnit.title,
                    videoUrl: editingUnit.videoUrl || undefined,
                    srtContent: editingUnit.srtContent || undefined,
                  });
                }
              }} disabled={createUnit.isPending || updateUnit.isPending}>
                {(createUnit.isPending || updateUnit.isPending) ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                儲存
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 刪除確認 */}
        <AlertDialog open={!!deleteUnitId} onOpenChange={() => setDeleteUnitId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>確認刪除單元？</AlertDialogTitle>
              <AlertDialogDescription>此操作將刪除單元及其所有知識點，無法復原。</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction className="bg-red-500 hover:bg-red-600" onClick={() => {
                if (deleteUnitId) deleteUnit.mutate({ id: deleteUnitId });
                setDeleteUnitId(null);
              }}>刪除</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // 單元詳情頁（知識點管理）
  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={() => setView("units")}>
          <ChevronLeft className="w-4 h-4 mr-1" /> 返回單元列表
        </Button>
        <div className="h-5 w-px bg-gray-300" />
        <div className="flex-1">
          <h1 className="text-xl font-bold text-gray-900">{unitDetail?.title}</h1>
          <p className="text-gray-500 text-sm">知識點管理</p>
        </div>
        {unitDetail?.srtContent && unitDetail.aiStatus !== "processing" && (
          <Button variant="outline" className="text-purple-600 border-purple-200"
            onClick={() => processUnit.mutate({ unitId: unitDetail.id })}
            disabled={processUnit.isPending}>
            {processUnit.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Sparkles className="w-4 h-4 mr-2" />}
            重新 AI 處理
          </Button>
        )}
      </div>

      {/* 影片預覽 */}
      {unitDetail?.videoUrl && (
        <div className="mb-6 rounded-xl overflow-hidden bg-black aspect-video max-w-2xl">
          {(() => {
            const ytId = unitDetail.videoUrl.match(/(?:youtu\.be\/|youtube\.com\/watch\?v=|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/)?.[1];
            if (ytId) {
              return <iframe
                src={`https://www.youtube.com/embed/${ytId}`}
                className="w-full h-full"
                allowFullScreen
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />;
            }
            return <video src={unitDetail.videoUrl} controls className="w-full h-full" />;
          })()}
        </div>
      )}

      {/* 知識點列表 */}
      <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
        <BookOpen className="w-5 h-5 text-blue-500" />
        知識點（{unitDetail?.knowledgePoints?.length ?? 0} 個）
      </h2>

      {!unitDetail?.knowledgePoints?.length ? (
        <div className="text-center py-12 text-gray-400 bg-gray-50 rounded-xl">
          <Sparkles className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p>尚未生成知識點</p>
          <p className="text-sm mt-1">請上傳 SRT 字幕後使用「AI 一鍵處理」自動生成</p>
        </div>
      ) : (
        <div className="space-y-3">
          {unitDetail.knowledgePoints.map((kp, idx) => (
            <div key={kp.id} className="bg-white rounded-xl border border-gray-200 p-4">
              {editingKP?.id === kp.id ? (
                <div className="space-y-3">
                  <Input value={editingKP.title} onChange={e => setEditingKP(prev => prev ? { ...prev, title: e.target.value } : prev)} placeholder="知識點標題" />
                  <Textarea value={editingKP.summary} onChange={e => setEditingKP(prev => prev ? { ...prev, summary: e.target.value } : prev)} placeholder="摘要" rows={3} />
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <label className="text-xs text-gray-500 mb-1 block">開始（秒）</label>
                      <Input type="number" value={editingKP.startSec} onChange={e => setEditingKP(prev => prev ? { ...prev, startSec: parseInt(e.target.value) || 0 } : prev)} />
                    </div>
                    <div className="flex-1">
                      <label className="text-xs text-gray-500 mb-1 block">結束（秒）</label>
                      <Input type="number" value={editingKP.endSec} onChange={e => setEditingKP(prev => prev ? { ...prev, endSec: parseInt(e.target.value) || 0 } : prev)} />
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" size="sm" onClick={() => setEditingKP(null)}>取消</Button>
                    <Button size="sm" onClick={() => updateKP.mutate(editingKP)} disabled={updateKP.isPending}>儲存</Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-blue-50 text-blue-600 font-bold text-xs shrink-0 mt-0.5">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-semibold text-gray-900">{kp.title}</h4>
                    {kp.summary && <p className="text-sm text-gray-600 mt-1">{kp.summary}</p>}
                    <div className="flex items-center gap-2 mt-2 text-xs text-gray-400">
                      <Clock className="w-3 h-3" />
                      <span>{secToTime(kp.startSec)} — {secToTime(kp.endSec)}</span>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => setEditingKP({ id: kp.id, title: kp.title, summary: kp.summary ?? "", startSec: kp.startSec, endSec: kp.endSec })}>
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => deleteKP.mutate({ id: kp.id })}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 校正後字幕預覽 */}
      {unitDetail?.correctedSrt && (
        <div className="mt-6">
          <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <FileText className="w-5 h-5 text-green-500" />
            AI 校正後字幕
          </h2>
          <div className="bg-gray-50 rounded-xl p-4 max-h-60 overflow-y-auto">
            <pre className="text-xs text-gray-600 whitespace-pre-wrap font-mono">{unitDetail.correctedSrt.slice(0, 2000)}{unitDetail.correctedSrt.length > 2000 ? "\n..." : ""}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
