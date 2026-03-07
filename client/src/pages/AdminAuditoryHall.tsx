/**
 * 管理員試聽館管理頁面
 * 管理員可以新增、編輯、刪除播放清單
 * 支援上傳音檔（mp3/wav/m4a）或 SRT 字幕檔，自動生成 AI 摘要
 */
import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Plus, Edit, Trash2, Upload, Sparkles, Headphones,
  Loader2, Music, FileText, CheckCircle2, ExternalLink
} from "lucide-react";

type Playlist = {
  id: number;
  title: string;
  description?: string;
  youtube_playlist_url: string;
  youtube_playlist_id: string;
  thumbnail_url?: string;
  category?: string;
  sort_order: number;
  is_active: number;
  transcript_text?: string;
  ai_summary?: string;
  created_at: string;
};

export default function AdminAuditoryHall() {
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isTranscriptDialogOpen, setIsTranscriptDialogOpen] = useState(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 表單狀態
  const [form, setForm] = useState({
    title: "",
    description: "",
    youtubePlaylistUrl: "",
    category: "",
    thumbnailUrl: "",
    sortOrder: 0,
  });

  // 取得播放清單（管理員看全部，包含非 active）
  const { data: playlists, isLoading, refetch } = trpc.auditoryHall.listPlaylists.useQuery(undefined, {
    refetchOnWindowFocus: false,
  });

  // 新增播放清單
  const addMutation = trpc.auditoryHall.addPlaylist.useMutation({
    onSuccess: () => {
      toast.success("播放清單已新增");
      setIsAddDialogOpen(false);
      resetForm();
      refetch();
    },
    onError: (err) => toast.error(err.message || "新增失敗"),
  });

  // 更新播放清單
  const updateMutation = trpc.auditoryHall.updatePlaylist.useMutation({
    onSuccess: () => {
      toast.success("播放清單已更新");
      setIsEditDialogOpen(false);
      refetch();
    },
    onError: (err) => toast.error(err.message || "更新失敗"),
  });

  // 刪除播放清單
  const deleteMutation = trpc.auditoryHall.deletePlaylist.useMutation({
    onSuccess: () => {
      toast.success("播放清單已刪除");
      refetch();
    },
    onError: (err) => toast.error(err.message || "刪除失敗"),
  });

  // 上傳檔案到 S3
  const uploadToS3Mutation = trpc.auditoryHall.uploadFileToS3.useMutation({
    onError: (err) => toast.error(err.message || "上傳失敗"),
  });

  // 上傳字幕/音檔並生成 AI 摘要
  const uploadTranscriptMutation = trpc.auditoryHall.uploadTranscript.useMutation({
    onSuccess: (data) => {
      toast.success(`AI 摘要已生成！字幕長度：${data.transcriptLength} 字，摘要長度：${data.summaryLength} 字`);
      setIsTranscriptDialogOpen(false);
      refetch();
    },
    onError: (err) => toast.error(err.message || "生成摘要失敗"),
  });

  const resetForm = () => {
    setForm({ title: "", description: "", youtubePlaylistUrl: "", category: "", thumbnailUrl: "", sortOrder: 0 });
  };

  const handleAdd = () => {
    if (!form.title.trim()) { toast.error("請輸入標題"); return; }
    if (!form.youtubePlaylistUrl.trim()) { toast.error("請輸入 YouTube 播放清單網址"); return; }
    addMutation.mutate({
      title: form.title,
      description: form.description || undefined,
      youtubePlaylistUrl: form.youtubePlaylistUrl,
      category: form.category || undefined,
      thumbnailUrl: form.thumbnailUrl || undefined,
      sortOrder: form.sortOrder,
    });
  };

  const handleEdit = () => {
    if (!selectedPlaylist) return;
    if (!form.title.trim()) { toast.error("請輸入標題"); return; }
    updateMutation.mutate({
      id: selectedPlaylist.id,
      title: form.title,
      description: form.description || undefined,
      youtubePlaylistUrl: form.youtubePlaylistUrl || undefined,
      category: form.category || undefined,
      thumbnailUrl: form.thumbnailUrl || undefined,
      sortOrder: form.sortOrder,
    });
  };

  const handleDelete = (playlist: Playlist) => {
    if (!confirm(`確定要刪除「${playlist.title}」嗎？`)) return;
    deleteMutation.mutate({ id: playlist.id });
  };

  const openEditDialog = (playlist: Playlist) => {
    setSelectedPlaylist(playlist);
    setForm({
      title: playlist.title,
      description: playlist.description || "",
      youtubePlaylistUrl: playlist.youtube_playlist_url,
      category: playlist.category || "",
      thumbnailUrl: playlist.thumbnail_url || "",
      sortOrder: playlist.sort_order,
    });
    setIsEditDialogOpen(true);
  };

  const openTranscriptDialog = (playlist: Playlist) => {
    setSelectedPlaylist(playlist);
    setIsTranscriptDialogOpen(true);
  };

  // 處理檔案上傳（音檔或 SRT）
  const handleFileUpload = async (file: File) => {
    if (!selectedPlaylist) return;
    const isAudio = /\.(mp3|wav|m4a|ogg|webm)$/i.test(file.name);
    const isSrt = /\.srt$/i.test(file.name);
    if (!isAudio && !isSrt) {
      toast.error("請上傳音檔（mp3/wav/m4a）或 SRT 字幕檔");
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      toast.error("檔案大小不能超過 16MB");
      return;
    }
    setIsUploading(true);
    try {
      // 讀取檔案為 base64
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          resolve(result.split(",")[1]); // 去掉 data:xxx;base64, 前綴
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      // 上傳到 S3
      const { url } = await uploadToS3Mutation.mutateAsync({
        fileData: base64,
        fileName: file.name,
        mimeType: file.type || (isAudio ? "audio/mpeg" : "text/plain"),
      });
      toast.info("檔案上傳成功，正在生成 AI 摘要...");
      // 呼叫字幕分析 API
      await uploadTranscriptMutation.mutateAsync({
        playlistId: selectedPlaylist.id,
        type: isAudio ? "audio" : "srt",
        fileUrl: url,
        fileName: file.name,
      });
    } catch (err) {
      console.error(err);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="p-6 space-y-6">
      {/* 標題 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <Headphones className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold">試聽館管理</h1>
            <p className="text-sm text-muted-foreground">管理 YouTube 播放清單，上傳字幕生成 AI 摘要</p>
          </div>
        </div>
        <Button onClick={() => { resetForm(); setIsAddDialogOpen(true); }} className="gap-2">
          <Plus className="w-4 h-4" />
          新增播放清單
        </Button>
      </div>

      {/* 播放清單列表 */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : !playlists || playlists.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground border-2 border-dashed rounded-xl">
          <Headphones className="w-16 h-16 mx-auto mb-4 opacity-20" />
          <p className="text-lg font-medium mb-1">尚無播放清單</p>
          <p className="text-sm mb-4">點擊「新增播放清單」開始建立</p>
          <Button variant="outline" onClick={() => { resetForm(); setIsAddDialogOpen(true); }}>
            <Plus className="w-4 h-4 mr-2" />
            新增播放清單
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {(playlists as Playlist[]).map((playlist) => (
            <div key={playlist.id} className="bg-card border rounded-xl p-4 flex items-start gap-4">
              {/* 縮圖 */}
              <div className="w-32 h-20 rounded-lg overflow-hidden bg-muted shrink-0">
                {playlist.thumbnail_url ? (
                  <img
                    src={playlist.thumbnail_url}
                    alt={playlist.title}
                    className="w-full h-full object-cover"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Headphones className="w-8 h-8 text-muted-foreground/40" />
                  </div>
                )}
              </div>
              {/* 資訊 */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm truncate">{playlist.title}</h3>
                    {playlist.description && (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{playlist.description}</p>
                    )}
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      {playlist.category && (
                        <Badge variant="secondary" className="text-xs">{playlist.category}</Badge>
                      )}
                      {playlist.ai_summary && (
                        <Badge className="text-xs bg-primary/10 text-primary border-primary/20">
                          <Sparkles className="w-3 h-3 mr-1" />
                          有 AI 摘要
                        </Badge>
                      )}
                      {playlist.transcript_text && !playlist.ai_summary && (
                        <Badge variant="outline" className="text-xs">
                          <FileText className="w-3 h-3 mr-1" />
                          有字幕
                        </Badge>
                      )}
                    </div>
                    <a
                      href={playlist.youtube_playlist_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline flex items-center gap-1 mt-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      查看播放清單
                    </a>
                  </div>
                  {/* 操作按鈕 */}
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs h-8 gap-1"
                      onClick={() => openTranscriptDialog(playlist)}
                    >
                      <Upload className="w-3 h-3" />
                      上傳字幕
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0"
                      onClick={() => openEditDialog(playlist)}
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                      onClick={() => handleDelete(playlist)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 新增對話框 */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>新增播放清單</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1 block">標題 *</label>
              <Input
                placeholder="例如：高中數學微積分入門"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">說明</label>
              <Textarea
                placeholder="播放清單的簡短說明..."
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                rows={2}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">YouTube 播放清單網址 *</label>
              <Input
                placeholder="https://www.youtube.com/playlist?list=PLxxxxxx"
                value={form.youtubePlaylistUrl}
                onChange={e => setForm(f => ({ ...f, youtubePlaylistUrl: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground mt-1">
                請貼上 YouTube 播放清單的完整網址（包含 list= 參數）
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1 block">分類</label>
                <Input
                  placeholder="例如：數學、英文、物理"
                  value={form.category}
                  onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">排序</label>
                <Input
                  type="number"
                  placeholder="0"
                  value={form.sortOrder}
                  onChange={e => setForm(f => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))}
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">自訂縮圖網址（選填）</label>
              <Input
                placeholder="留空則自動使用 YouTube 縮圖"
                value={form.thumbnailUrl}
                onChange={e => setForm(f => ({ ...f, thumbnailUrl: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>取消</Button>
            <Button onClick={handleAdd} disabled={addMutation.isPending}>
              {addMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              新增
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 編輯對話框 */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>編輯播放清單</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1 block">標題 *</label>
              <Input
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">說明</label>
              <Textarea
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                rows={2}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">YouTube 播放清單網址</label>
              <Input
                value={form.youtubePlaylistUrl}
                onChange={e => setForm(f => ({ ...f, youtubePlaylistUrl: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1 block">分類</label>
                <Input
                  value={form.category}
                  onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">排序</label>
                <Input
                  type="number"
                  value={form.sortOrder}
                  onChange={e => setForm(f => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))}
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">自訂縮圖網址</label>
              <Input
                value={form.thumbnailUrl}
                onChange={e => setForm(f => ({ ...f, thumbnailUrl: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>取消</Button>
            <Button onClick={handleEdit} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              儲存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 上傳字幕/音檔對話框 */}
      <Dialog open={isTranscriptDialogOpen} onOpenChange={setIsTranscriptDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>上傳字幕 / 音檔</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              為「<strong>{selectedPlaylist?.title}</strong>」上傳字幕或音檔，系統將自動生成 AI 摘要。
            </p>
            {selectedPlaylist?.ai_summary && (
              <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <p className="text-xs text-primary">此播放清單已有 AI 摘要，重新上傳將覆蓋現有摘要。</p>
              </div>
            )}
            <div className="space-y-3">
              <div
                className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer hover:border-primary/50 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                {isUploading ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground">正在處理中...</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Upload className="w-8 h-8 text-muted-foreground/50" />
                    <p className="text-sm font-medium">點擊選擇檔案</p>
                    <p className="text-xs text-muted-foreground">支援音檔（mp3/wav/m4a）或 SRT 字幕檔</p>
                    <p className="text-xs text-muted-foreground">最大 16MB</p>
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,.m4a,.ogg,.webm,.srt"
                className="hidden"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = "";
                }}
              />
            </div>
            <div className="bg-muted/50 rounded-lg p-3 space-y-1">
              <p className="text-xs font-medium flex items-center gap-1">
                <Music className="w-3 h-3" />
                音檔（mp3/wav/m4a）
              </p>
              <p className="text-xs text-muted-foreground pl-4">自動使用 Whisper 語音轉文字，再生成 AI 摘要</p>
              <p className="text-xs font-medium flex items-center gap-1 mt-2">
                <FileText className="w-3 h-3" />
                SRT 字幕檔
              </p>
              <p className="text-xs text-muted-foreground pl-4">解析字幕文字，再生成 AI 摘要</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsTranscriptDialogOpen(false)} disabled={isUploading}>
              關閉
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
