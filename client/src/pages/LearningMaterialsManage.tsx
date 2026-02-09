/**
 * 學習資料管理頁面（管理者專用）
 * 管理者可以上傳、編輯、刪除學習資料
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Upload, Edit, Trash2, FileText, BookOpen, GraduationCap, FolderOpen } from "lucide-react";

type Category = "lecture" | "exam" | "course" | "other";

export default function LearningMaterialsManage() {
  const [selectedCategory, setSelectedCategory] = useState<Category | "all">("all");
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedMaterials, setSelectedMaterials] = useState<Set<number>>(new Set());
  
  // 上傳表單狀態
  const [uploadForm, setUploadForm] = useState({
    title: "",
    category: "other" as Category,
    file: null as File | null,
    isPublic: true,
  });
  
  // 編輯表單狀態
  const [editForm, setEditForm] = useState({
    id: 0,
    title: "",
    category: "other" as Category,
    isPublic: true,
  });

  // 獲取學習資料列表
  const { data, isLoading, refetch } = trpc.learningMaterials.list.useQuery({
    category: selectedCategory === "all" ? undefined : selectedCategory,
  });

  // 上傳 mutation
  const uploadMutation = trpc.learningMaterials.upload.useMutation({
    onSuccess: () => {
      toast.success("學習資料上傳成功");
      setIsUploadDialogOpen(false);
      setUploadForm({ title: "", category: "other", file: null, isPublic: true });
      refetch();
    },
    onError: (error) => {
      toast.error(`上傳失敗：${error.message}`);
    },
  });

  // 更新 mutation
  const updateMutation = trpc.learningMaterials.update.useMutation({
    onSuccess: () => {
      toast.success("學習資料更新成功");
      setIsEditDialogOpen(false);
      refetch();
    },
    onError: (error) => {
      toast.error(`更新失敗：${error.message}`);
    },
  });

  // 刪除 mutation
  const deleteMutation = trpc.learningMaterials.delete.useMutation({
    onSuccess: () => {
      toast.success("學習資料刪除成功");
      refetch();
    },
    onError: (error) => {
      toast.error(`刪除失敗：${error.message}`);
    },
  });

  // 批次刪除 mutation
  const batchDeleteMutation = trpc.learningMaterials.batchDelete.useMutation({
    onSuccess: () => {
      toast.success("批次刪除成功");
      setSelectedMaterials(new Set());
      refetch();
    },
    onError: (error) => {
      toast.error(`批次刪除失敗：${error.message}`);
    },
  });

  // 處理檔案選擇
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.type !== "application/pdf") {
        toast.error("只能上傳 PDF 檔案");
        return;
      }
      if (file.size > 50 * 1024 * 1024) {
        toast.error("檔案大小不能超過 50MB");
        return;
      }
      setUploadForm({ ...uploadForm, file });
    }
  };

  // 處理上傳
  const handleUpload = async () => {
    if (!uploadForm.file || !uploadForm.title) {
      toast.error("請填寫完整資訊並選擇檔案");
      return;
    }

    // 讀取檔案為 Base64
    const reader = new FileReader();
    reader.onload = async (e) => {
      const base64 = e.target?.result as string;
      const fileData = base64.split(",")[1]; // 移除 data:application/pdf;base64, 前綴

      uploadMutation.mutate({
        title: uploadForm.title,
        category: uploadForm.category,
        fileData,
        isPublic: uploadForm.isPublic,
      });
    };
    reader.readAsDataURL(uploadForm.file);
  };

  // 處理編輯
  const handleEdit = (material: any) => {
    setEditForm({
      id: material.id,
      title: material.title,
      category: material.category,
      isPublic: material.isPublic,
    });
    setIsEditDialogOpen(true);
  };

  // 處理更新
  const handleUpdate = () => {
    if (!editForm.title) {
      toast.error("請填寫標題");
      return;
    }

    updateMutation.mutate({
      id: editForm.id,
      title: editForm.title,
      category: editForm.category,
      isPublic: editForm.isPublic,
    });
  };

  // 處理刪除
  const handleDelete = (id: number) => {
    if (confirm("確定要刪除這個學習資料嗎？")) {
      deleteMutation.mutate({ id });
    }
  };

  // 處理批次刪除
  const handleBatchDelete = () => {
    if (selectedMaterials.size === 0) {
      toast.error("請先選擇要刪除的資料");
      return;
    }

    if (confirm(`確定要刪除選中的 ${selectedMaterials.size} 個學習資料嗎？`)) {
      batchDeleteMutation.mutate({ ids: Array.from(selectedMaterials) });
    }
  };

  // 切換選擇
  const toggleSelect = (id: number) => {
    const newSelected = new Set(selectedMaterials);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedMaterials(newSelected);
  };

  // 全選/取消全選
  const toggleSelectAll = () => {
    if (selectedMaterials.size === data?.materials.length) {
      setSelectedMaterials(new Set());
    } else {
      setSelectedMaterials(new Set(data?.materials.map((m) => m.id) || []));
    }
  };

  // 分類圖標
  const getCategoryIcon = (category: Category) => {
    switch (category) {
      case "lecture":
        return <BookOpen className="w-5 h-5" />;
      case "exam":
        return <FileText className="w-5 h-5" />;
      case "course":
        return <GraduationCap className="w-5 h-5" />;
      default:
        return <FolderOpen className="w-5 h-5" />;
    }
  };

  // 分類名稱
  const getCategoryName = (category: Category) => {
    switch (category) {
      case "lecture":
        return "講義";
      case "exam":
        return "考題";
      case "course":
        return "課程";
      default:
        return "其他";
    }
  };

  return (
    <div className="container mx-auto py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold">學習資料管理</h1>
        <div className="flex gap-2">
          <Button onClick={() => setIsUploadDialogOpen(true)}>
            <Upload className="w-4 h-4 mr-2" />
            上傳資料
          </Button>
          {selectedMaterials.size > 0 && (
            <Button variant="destructive" onClick={handleBatchDelete}>
              <Trash2 className="w-4 h-4 mr-2" />
              批次刪除 ({selectedMaterials.size})
            </Button>
          )}
        </div>
      </div>

      {/* 分類篩選 */}
      <div className="flex gap-2 mb-6">
        <Button
          variant={selectedCategory === "all" ? "default" : "outline"}
          onClick={() => setSelectedCategory("all")}
        >
          全部
        </Button>
        <Button
          variant={selectedCategory === "lecture" ? "default" : "outline"}
          onClick={() => setSelectedCategory("lecture")}
        >
          <BookOpen className="w-4 h-4 mr-2" />
          講義
        </Button>
        <Button
          variant={selectedCategory === "exam" ? "default" : "outline"}
          onClick={() => setSelectedCategory("exam")}
        >
          <FileText className="w-4 h-4 mr-2" />
          考題
        </Button>
        <Button
          variant={selectedCategory === "course" ? "default" : "outline"}
          onClick={() => setSelectedCategory("course")}
        >
          <GraduationCap className="w-4 h-4 mr-2" />
          課程
        </Button>
        <Button
          variant={selectedCategory === "other" ? "default" : "outline"}
          onClick={() => setSelectedCategory("other")}
        >
          <FolderOpen className="w-4 h-4 mr-2" />
          其他
        </Button>
      </div>

      {/* 資料列表 */}
      {isLoading ? (
        <div className="text-center py-12">載入中...</div>
      ) : data?.materials.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          尚無學習資料，請點擊「上傳資料」開始上傳
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <Checkbox
              checked={selectedMaterials.size === data?.materials.length}
              onCheckedChange={toggleSelectAll}
            />
            <span className="text-sm text-muted-foreground">全選</span>
          </div>
          {data?.materials.map((material) => (
            <div
              key={material.id}
              className="flex items-center gap-4 p-4 border rounded-lg hover:bg-accent/50 transition-colors"
            >
              <Checkbox
                checked={selectedMaterials.has(material.id)}
                onCheckedChange={() => toggleSelect(material.id)}
              />
              <div className="flex items-center gap-2">
                {getCategoryIcon(material.category)}
                <span className="text-sm text-muted-foreground">{getCategoryName(material.category)}</span>
              </div>
              <div className="flex-1">
                <h3 className="font-medium">{material.title}</h3>
                <p className="text-sm text-muted-foreground">
                  {material.isPublic ? "公開" : "不公開"} • {material.pageCount || 0} 頁 •{" "}
                  {new Date(material.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => handleEdit(material)}>
                  <Edit className="w-4 h-4" />
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleDelete(material.id)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 上傳對話框 */}
      <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>上傳學習資料</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">標題 *</label>
              <Input
                value={uploadForm.title}
                onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                placeholder="請輸入資料標題"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium">分類 *</label>
              <Select
                value={uploadForm.category}
                onValueChange={(value: Category) => setUploadForm({ ...uploadForm, category: value })}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="lecture">講義</SelectItem>
                  <SelectItem value="exam">考題</SelectItem>
                  <SelectItem value="course">課程</SelectItem>
                  <SelectItem value="other">其他</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">PDF 檔案 *</label>
              <Input type="file" accept="application/pdf" onChange={handleFileChange} className="mt-1" />
              {uploadForm.file && (
                <p className="text-sm text-muted-foreground mt-1">
                  已選擇：{uploadForm.file.name} ({(uploadForm.file.size / 1024 / 1024).toFixed(2)} MB)
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                checked={uploadForm.isPublic}
                onCheckedChange={(checked) => setUploadForm({ ...uploadForm, isPublic: checked as boolean })}
              />
              <label className="text-sm">公開給學生</label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsUploadDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleUpload} disabled={uploadMutation.isPending}>
              {uploadMutation.isPending ? "上傳中..." : "上傳"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 編輯對話框 */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>編輯學習資料</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">標題 *</label>
              <Input
                value={editForm.title}
                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                placeholder="請輸入資料標題"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium">分類 *</label>
              <Select
                value={editForm.category}
                onValueChange={(value: Category) => setEditForm({ ...editForm, category: value })}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="lecture">講義</SelectItem>
                  <SelectItem value="exam">考題</SelectItem>
                  <SelectItem value="course">課程</SelectItem>
                  <SelectItem value="other">其他</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                checked={editForm.isPublic}
                onCheckedChange={(checked) => setEditForm({ ...editForm, isPublic: checked as boolean })}
              />
              <label className="text-sm">公開給學生</label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleUpdate} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "更新中..." : "更新"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
