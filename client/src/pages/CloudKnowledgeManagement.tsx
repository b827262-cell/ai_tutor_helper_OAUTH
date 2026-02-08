import { useState } from "react";
import { AdminNavbar } from "@/components/AdminNavbar";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Pencil, Trash2, Plus, Tag, FolderOpen, Search } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

export function CloudKnowledgeManagement() {
  const [activeTab, setActiveTab] = useState("documents");
  const [searchKeyword, setSearchKeyword] = useState("");
  
  // 文檔編輯對話框狀態
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<any>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState("");
  
  // 分類管理對話框狀態
  const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false);
  const [isEditingCategory, setIsEditingCategory] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<any>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDisplayName, setCategoryDisplayName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryColor, setCategoryColor] = useState("#3b82f6");

  // 獲取文檔列表
  const { data: documents, isLoading: isLoadingDocuments, refetch: refetchDocuments } = 
    trpc.cloudKnowledgeBase.listDocuments.useQuery();

  // 獲取分類列表
  const { data: categories, isLoading: isLoadingCategories, refetch: refetchCategories } = 
    trpc.cloudKnowledgeBase.listCategories.useQuery();

  // 更新文檔 mutation
  const updateDocumentMutation = trpc.cloudKnowledgeBase.updateDocument.useMutation({
    onSuccess: () => {
      toast.success("文檔更新成功");
      setIsEditDialogOpen(false);
      refetchDocuments();
    },
    onError: (error) => {
      toast.error(`更新失敗：${error.message}`);
    },
  });

  // 刪除文檔 mutation
  const deleteDocumentMutation = trpc.cloudKnowledgeBase.deleteDocument.useMutation({
    onSuccess: () => {
      toast.success("文檔刪除成功");
      refetchDocuments();
    },
    onError: (error) => {
      toast.error(`刪除失敗：${error.message}`);
    },
  });

  // 創建分類 mutation
  const createCategoryMutation = trpc.cloudKnowledgeBase.createCategory.useMutation({
    onSuccess: () => {
      toast.success("分類創建成功");
      setIsCategoryDialogOpen(false);
      refetchCategories();
      resetCategoryForm();
    },
    onError: (error) => {
      toast.error(`創建失敗：${error.message}`);
    },
  });

  // 更新分類 mutation
  const updateCategoryMutation = trpc.cloudKnowledgeBase.updateCategory.useMutation({
    onSuccess: () => {
      toast.success("分類更新成功");
      setIsCategoryDialogOpen(false);
      refetchCategories();
      resetCategoryForm();
    },
    onError: (error) => {
      toast.error(`更新失敗：${error.message}`);
    },
  });

  // 刪除分類 mutation
  const deleteCategoryMutation = trpc.cloudKnowledgeBase.deleteCategory.useMutation({
    onSuccess: () => {
      toast.success("分類刪除成功");
      refetchCategories();
    },
    onError: (error) => {
      toast.error(`刪除失敗：${error.message}`);
    },
  });

  // 打開編輯文檔對話框
  const handleEditDocument = (doc: any) => {
    setSelectedDocument(doc);
    setEditTitle(doc.documentTitle || "");
    setEditCategory("");
    setEditTags([]);
    setIsEditDialogOpen(true);
  };

  // 保存文檔編輯
  const handleSaveDocument = () => {
    if (!selectedDocument) return;

    updateDocumentMutation.mutate({
      uploadBatchId: selectedDocument.uploadBatchId,
      documentTitle: editTitle,
      category: editCategory || undefined,
      tags: editTags.length > 0 ? editTags : undefined,
    });
  };

  // 刪除文檔
  const handleDeleteDocument = (uploadBatchId: string) => {
    if (confirm("確定要刪除這個文檔嗎？此操作無法撤銷。")) {
      deleteDocumentMutation.mutate({ uploadBatchId });
    }
  };

  // 添加標籤
  const handleAddTag = () => {
    if (newTag.trim() && !editTags.includes(newTag.trim())) {
      setEditTags([...editTags, newTag.trim()]);
      setNewTag("");
    }
  };

  // 移除標籤
  const handleRemoveTag = (tag: string) => {
    setEditTags(editTags.filter(t => t !== tag));
  };

  // 打開新增分類對話框
  const handleAddCategory = () => {
    setIsEditingCategory(false);
    setSelectedCategory(null);
    resetCategoryForm();
    setIsCategoryDialogOpen(true);
  };

  // 打開編輯分類對話框
  const handleEditCategory = (category: any) => {
    setIsEditingCategory(true);
    setSelectedCategory(category);
    setCategoryName(category.name);
    setCategoryDisplayName(category.displayName);
    setCategoryDescription(category.description || "");
    setCategoryColor(category.color || "#3b82f6");
    setIsCategoryDialogOpen(true);
  };

  // 保存分類
  const handleSaveCategory = () => {
    if (!categoryName.trim() || !categoryDisplayName.trim()) {
      toast.error("請填寫分類名稱和顯示名稱");
      return;
    }

    if (isEditingCategory && selectedCategory) {
      updateCategoryMutation.mutate({
        id: selectedCategory.id,
        name: categoryName,
        displayName: categoryDisplayName,
        description: categoryDescription,
        color: categoryColor,
      });
    } else {
      createCategoryMutation.mutate({
        name: categoryName,
        displayName: categoryDisplayName,
        description: categoryDescription,
        color: categoryColor,
      });
    }
  };

  // 刪除分類
  const handleDeleteCategory = (id: number) => {
    if (confirm("確定要刪除這個分類嗎？")) {
      deleteCategoryMutation.mutate({ id });
    }
  };

  // 重置分類表單
  const resetCategoryForm = () => {
    setCategoryName("");
    setCategoryDisplayName("");
    setCategoryDescription("");
    setCategoryColor("#3b82f6");
  };

  // 過濾文檔
  const filteredDocuments = documents?.filter(doc =>
    doc.documentTitle?.toLowerCase().includes(searchKeyword.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />
      
      <div className="container py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold mb-2">雲端知識庫管理</h1>
          <p className="text-muted-foreground">
            管理從本地端上傳到雲端的知識庫文檔和分類
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-2 mb-6">
            <TabsTrigger value="documents">
              <FolderOpen className="w-4 h-4 mr-2" />
              文檔管理
            </TabsTrigger>
            <TabsTrigger value="categories">
              <Tag className="w-4 h-4 mr-2" />
              分類管理
            </TabsTrigger>
          </TabsList>

          <TabsContent value="documents">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>文檔列表</CardTitle>
                    <CardDescription>
                      管理已上傳的知識庫文檔，編輯名稱和設定分類
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                      <Input
                        placeholder="搜尋文檔..."
                        value={searchKeyword}
                        onChange={(e) => setSearchKeyword(e.target.value)}
                        className="pl-9 w-64"
                      />
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {isLoadingDocuments ? (
                  <div className="text-center py-8 text-muted-foreground">載入中...</div>
                ) : filteredDocuments && filteredDocuments.length > 0 ? (
                  <div className="space-y-3">
                    {filteredDocuments.map((doc) => (
                      <div
                        key={doc.uploadBatchId}
                        className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                      >
                        <div className="flex-1">
                          <h3 className="font-medium">{doc.documentTitle || "未命名文檔"}</h3>
                          <p className="text-sm text-muted-foreground mt-1">
                            {doc.chunksCount} chunks · {new Date(doc.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEditDocument(doc)}
                          >
                            <Pencil className="w-4 h-4 mr-1" />
                            編輯
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteDocument(doc.uploadBatchId)}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="w-4 h-4 mr-1" />
                            刪除
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    {searchKeyword ? "沒有找到符合的文檔" : "尚無文檔"}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="categories">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>分類列表</CardTitle>
                    <CardDescription>
                      管理知識庫分類，分類會出現在學習頁面供選擇
                    </CardDescription>
                  </div>
                  <Button onClick={handleAddCategory}>
                    <Plus className="w-4 h-4 mr-2" />
                    新增分類
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {isLoadingCategories ? (
                  <div className="text-center py-8 text-muted-foreground">載入中...</div>
                ) : categories && categories.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categories.map((category) => (
                      <div
                        key={category.id}
                        className="p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                      >
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <div
                              className="w-3 h-3 rounded-full"
                              style={{ backgroundColor: category.color || "#3b82f6" }}
                            />
                            <h3 className="font-medium">{category.displayName}</h3>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditCategory(category)}
                            >
                              <Pencil className="w-3 h-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteCategory(category.id)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                        {category.description && (
                          <p className="text-sm text-muted-foreground">{category.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">尚無分類</div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* 編輯文檔對話框 */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>編輯文檔</DialogTitle>
            <DialogDescription>
              修改文檔名稱、設定分類和標籤
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-title">文檔名稱</Label>
              <Input
                id="edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="輸入文檔名稱"
              />
            </div>
            <div>
              <Label htmlFor="edit-category">分類</Label>
              <Select value={editCategory} onValueChange={setEditCategory}>
                <SelectTrigger>
                  <SelectValue placeholder="選擇分類" />
                </SelectTrigger>
                <SelectContent>
                  {categories?.map((cat) => (
                    <SelectItem key={cat.id} value={cat.name}>
                      {cat.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>標籤</Label>
              <div className="flex items-center gap-2 mb-2">
                <Input
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="輸入標籤"
                  onKeyPress={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                />
                <Button onClick={handleAddTag} size="sm">
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {editTags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="cursor-pointer" onClick={() => handleRemoveTag(tag)}>
                    {tag}
                    <span className="ml-1">×</span>
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSaveDocument} disabled={updateDocumentMutation.isPending}>
              {updateDocumentMutation.isPending ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 分類管理對話框 */}
      <Dialog open={isCategoryDialogOpen} onOpenChange={setIsCategoryDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isEditingCategory ? "編輯分類" : "新增分類"}</DialogTitle>
            <DialogDescription>
              設定分類的名稱、顯示名稱和顏色
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="category-name">分類名稱（英文）</Label>
              <Input
                id="category-name"
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="例如：management"
              />
            </div>
            <div>
              <Label htmlFor="category-display-name">顯示名稱（中文）</Label>
              <Input
                id="category-display-name"
                value={categoryDisplayName}
                onChange={(e) => setCategoryDisplayName(e.target.value)}
                placeholder="例如：管理學"
              />
            </div>
            <div>
              <Label htmlFor="category-description">描述</Label>
              <Input
                id="category-description"
                value={categoryDescription}
                onChange={(e) => setCategoryDescription(e.target.value)}
                placeholder="選填"
              />
            </div>
            <div>
              <Label htmlFor="category-color">顏色</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="category-color"
                  type="color"
                  value={categoryColor}
                  onChange={(e) => setCategoryColor(e.target.value)}
                  className="w-20 h-10"
                />
                <Input
                  value={categoryColor}
                  onChange={(e) => setCategoryColor(e.target.value)}
                  placeholder="#3b82f6"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCategoryDialogOpen(false)}>
              取消
            </Button>
            <Button 
              onClick={handleSaveCategory} 
              disabled={createCategoryMutation.isPending || updateCategoryMutation.isPending}
            >
              {(createCategoryMutation.isPending || updateCategoryMutation.isPending) ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
