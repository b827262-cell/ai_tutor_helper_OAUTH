import React, { useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { compressImage } from "@/lib/compressImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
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
import { toast } from "sonner";
import {
  BookOpen,
  Upload,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Settings,
  Eye,
  EyeOff,
  Link,
  CheckCircle,
  XCircle,
  Loader2,
  FileText,
  FileJson,
  Lock,
  Unlock,
  GripVertical,
  Scissors,
  Sparkles,
  ChevronDown,
  MessageSquare,
  BookOpenCheck,
  Pencil,
  FolderOpen,
  Tag,
  Palette,
  Languages,
  ArrowUp,
  ArrowDown,
  Zap,
  Camera,
  X,
  Search,
  MapPin,
  Eraser,
  ArrowUpDown,
  Copy,
} from "lucide-react";
import { stripOptionPrefix } from "@/lib/stripOptionPrefix";
import {
  getCleanSmartBookCategoryName,
  SMART_BOOK_CATEGORY_ICON_SRC,
} from "@/lib/smartBookCategoryDisplay";
import ImageEditDialog from "@/components/ImageEditDialog";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

import { BookSettingsDialog, UploadBookDialog, MergePdfsDialog } from "./AdminSmartBooksDialogs";
import { BookEditor } from "./AdminSmartBooksBookEditor";

function renderSmartBookCategoryIcon(className = "h-7 w-7 rounded-md object-contain") {
  return <img src={SMART_BOOK_CATEGORY_ICON_SRC} alt="" className={className} />;
}

function BatchUploadDialog({ open, onClose, onAutoProcessStarted }: { open: boolean; onClose: () => void; onAutoProcessStarted?: () => void }) {
  const utils = trpc.useUtils();
  const { data: categories } = trpc.smartBookAdmin.listCategories.useQuery();
    const [files, setFiles] = useState<Array<{ file: File; title: string; id: string }>>([]);
  const [categoryId, setCategoryId] = useState<string>('none');
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState<Array<{ fileName: string; success: boolean; error?: string }> | null>(null);
  const [autoProcess, setAutoProcess] = useState(true);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('mixed');
  const batchUpload = trpc.smartBookAdmin.batchUpload.useMutation({
    onSuccess: (data) => {
      utils.smartBookAdmin.list.invalidate();
      setResults(data.results);
      setUploading(false);
      if (autoProcess && data.successCount > 0) {
        onAutoProcessStarted?.(); // 通知主元件開始輪詢
        toast.success(`批次上傳完成！共 ${data.successCount} 本書本正在全自動處理中 🚀 書本卡片即時顯示進度`);
      } else if (data.failCount === 0) {
        toast.success(`批次上傳完成！共 ${data.successCount} 本書本建立中`);
      } else {
        toast.warning(`完成 ${data.successCount} 本，${data.failCount} 本失敗`);
      }
    },
    onError: (err) => { toast.error('上傳失敗：' + err.message); setUploading(false); },
  });
  const handleClose = () => {
    setFiles([]);
    setCategoryId('none');
    setResults(null);
    setUploading(false);
    onClose();
  };

  // 檔名轉書名：去除副檔名、特殊字元、多餘空白
  const fileNameToTitle = (name: string) => {
    return name
      .replace(/\.(pdf|docx?|PDF|DOCX?)$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
  };

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList) return;
    const newFiles = Array.from(fileList)
      .filter(f => /\.(pdf|docx?)$/i.test(f.name))
      .map(f => ({ file: f, title: fileNameToTitle(f.name), id: Math.random().toString(36).slice(2) }));
    setFiles(prev => [...prev, ...newFiles]);
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);
    try {
      const filePayloads = await Promise.all(files.map(async ({ file, title }) => {
        const buf = await file.arrayBuffer();
        const base64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
        return { pdfBase64: base64, fileName: file.name, title };
      }));
      const catId = categoryId !== 'none' ? parseInt(categoryId) : null;
      batchUpload.mutate({ files: filePayloads, categoryId: catId, autoProcess, difficulty });
    } catch (err: any) {
      toast.error('轉換失敗：' + err.message);
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-blue-500" />
            批次上傳書本
          </DialogTitle>
        </DialogHeader>

        {results ? (
          // 上傳結果
          <div className="flex-1 overflow-y-auto space-y-2 py-2">
            {autoProcess && results.some(r => r.success) && (
              <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 mb-2">
                <span className="text-base">⚡</span>
                <div>
                  <p className="text-sm font-medium text-indigo-700">全自動一條龍處理中...</p>
                  <p className="text-xs text-indigo-500">後台正在自動提取文字、偵測章節、整理重點、生成選擇題，請稍候。可關閉此視窗，在書本卡片上查看進度。</p>
                </div>
              </div>
            )}
            <p className="text-sm text-gray-500 mb-3">
              共 {results.filter(r => r.success).length} 本建立成功，{results.filter(r => !r.success).length} 本失敗
            </p>
            {results.map((r, i) => (
              <div key={i} className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm ${
                r.success ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
              }`}>
                {r.success
                  ? <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
                  : <XCircle className="w-4 h-4 text-red-500 shrink-0" />}
                <span className="flex-1 truncate">{r.fileName}</span>
                {r.error && <span className="text-red-500 text-xs">{r.error}</span>}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            {/* 全自動一條龍開關 */}
            <div className="flex items-center gap-3 bg-gradient-to-r from-indigo-50 to-purple-50 rounded-xl px-4 py-3 border border-indigo-200">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-base">⚡</span>
                  <span className="text-sm font-semibold text-indigo-700">全自動一條龍模式</span>
                  <span className="text-xs bg-indigo-100 text-indigo-600 px-2 py-0.5 rounded-full">推薦</span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">上傳後自動：提取文字 → 偵測章節 → 拆節 → 整理重點/考點/例子 → 生成選擇題</p>
              </div>
              <button
                onClick={() => setAutoProcess(v => !v)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  autoProcess ? 'bg-indigo-600' : 'bg-gray-300'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  autoProcess ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </button>
            </div>
            {/* 難度設定（全自動模式才顯示） */}
            {autoProcess && (
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium text-gray-700 shrink-0">出題難度</label>
                <div className="flex gap-2">
                  {(['easy', 'medium', 'hard', 'mixed'] as const).map(d => (
                    <button
                      key={d}
                      onClick={() => setDifficulty(d)}
                      className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                        difficulty === d
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-gray-600 border-gray-300 hover:border-indigo-400'
                      }`}
                    >
                      {{ easy: '簡單', medium: '中等', hard: '困難', mixed: '混合' }[d]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {/* 分類選擇 */}
            <div className="flex items-center gap-3">
              <label className="text-sm font-medium text-gray-700 shrink-0">統一分類</label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="選擇分類（可不選）" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">不設定分類</SelectItem>
                  {categories?.map(cat => (
                  <SelectItem key={cat.id} value={String(cat.id)}>
                      {getCleanSmartBookCategoryName(cat)}
                  </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* 檔案托放區 */}
            <div
              className="border-2 border-dashed border-blue-300 rounded-xl p-6 text-center cursor-pointer hover:bg-blue-50 transition-colors"
              onClick={() => document.getElementById('batch-upload-input')?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); handleFilesAdded(e.dataTransfer.files); }}
            >
              <Upload className="w-8 h-8 mx-auto mb-2 text-blue-400" />
              <p className="text-sm text-blue-600 font-medium">點擊或拖曳多個檔案</p>
              <p className="text-xs text-gray-400 mt-1">支援 .pdf / .doc / .docx，可一次選多個</p>
              <input
                id="batch-upload-input"
                type="file"
                accept=".pdf,.doc,.docx"
                multiple
                className="hidden"
                onChange={(e) => handleFilesAdded(e.target.files)}
              />
            </div>

            {/* 檔案列表 */}
            {files.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-gray-700">已選擇 {files.length} 個檔案</p>
                  <button
                    className="text-xs text-red-500 hover:underline"
                    onClick={() => setFiles([])}
                  >全部清除</button>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {files.map((item) => (
                    <div key={item.id} className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2 border">
                      <FileText className="w-4 h-4 text-gray-400 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <input
                          className="w-full text-sm bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-400 focus:outline-none py-0.5 truncate"
                          value={item.title}
                          onChange={(e) => setFiles(prev => prev.map(f => f.id === item.id ? { ...f, title: e.target.value } : f))}
                          placeholder="書名"
                        />
                        <p className="text-xs text-gray-400 truncate">{item.file.name}</p>
                      </div>
                      <button
                        className="text-gray-400 hover:text-red-500 shrink-0"
                        onClick={() => setFiles(prev => prev.filter(f => f.id !== item.id))}
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="border-t pt-3">
          {results ? (
            <Button onClick={handleClose}>關閉</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={handleClose} disabled={uploading}>取消</Button>
              <Button
                onClick={handleUpload}
                disabled={files.length === 0 || uploading}
              >
                {uploading
                  ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />{autoProcess ? `全自動處理中（${files.length} 本）...` : `上傳中（${files.length} 本）...`}</>
                  : <><Upload className="w-4 h-4 mr-1" />{autoProcess ? `⚡ 全自動一條龍（${files.length} 本）` : `開始上傳（${files.length} 本）`}</>}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 主頁面 =====
// ===== 分類管理對話框 =====
function CategoryManagerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data: categories, isLoading } = trpc.smartBookAdmin.listCategories.useQuery();
  const createCategory = trpc.smartBookAdmin.createCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); toast.success('分類已建立'); setNewName(''); setNewColor('#6366f1'); setNewIcon('📚'); },
    onError: (e) => toast.error('建立失敗：' + e.message),
  });
  const updateCategory = trpc.smartBookAdmin.updateCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); toast.success('分類已更新'); setEditingId(null); },
    onError: (e) => toast.error('更新失敗：' + e.message),
  });
  const reorderMutation = trpc.smartBookAdmin.reorderCategories.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); },
    onError: (e) => toast.error('排序失敗：' + e.message),
  });
  const moveCategory = (idx: number, dir: -1 | 1) => {
    if (!categories) return;
    const sorted = [...categories].filter(c => !(c as any).parentId).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const newSorted = [...sorted];
    [newSorted[idx], newSorted[targetIdx]] = [newSorted[targetIdx], newSorted[idx]];
    const orders = newSorted.map((cat, i) => ({ id: cat.id, sortOrder: i * 10 }));
    reorderMutation.mutate({ orders });
  };
  const setSortOrder = (catId: number, val: number) => {
    reorderMutation.mutate({ orders: [{ id: catId, sortOrder: val }] });
  };
  const deleteCategory = trpc.smartBookAdmin.deleteCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); toast.success('分類已刪除'); },
    onError: (e) => toast.error('刪除失敗：' + e.message),
  });
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#6366f1');
  const [newIcon, setNewIcon] = useState('📚');
  const [newParentId, setNewParentId] = useState<number | null>(null);
  const [newIsHandoutRoot, setNewIsHandoutRoot] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editIcon, setEditIcon] = useState('');
  const [editIsHandoutRoot, setEditIsHandoutRoot] = useState(false);
  const PRESET_COLORS = ['#6366f1','#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899','#14b8a6','#f97316','#6b7280'];
  const PRESET_ICONS = ['📚','📖','📝','🎓','💡','🔬','📐','🌍','💻','🎨','📊','🏙️','⚗️','🧮','📜'];

  const sortedCats = [...(categories ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  // 頂層分類（parentId 為 null）
  const rootCats = sortedCats.filter(c => !(c as any).parentId);
  // 子分類（parentId 非 null）
  const subCats = sortedCats.filter(c => (c as any).parentId != null);
  // 講義頂層分類
  const handoutRoots = rootCats.filter(c => (c as any).isHandoutRoot === 1);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><FolderOpen className="w-5 h-5 text-indigo-500" />書本分類管理</DialogTitle></DialogHeader>
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {isLoading ? <div className="text-center py-4"><Loader2 className="w-5 h-5 animate-spin mx-auto" /></div> : (
            <>
              {rootCats.map((cat, idx) => (
                <div key={cat.id}>
                  {/* 頂層分類 */}
                  <div className={`flex items-center gap-2 p-2 rounded-lg border ${ (cat as any).isHandoutRoot === 1 ? 'border-purple-200 bg-purple-50' : 'border-gray-200' }`}>
                    {editingId === cat.id ? (
                      <>
                        <input value={editIcon} onChange={e => setEditIcon(e.target.value)} className="w-10 text-center border rounded p-1" />
                        <Input value={editName} onChange={e => setEditName(e.target.value)} className="flex-1 h-8 text-sm" />
                        <input type="color" value={editColor} onChange={e => setEditColor(e.target.value)} className="w-8 h-8 rounded cursor-pointer" />
                        <label className="flex items-center gap-1 text-xs text-purple-600 cursor-pointer whitespace-nowrap">
                          <input type="checkbox" checked={editIsHandoutRoot} onChange={e => setEditIsHandoutRoot(e.target.checked)} className="w-3 h-3" />
                          講義入口
                        </label>
                        <Button size="sm" className="h-7 text-xs" onClick={() => updateCategory.mutate({ id: cat.id, name: editName, color: editColor, icon: editIcon, isHandoutRoot: editIsHandoutRoot ? 1 : 0 })} disabled={updateCategory.isPending}>儲存</Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingId(null)}>取消</Button>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-col gap-0.5">
                          <button onClick={() => moveCategory(idx, -1)} disabled={idx === 0} className="text-gray-400 hover:text-gray-700 disabled:opacity-20 leading-none text-xs">▲</button>
                          <button onClick={() => moveCategory(idx, 1)} disabled={idx === rootCats.length - 1} className="text-gray-400 hover:text-gray-700 disabled:opacity-20 leading-none text-xs">▼</button>
                        </div>
                        <input
                          type="number"
                          defaultValue={cat.sortOrder ?? idx * 10}
                          onBlur={e => setSortOrder(cat.id, Number(e.target.value))}
                          className="w-12 text-center border rounded text-xs py-0.5"
                          title="排序數字（越小越前面）"
                        />
                        <span className="flex h-8 w-8 items-center justify-center">{renderSmartBookCategoryIcon("h-6 w-6 rounded-md object-contain")}</span>
                        <span className="flex-1 font-medium text-sm">{getCleanSmartBookCategoryName(cat)}</span>
                        {(cat as any).isHandoutRoot === 1 && <span className="text-xs text-purple-500 bg-purple-100 px-1.5 py-0.5 rounded-full">📋 講義入口</span>}
                        <div className="w-4 h-4 rounded-full border" style={{ backgroundColor: cat.color }} />
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingId(cat.id); setEditName(getCleanSmartBookCategoryName(cat)); setEditColor(cat.color); setEditIcon(cat?.icon ?? ""); setEditIsHandoutRoot((cat as any).isHandoutRoot === 1); }}><Pencil className="w-3 h-3" /></Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-red-500" onClick={() => deleteCategory.mutate({ id: cat.id })} disabled={deleteCategory.isPending}><Trash2 className="w-3 h-3" /></Button>
                      </>
                    )}
                  </div>
                  {/* 子分類（屬於此頂層） */}
                  {subCats.filter(s => (s as any).parentId === cat.id).map(sub => (
                    <div key={sub.id} className="flex items-center gap-2 p-2 rounded-lg border border-dashed border-gray-200 ml-6 mt-1">
                      {editingId === sub.id ? (
                        <>
                          <input value={editIcon} onChange={e => setEditIcon(e.target.value)} className="w-10 text-center border rounded p-1" />
                          <Input value={editName} onChange={e => setEditName(e.target.value)} className="flex-1 h-8 text-sm" />
                          <input type="color" value={editColor} onChange={e => setEditColor(e.target.value)} className="w-8 h-8 rounded cursor-pointer" />
                          <Button size="sm" className="h-7 text-xs" onClick={() => updateCategory.mutate({ id: sub.id, name: editName, color: editColor, icon: editIcon })} disabled={updateCategory.isPending}>儲存</Button>
                          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingId(null)}>取消</Button>
                        </>
                      ) : (
                        <>
                          <span className="flex h-6 w-6 items-center justify-center">{renderSmartBookCategoryIcon("h-5 w-5 rounded-md object-contain")}</span>
                          <span className="flex-1 text-sm text-gray-700">{getCleanSmartBookCategoryName(sub)}</span>
                          <div className="w-3 h-3 rounded-full border" style={{ backgroundColor: sub.color }} />
                          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingId(sub.id); setEditName(getCleanSmartBookCategoryName(sub)); setEditColor(sub.color); setEditIcon(sub?.icon ?? ""); }}><Pencil className="w-3 h-3" /></Button>
                          <Button size="sm" variant="ghost" className="h-7 text-xs text-red-500" onClick={() => deleteCategory.mutate({ id: sub.id })} disabled={deleteCategory.isPending}><Trash2 className="w-3 h-3" /></Button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              ))}
              {(!categories || categories.length === 0) && <p className="text-sm text-gray-400 text-center py-2">尚無分類，請新增</p>}
            </>
          )}
        </div>
        <div className="border-t pt-4 space-y-3">
          <p className="text-sm font-medium">新增分類</p>
          <div className="flex gap-2">
            <input value={newIcon} onChange={e => setNewIcon(e.target.value)} placeholder="圖示" className="w-12 text-center border rounded p-1 text-lg" />
            <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="分類名稱（如：刑法講義）" className="flex-1" />
            <input type="color" value={newColor} onChange={e => setNewColor(e.target.value)} className="w-10 h-10 rounded cursor-pointer border" title="選擇顏色" />
          </div>
          {/* 子分類選擇：選擇父分類（講義頂層） */}
          {handoutRoots.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-600 whitespace-nowrap">屬於：</label>
              <select
                value={newParentId ?? ''}
                onChange={e => setNewParentId(e.target.value ? Number(e.target.value) : null)}
                className="flex-1 border rounded px-2 py-1 text-sm"
              >
                <option value="">頂層分類（不屬於任何分類）</option>
                {handoutRoots.map(r => (
                  <option key={r.id} value={r.id}>{getCleanSmartBookCategoryName(r)}（講義專區子分類）</option>
                ))}
              </select>
            </div>
          )}
          {/* 講義入口標記（只有頂層分類才能勾選） */}
          {!newParentId && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={newIsHandoutRoot} onChange={e => setNewIsHandoutRoot(e.target.checked)} className="w-4 h-4" />
              <span className="text-purple-600">📋 設為講義專區入口（書架頁面會顯示講義專區入口卡片）</span>
            </label>
          )}
          <div className="flex gap-1 flex-wrap">
            {PRESET_ICONS.map(ic => <button key={ic} onClick={() => setNewIcon(ic)} className={`text-lg p-1 rounded hover:bg-gray-100 ${newIcon === ic ? 'bg-indigo-100 ring-1 ring-indigo-400' : ''}`}>{ic}</button>)}
          </div>
          <div className="flex gap-1 flex-wrap">
            {PRESET_COLORS.map(c => <button key={c} onClick={() => setNewColor(c)} className={`w-6 h-6 rounded-full border-2 ${newColor === c ? 'border-gray-800 scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} />)}
          </div>
          <Button className="w-full" onClick={() => createCategory.mutate({ name: newName, color: newColor, icon: newIcon, parentId: newParentId, isHandoutRoot: newIsHandoutRoot ? 1 : 0 })} disabled={!newName.trim() || createCategory.isPending}>
            <Plus className="w-4 h-4 mr-1" />{newParentId ? '建立子分類' : '建立分類'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminSmartBooks() {
  const utils = trpc.useUtils();
  // 支援從備課頁返回時自動開啟 BookEditor
  const [location] = typeof window !== 'undefined' ? [window.location.href] : [''];
  const _urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const _editBookIdFromUrl = parseInt(_urlParams.get('editBookId') || '0') || null;
  // 支援從 URL path /admin/smart-books/:bookId 自動開啟書本設定
  const _pathBookId = typeof window !== 'undefined' ? (() => {
    const m = window.location.pathname.match(/^\/admin\/smart-books\/(\d+)$/);
    return m ? parseInt(m[1]) : null;
  })() : null;
  const [isAutoProcessing, setIsAutoProcessing] = useState(false);
  // 生成狀態確認對話框
  const [genStatusDialog, setGenStatusDialog] = useState<{ open: boolean; bookIds: number[]; mode: 'single' | 'batch' } | null>(null);
  const [genStages, setGenStages] = useState<{ rawText: boolean; markdown: boolean; pageCache: boolean; qa: boolean; quiz: boolean }>({ rawText: false, markdown: false, pageCache: false, qa: true, quiz: true });
  const [genMode, setGenMode] = useState<'fill' | 'force'>('fill');
  const [genStatusBookId, setGenStatusBookId] = useState<number | null>(null);
  const { data: genStatusData, isLoading: genStatusLoading } = trpc.smartBookAdmin.getBookGenerationStatus.useQuery(
    { bookId: genStatusBookId! },
    { enabled: !!genStatusBookId && !!genStatusDialog?.open }
  );
  const { data: books, isLoading, refetch } = trpc.smartBookAdmin.list.useQuery(undefined, {
    refetchInterval: (query) => {
      // 如果有書本在處理中，或剛觸發一條龍，每 3 秒刷新一次
      if (isAutoProcessing) return 3000;
      const data = query.state.data;
      const hasProcessing = Array.isArray(data) && data.some((b: any) =>
        b.processingStatus === "processing" || b.processingStatus === "pending" || b.hasSplitting ||
        (b.batchQaProgress && typeof b.batchQaProgress === 'object' && b.batchQaProgress.status === 'running')
      );
      if (!hasProcessing && isAutoProcessing) setIsAutoProcessing(false);
      return hasProcessing ? 3000 : false;
    },
  });
  // 將書本列表共享給 BookSettingsDialog 使用（關聯書本選擇器）
  useEffect(() => { if (books) (window as any).__adminBooksList = books; }, [books]);
  const deleteBook = trpc.smartBookAdmin.delete.useMutation({
    onSuccess: () => {
      utils.smartBookAdmin.list.invalidate();
      toast.success("書本已刪除");
    },
  });
  const togglePublicMutation = trpc.smartBookAdmin.update.useMutation({
    onSuccess: (_data, variables) => {
      utils.smartBookAdmin.list.invalidate();
      toast.success(variables.isPublic ? "書本已公開，學生可見" : "書本已關閉，學生不可見");
    },
    onError: (err) => toast.error("切換失敗：" + err.message),
  });
  const reprocessBook = trpc.smartBookAdmin.reprocess.useMutation({
    onSuccess: () => {
      toast.success("已重新處理，請稍後重新整理");
      setTimeout(() => refetch(), 5000);
    },
    onError: (err) => toast.error("重新處理失敗：" + err.message),
  });

  const resetAllProgressMutation = trpc.lessonPointsAdmin.resetMyProgress.useMutation({
    onSuccess: (data: any) => {
      toast.success(`已清空所有書本的學習進度（共 ${data.cleared} 筆），現在可重新測試學生視角！`);
    },
    onError: (e) => toast.error("清空進度失敗：" + e.message),
  });
  const [showUpload, setShowUpload] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  const [showBatchUpload, setShowBatchUpload] = useState(false);
  // _pathBookId 優先（從 /admin/smart-books/:bookId 路由進入），其次是 URL query param
  const [editingBookId, setEditingBookId] = useState<number | null>(_pathBookId ?? _editBookIdFromUrl);
  const [settingsBook, setSettingsBook] = useState<any>(null);
  const [settingsBookId, setSettingsBookId] = useState<number | null>(null);
  // 書本設定對話框開關（必須在 useEffect 之前宣告，避免 temporal dead zone）
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  // 當 books 列表更新時，同步更新 settingsBook（但對話框開著時不覆蓋，避免覆蓋已儲存的設定）
  useEffect(() => {
    if (settingsBookId && books && !isSettingsOpen) {
      const updated = books.find(b => b.id === settingsBookId);
      if (updated) setSettingsBook(updated);
    }
  }, [books, settingsBookId, isSettingsOpen]);
  // 注：_pathBookId 已經透過 useState 初始化 editingBookId，不需要額外 useEffect
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [filterCategoryId, setFilterCategoryId] = useState<number | 'all' | 'uncategorized'>('all');
  const [setCategoryBookId, setSetCategoryBookId] = useState<number | null>(null);
  const [convertConfirmId, setConvertConfirmId] = useState<number | null>(null);
  const convertToTraditional = trpc.convertChinese.convertBookToTraditional.useMutation({
    onSuccess: (result) => {
      utils.smartBookAdmin.list.invalidate();
      toast.success(`簡轉繁完成！共轉換 ${result.chaptersConverted} 個章節`);
      setConvertConfirmId(null);
    },
    onError: (err) => {
      toast.error('簡轉繁失敗：' + err.message);
      setConvertConfirmId(null);
    },
  });
  const { data: categories } = trpc.smartBookAdmin.listCategories.useQuery();
  const batchAutoProcess = trpc.smartBookAdmin.batchAutoProcess.useMutation({
    onSuccess: (data) => {
      setIsAutoProcessing(true); // 立即開始輪詢，讓進度即時顯示
      utils.smartBookAdmin.list.invalidate();
      toast.success(`已啟動 ${data.successCount} 本書本的全自動一條龍處理 ⚡，書本卡片即時顯示進度`);
    },
    onError: (err) => toast.error('啟動失敗：' + err.message),
  });
  const cancelAutoFull = trpc.smartBookAdmin.cancelAutoFull.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.warning('已發送停止信號，任務將在當前章節完成後停止');
        utils.smartBookAdmin.list.invalidate();
      } else {
        toast.error(data.message);
      }
    },
    onError: (err) => toast.error('停止失敗：' + err.message),
  });
  const setBookCategory = trpc.smartBookAdmin.setBookCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.list.invalidate(); toast.success('分類已設定'); setSetCategoryBookId(null); },
    onError: (e) => toast.error('設定分類失敗：' + e.message),
  });

  // 書本排序模式
  const [isSortMode, setIsSortMode] = useState(false);
  const [sortedBookIds, setSortedBookIds] = useState<number[]>([]);
  const [dragSortIdx, setDragSortIdx] = useState<number | null>(null);
  const reorderBooksMutation = trpc.smartBookAdmin.reorderBooks.useMutation({
    onSuccess: () => { utils.smartBookAdmin.list.invalidate(); toast.success('排序已儲存'); setIsSortMode(false); },
    onError: (e) => toast.error('排序失敗：' + e.message),
  });

  // 如果在編輯模式，顯示分割畫面
  if (editingBookId) {
    return <BookEditor bookId={editingBookId} onBack={() => {
      setEditingBookId(null);
      // 如果是從 /admin/smart-books/:bookId 路由進入，返回時導向書本列表
      if (_pathBookId) {
        window.history.pushState({}, '', '/admin/smart-books');
      }
    }} />;
  }

  const statusColor = (status: string) => {
    switch (status) {
      case "ready": return "bg-green-100 text-green-700";
      case "processing": return "bg-blue-100 text-blue-700";
      case "failed": return "bg-red-100 text-red-700";
      default: return "bg-gray-100 text-gray-600";
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case "ready": return "✓ 就緒";
      case "processing": return "⟳ 處理中";
      case "failed": return "✗ 失敗";
      default: return "等待";
    }
  };

  // 分類筛選邏輯
  // 取得某分類及其所有子分類的 id 集合
  const getCategoryAndSubIds = (catId: number): Set<number> => {
    const ids = new Set<number>([catId]);
    categories?.forEach(c => { if ((c as any).parentId === catId) ids.add(c.id); });
    return ids;
  };
  const filteredBooks = books?.filter(book => {
    if (filterCategoryId === 'all') return true;
    if (filterCategoryId === 'uncategorized') return !(book as any).categoryId;
    const ids = getCategoryAndSubIds(filterCategoryId as number);
    return ids.has((book as any).categoryId);
  })?.sort((a, b) => ((a as any).sortOrder ?? 0) - ((b as any).sortOrder ?? 0));

  // 排序模式下的書本順序
  const sortDisplayBooks = isSortMode && sortedBookIds.length > 0
    ? sortedBookIds.map(id => filteredBooks?.find(b => b.id === id)).filter(Boolean) as typeof filteredBooks
    : filteredBooks;

  const handleSortDragStart = (e: React.DragEvent, idx: number) => {
    e.dataTransfer.setData('text/plain', String(idx));
    setDragSortIdx(idx);
  };
  const handleSortDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (dragSortIdx === null || dragSortIdx === idx) return;
    setSortedBookIds(prev => {
      const next = [...prev];
      const [moved] = next.splice(dragSortIdx, 1);
      next.splice(idx, 0, moved);
      setDragSortIdx(idx);
      return next;
    });
  };
  const handleSortDragEnd = () => setDragSortIdx(null);
  const handleEnterSortMode = () => {
    setSortedBookIds((filteredBooks ?? []).map(b => b.id));
    setIsSortMode(true);
  };
  const handleSaveSort = () => {
    const orders = sortedBookIds.map((id, i) => ({ id, sortOrder: i }));
    reorderBooksMutation.mutate({ orders });
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* 頁面標題 */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BookOpen className="w-7 h-7 text-blue-600" />
            智能書本管理
          </h1>
          <p className="text-gray-500 text-sm mt-1">上傳書本 PDF，AI 自動解析章節，提供學生引導式學習</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setShowCategoryManager(true)}>
            <FolderOpen className="w-4 h-4 mr-1" />
            分類管理
          </Button>
          {/* 合併多 PDF 按鈕（隱藏）
          <Button variant="outline" onClick={() => setShowMerge(true)}>
            <Plus className="w-4 h-4 mr-1" />
            合併多 PDF
          </Button>
          */}
          <Button variant="outline" onClick={() => setShowBatchUpload(true)}>
            <Upload className="w-4 h-4 mr-1" />
            批次上傳
          </Button>
          {/* 批次全自動按鈕（隱藏）*/}
          <Button onClick={() => setShowUpload(true)}>
            <Plus className="w-4 h-4 mr-1" />
            上傳書本
          </Button>
        </div>
      </div>

      {/* 分類筛選 Tab */}
      <div className="flex gap-2 mb-4 flex-wrap">
        <button
          onClick={() => setFilterCategoryId('all')}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
            filterCategoryId === 'all' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          全部（{books?.length || 0}）
        </button>
        {categories?.map(cat => (
          <button
            key={cat.id}
            onClick={() => setFilterCategoryId(cat.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1 ${
              filterCategoryId === cat.id ? 'text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
            style={filterCategoryId === cat.id ? { backgroundColor: cat.color } : {}}
          >
            <span className="inline-flex items-center justify-center">{renderSmartBookCategoryIcon("h-5 w-5 rounded-md object-contain")}</span>
            <span>{getCleanSmartBookCategoryName(cat)}（{books?.filter(b => getCategoryAndSubIds(cat.id).has((b as any).categoryId)).length || 0}）</span>
          </button>
        ))}
        <button
          onClick={() => setFilterCategoryId('uncategorized')}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
            filterCategoryId === 'uncategorized' ? 'bg-gray-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          未分類（{books?.filter(b => !(b as any).categoryId).length || 0}）
        </button>
      </div>

      {/* 排序模式工具列 */}
      {!isSortMode && filterCategoryId !== 'all' && (filteredBooks?.length ?? 0) > 1 && (
        <div className="flex justify-end mb-3">
          <Button variant="outline" size="sm" onClick={handleEnterSortMode}>
            <span className="mr-1">↕️</span>調整書本順序
          </Button>
        </div>
      )}
      {isSortMode && (
        <div className="flex items-center justify-between mb-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2">
          <span className="text-sm text-amber-700">拖拉書本卡片調整順序</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsSortMode(false)}>取消</Button>
            <Button size="sm" onClick={handleSaveSort} disabled={reorderBooksMutation.isPending}>
              {reorderBooksMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : '儲存順序'}
            </Button>
          </div>
        </div>
      )}

      {/* 書本列表 */}
      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : filteredBooks?.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="text-lg">{filterCategoryId === 'all' ? '尚未上傳任何書本' : '此分類尚無書本'}</p>
          <p className="text-sm mt-1">點擊右上角「上傳書本」開始</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(isSortMode ? sortDisplayBooks : filteredBooks)?.map((book, sortIdx) => (
            <div
              key={book.id}
              className={`bg-white border rounded-xl overflow-hidden shadow-sm transition-shadow ${isSortMode ? 'cursor-grab hover:shadow-lg border-amber-300' : 'hover:shadow-md'} ${dragSortIdx === sortIdx ? 'opacity-50' : ''}`}
              draggable={isSortMode}
              onDragStart={isSortMode ? (e) => handleSortDragStart(e, sortIdx) : undefined}
              onDragOver={isSortMode ? (e) => handleSortDragOver(e, sortIdx) : undefined}
              onDragEnd={isSortMode ? handleSortDragEnd : undefined}
            >
              {/* 封面 */}
              <div className="bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center relative" style={{ minHeight: '160px' }}>
                {book.coverImageUrl ? (
                  <img src={book.coverImageUrl} alt={book.title} className="w-full object-contain" style={{ maxHeight: '240px' }} />
                ) : (
                  <BookOpen className="w-16 h-16 text-blue-300" />
                )}
                {/* 狀態徽章 */}
                <div className={`absolute top-2 right-2 text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(book.processingStatus)}`}>
                  {statusLabel(book.processingStatus)}
                </div>
                {/* 公開/私有 快速開關 */}
                <div
                  className="absolute top-2 left-2"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePublicMutation.mutate({ id: book.id, isPublic: !book.isPublic });
                  }}
                  title={book.isPublic ? '點擊關閉（學生不可見）' : '點擊公開（學生可見）'}
                >
                  {togglePublicMutation.isPending && (togglePublicMutation.variables as any)?.id === book.id ? (
                    <Badge className="bg-gray-400 text-white text-xs cursor-wait gap-1">
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />處理中
                    </Badge>
                  ) : book.isPublic ? (
                    <Badge className="bg-green-500 text-white text-xs cursor-pointer hover:bg-green-600 transition-colors">公開 ●</Badge>
                  ) : (
                    <Badge variant="secondary" className="text-xs cursor-pointer hover:bg-gray-300 transition-colors">未公開 ○</Badge>
                  )}
                </div>
              </div>

                {/* 書本資訊 */}
              <div className="p-4">
                {/* 分類標籤 */}
                {(() => {
                  const cat = categories?.find(c => c.id === (book as any).categoryId);
                  return cat ? (
                    <div className="flex items-center gap-1 mb-2">
                      <span className="text-xs px-2 py-0.5 rounded-full text-white flex items-center gap-1" style={{ backgroundColor: cat.color }}>
                        <span className="inline-flex items-center justify-center">{renderSmartBookCategoryIcon("h-4 w-4 rounded-md object-contain")}</span>
                        <span>{getCleanSmartBookCategoryName(cat)}</span>
                      </span>
                    </div>
                  ) : null;
                })()}
                <h3 className="font-semibold text-sm line-clamp-2 mb-1">{book.title}</h3>
                {book.author
                  ? <p className="text-xs text-blue-600 font-medium mb-2">✍ {book.author} 老師</p>
                  : <p className="text-xs text-red-500 mb-2">⚠ 作者未填，AI 可能亂答</p>
                }
                <div className="flex items-center gap-3 text-xs text-gray-400 mb-3">
                  {book.processingStatus === 'failed' ? (
                    <span className="text-red-500 font-medium">✗ 處理失敗</span>
                  ) : (
                    <span>{book.totalPages || "?"} 頁</span>
                  )}

                </div>
                {book.processingStatus === "processing" && book.processingStep && (
                  <div className="flex items-center gap-2 mb-3">
                    <p className="text-xs text-blue-600 truncate flex-1">{book.processingStep}</p>
                    <button
                      className="text-xs text-red-500 hover:text-red-700 border border-red-200 hover:bg-red-50 rounded px-1.5 py-0.5 shrink-0"
                      title="強制停止正在執行的 Job"
                      onClick={async (e) => {
                        e.stopPropagation();
                        try {
                          await fetch('/api/trpc/smartBookAdmin.forceReady', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ json: { id: book.id } }),
                          });
                          utils.smartBookAdmin.list.invalidate();
                          toast.warning('已強制停止，Job 將在下一批次前中止');
                        } catch (err) {
                          toast.error('停止失敗');
                        }
                      }}
                    >⏹ 停止</button>
                  </div>
                )}
                {/* 全自動處理進度顯示 */}
                {(() => {
                  const prog = (book as any).batchQaProgress;
                  if (!prog || typeof prog !== 'object') return null;
                  if (prog.type !== 'auto_full') return null;
                  if (prog.status === 'error') {
                    return (
                      <div className="flex items-center gap-1.5 text-xs text-red-600 mb-3 bg-red-50 rounded-lg px-2 py-1.5">
                        <span className="shrink-0">⚠</span>
                        <span className="truncate">{prog.errorMessage || '生成任務中斷，請重新觸發'}</span>
                      </div>
                    );
                  }
                  if (prog.status === 'cancelled') {
                    return (
                      <div className="flex items-center gap-1.5 text-xs text-orange-600 mb-3 bg-orange-50 rounded-lg px-2 py-1.5">
                        <span className="shrink-0">⏹</span>
                        <span className="truncate">已停止（已完成 {prog.current}/{prog.total} 章節）</span>
                      </div>
                    );
                  }
                  if (prog.status !== 'running') return null;
                  const phaseLabel: Record<string, string> = {
                    extracting: '提取文字中',
                    detecting: '偵測章節中',
                    processing: '生成內容中',
                  };
                  return (
                    <div className="flex items-center gap-1.5 text-xs text-blue-600 mb-3 bg-blue-50 rounded-lg px-2 py-1.5">
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                      <span className="truncate flex-1">⚡ {phaseLabel[prog.phase] || '全自動處理中'}—{prog.currentStep}</span>
                      {prog.total > 0 && <span className="shrink-0 text-gray-400">{prog.current}/{prog.total}</span>}
                      <button
                        onClick={() => cancelAutoFull.mutate({ bookId: book.id }, {
                          onSuccess: () => { toast.warning('已發送停止信號'); utils.smartBookAdmin.list.invalidate(); }
                        })}
                        disabled={cancelAutoFull.isPending}
                        className="shrink-0 ml-1 px-1.5 py-0.5 bg-red-100 text-red-600 rounded text-xs hover:bg-red-200"
                      >
                        {cancelAutoFull.isPending ? '...' : '⏹ 停止'}
                      </button>
                    </div>
                  );
                })()}
                {(book as any).hasSplitting && (
                  <div className="flex items-center gap-1.5 text-xs text-purple-600 mb-3 bg-purple-50 rounded-lg px-2 py-1.5">
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    <span>AI 拆分章節中，請稍候...</span>
                  </div>
                )}
                {/* 永久統計：完成後顯示耗時 */}
                {(() => {
                  const stats = (book as any).processingStats as { totalSecs?: number; counts?: { chapters?: number; qa?: number; quiz?: number }; completedAt?: number } | null;
                  if (!stats || !stats.totalSecs) return null;
                  const mins = Math.floor(stats.totalSecs / 60);
                  const secs = stats.totalSecs % 60;
                  const timeStr = mins > 0 ? `${mins} 分 ${secs} 秒` : `${secs} 秒`;
                  return (
                    <div className="text-xs text-gray-400 mb-2 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>⏱ 耗時 {timeStr}</span>
                      {stats.counts?.chapters ? <span>📚 {stats.counts.chapters} 章</span> : null}
                      {stats.counts?.qa ? <span>💡 {stats.counts.qa} 知識點</span> : null}
                      {stats.counts?.quiz ? <span>📝 {stats.counts.quiz} 章選擇題</span> : null}
                    </div>
                  );
                })()}

                {/* 操作按鈕 */}
                <div className="flex gap-2 flex-wrap">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    title="設定分類"
                    onClick={() => setSetCategoryBookId(book.id)}
                  >
                    <Tag className="w-3.5 h-3.5" />
                  </Button>
                  {book.processingStatus === 'failed' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 text-xs text-amber-600 border-amber-200 hover:bg-amber-50"
                      onClick={() => reprocessBook.mutate({ id: book.id })}
                      disabled={reprocessBook.isPending}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1 ${reprocessBook.isPending ? 'animate-spin' : ''}`} />
                      重新處理
                    </Button>
                  )}
                  {/* 全自動一條龍按鈕：就緒且沒有在跑時顯示 */}
                  {book.processingStatus === 'ready' && (() => {
                    const prog = (book as any).batchQaProgress;
                    const isRunning = prog && typeof prog === 'object' && prog.status === 'running';
                    const isDone = prog && typeof prog === 'object' && prog.status === 'done';
                    if (isRunning) return null;
                    return (
                      <Button
                        variant="outline"
                        size="sm"
                        className={`text-xs ${isDone ? 'text-green-600 border-green-300 hover:bg-green-50' : 'text-indigo-600 border-indigo-300 hover:bg-indigo-50'}`}
                        title="全自動一條龍：拆節+知識點+選擇題"
                        onClick={() => {
                          setGenStatusBookId(book.id);
                          setGenStages({ qa: true, quiz: true });
                          setGenMode('fill');
                          setGenStatusDialog({ open: true, bookIds: [book.id], mode: 'single' });
                        }}
                        disabled={batchAutoProcess.isPending}
                      >
                        {isDone ? <CheckCircle className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
                      </Button>
                    );
                  })()}
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 text-xs"
                    onClick={() => setEditingBookId(book.id)}
                  >
                    <Edit2 className="w-3.5 h-3.5 mr-1" />
                    編輯章節
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => { setSettingsBook(book); setSettingsBookId(book.id); setIsSettingsOpen(true); }}
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs text-orange-500 hover:text-orange-600 border-orange-200 hover:bg-orange-50"
                    title="簡體轉繁體"
                    onClick={() => setConvertConfirmId(book.id)}
                  >
                    <Languages className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs text-red-500 hover:text-red-600"
                    onClick={() => setDeleteConfirmId(book.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 上傳對話框 */}
      <UploadBookDialog open={showUpload} onClose={() => setShowUpload(false)} />
      <MergePdfsDialog open={showMerge} onClose={() => setShowMerge(false)} />
      <BatchUploadDialog open={showBatchUpload} onClose={() => setShowBatchUpload(false)} onAutoProcessStarted={() => setIsAutoProcessing(true)} />

      {/* 分類管理對話框 */}
      <CategoryManagerDialog open={showCategoryManager} onClose={() => setShowCategoryManager(false)} />

      {/* 設定書本分類對話框 */}
      <Dialog open={!!setCategoryBookId} onOpenChange={() => setSetCategoryBookId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Tag className="w-5 h-5 text-indigo-500" />設定書本分類</DialogTitle></DialogHeader>
          <div className="space-y-1">
            <button
              onClick={() => setBookCategory.mutate({ bookId: setCategoryBookId!, categoryId: null })}
              className={`w-full text-left px-3 py-2 rounded-lg border text-sm hover:bg-gray-50 ${
                !books?.find(b => b.id === setCategoryBookId)?.categoryId ? 'border-indigo-400 bg-indigo-50' : ''
              }`}
            >
              📂 未分類
            </button>
            {(() => {
              const sortedCatList = [...(categories ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
              const rootList = sortedCatList.filter(c => !(c as any).parentId);
              const subList = sortedCatList.filter(c => (c as any).parentId != null);
              const currentCatId = books?.find(b => b.id === setCategoryBookId)?.categoryId;
              return rootList.map(cat => (
                <div key={cat.id}>
                  <button
                    onClick={() => setBookCategory.mutate({ bookId: setCategoryBookId!, categoryId: cat.id })}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-sm hover:bg-gray-50 flex items-center gap-2 ${
                      currentCatId === cat.id ? 'border-indigo-400 bg-indigo-50' : ''
                    }`}
                  >
                    <span className="inline-flex items-center justify-center">{renderSmartBookCategoryIcon("h-5 w-5 rounded-md object-contain")}</span>
                    <span className="font-medium">{getCleanSmartBookCategoryName(cat)}</span>
                    {(cat as any).isHandoutRoot === 1 && <span className="text-xs text-purple-400">📋講義</span>}
                    <div className="w-3 h-3 rounded-full ml-auto" style={{ backgroundColor: cat.color }} />
                  </button>
                  {/* 子分類 */}
                  {subList.filter(s => (s as any).parentId === cat.id).map(sub => (
                    <button
                      key={sub.id}
                      onClick={() => setBookCategory.mutate({ bookId: setCategoryBookId!, categoryId: sub.id })}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-sm hover:bg-gray-50 flex items-center gap-2 ml-4 mt-0.5 ${
                        currentCatId === sub.id ? 'border-indigo-400 bg-indigo-50' : 'border-dashed'
                      }`}
                    >
                      <span className="text-xs">↳</span>
                      <span className="inline-flex items-center justify-center">{renderSmartBookCategoryIcon("h-4 w-4 rounded-md object-contain")}</span>
                      <span>{getCleanSmartBookCategoryName(sub)}</span>
                      <div className="w-3 h-3 rounded-full ml-auto" style={{ backgroundColor: sub.color }} />
                    </button>
                  ))}
                </div>
              ));
            })()}
            {(!categories || categories.length === 0) && (
              <p className="text-sm text-gray-400 text-center py-4">尚無分類，請先建立分類</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 設定對話框 */}
      {settingsBook && (
        <BookSettingsDialog
          book={settingsBook}
          open={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          onSaved={(updatedBook) => setSettingsBook(updatedBook)}
        />
      )}

      {/* 簡繁轉換確認 */}
      <AlertDialog open={!!convertConfirmId} onOpenChange={() => setConvertConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Languages className="w-5 h-5 text-orange-500" />
              確認簡體轉繁體
            </AlertDialogTitle>
            <AlertDialogDescription>
              將書本標題、描述、全文及所有章節內容從簡體中文轉換為繁體中文（台灣用語）。
              <br />
              <strong className="text-orange-600">此操作不可逆，轉換後無法還原為簡體。</strong>
              <br />
              內容較多時可能需要數秒，請耐心等待。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-orange-500 hover:bg-orange-600"
              onClick={() => {
                if (convertConfirmId) convertToTraditional.mutate({ bookId: convertConfirmId });
              }}
              disabled={convertToTraditional.isPending}
            >
              {convertToTraditional.isPending ? (
                <><Loader2 className="w-4 h-4 mr-1 animate-spin" />轉換中...</>
              ) : '確認轉換'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 一條龍生成狀態確認對話框 */}
      <Dialog open={!!genStatusDialog?.open} onOpenChange={(open) => { if (!open) { setGenStatusDialog(null); setGenStatusBookId(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-indigo-500" />
              全自動一條龍生成確認
            </DialogTitle>
            <DialogDescription>
              {genStatusDialog?.mode === 'batch'
                ? `共 ${genStatusDialog.bookIds.length} 本書本，請確認生成設定`
                : '請確認生成設定'}
            </DialogDescription>
          </DialogHeader>

          {/* 生成狀態摘要 */}
          {genStatusLoading ? (
            <div className="flex items-center justify-center py-6 text-gray-500">
              <Loader2 className="w-5 h-5 animate-spin mr-2" />載入狀態中...
            </div>
          ) : genStatusData ? (
            <div className="bg-gray-50 rounded-lg p-4 space-y-2 text-sm">
              <div className="font-medium text-gray-700 mb-2">📊 目前完成狀況</div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white rounded-md p-3 border">
                  <div className="text-xs text-gray-500 mb-1">📝 知識點生成</div>
                  <div className="flex items-center gap-2">
                    <span className="text-green-600 font-semibold">{(genStatusData as any).qaDone}</span>
                    <span className="text-gray-400">/</span>
                    <span className="text-gray-600">{(genStatusData as any).total} 章</span>
                    {(genStatusData as any).qaDone === (genStatusData as any).total && (
                      <CheckCircle className="w-4 h-4 text-green-500" />
                    )}
                  </div>
                  {(genStatusData as any).qaRemaining > 0 && (
                    <div className="text-xs text-orange-500 mt-1">尚有 {(genStatusData as any).qaRemaining} 章未完成</div>
                  )}
                </div>
                <div className="bg-white rounded-md p-3 border">
                  <div className="text-xs text-gray-500 mb-1">🎯 選擇題生成</div>
                  <div className="flex items-center gap-2">
                    <span className="text-green-600 font-semibold">{(genStatusData as any).quizDone}</span>
                    <span className="text-gray-400">/</span>
                    <span className="text-gray-600">{(genStatusData as any).total} 章</span>
                    {(genStatusData as any).quizDone === (genStatusData as any).total && (
                      <CheckCircle className="w-4 h-4 text-green-500" />
                    )}
                  </div>
                  {(genStatusData as any).quizRemaining > 0 && (
                    <div className="text-xs text-orange-500 mt-1">尚有 {(genStatusData as any).quizRemaining} 章未完成</div>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* 生成階段選擇 */}
          <div className="space-y-3">
            <div className="font-medium text-sm text-gray-700">✅ 選擇要生成的階段</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.rawText}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, rawText: !!v }))}
                />
                <span className="text-sm">📄 一鍵提取原文</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.markdown}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, markdown: !!v }))}
                />
                <span className="text-sm">📚 一鍵建庫（Markdown）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.pageCache}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, pageCache: !!v }))}
                />
                <span className="text-sm">⚡ 頁面快取（重點/考點/用例）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.qa}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, qa: !!v }))}
                />
                <span className="text-sm">📝 知識點（Q&A）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.quiz}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, quiz: !!v }))}
                />
                <span className="text-sm">🎯 選擇題</span>
              </label>
            </div>
          </div>

          {/* 生成模式選擇 */}
          <div className="space-y-3">
            <div className="font-medium text-sm text-gray-700">⚙️ 生成模式</div>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setGenMode('fill')}
                className={`p-3 rounded-lg border-2 text-left transition-colors ${
                  genMode === 'fill' ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">🔄 補齊模式</div>
                <div className="text-xs text-gray-500 mt-1">跳過已完成的章節，只補未完成的</div>
              </button>
              <button
                onClick={() => setGenMode('force')}
                className={`p-3 rounded-lg border-2 text-left transition-colors ${
                  genMode === 'force' ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">🔁 強制重生成</div>
                <div className="text-xs text-gray-500 mt-1">清除舊資料，全部重新生成</div>
              </button>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setGenStatusDialog(null); setGenStatusBookId(null); }}>取消</Button>
            <Button
              disabled={!genStages.rawText && !genStages.markdown && !genStages.pageCache && !genStages.qa && !genStages.quiz}
              className="bg-indigo-600 hover:bg-indigo-700"
              onClick={() => {
                if (!genStatusDialog) return;
                setIsAutoProcessing(true);
                batchAutoProcess.mutate({
                  bookIds: genStatusDialog.bookIds,
                  difficulty: 'mixed',
                  mode: genMode,
                  stages: (Object.entries(genStages) as [string, boolean][]).filter(([, v]) => v).map(([k]) => k) as ('rawText' | 'markdown' | 'pageCache' | 'qa' | 'quiz')[],
                });
                setGenStatusDialog(null);
                setGenStatusBookId(null);
              }}
            >
              <Zap className="w-4 h-4 mr-1" />
              開始生成
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 刪除確認 */}
      <AlertDialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除</AlertDialogTitle>
            <AlertDialogDescription>
              刪除後無法復原，包含所有章節、對話記錄和學習進度。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-500 hover:bg-red-600"
              onClick={() => {
                if (deleteConfirmId) deleteBook.mutate({ id: deleteConfirmId });
                setDeleteConfirmId(null);
              }}
            >
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
