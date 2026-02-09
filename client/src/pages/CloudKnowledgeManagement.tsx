import { useState } from "react";
import { AdminNavbar } from "@/components/AdminNavbar";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Pencil, Trash2, Plus, Tag, FolderOpen, Search, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

export function CloudKnowledgeManagement() {
  const [activeTab, setActiveTab] = useState("documents");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<number | undefined>(undefined);
  
  // 批次操作狀態
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<number[]>([]);
  const [isBatchEditDialogOpen, setIsBatchEditDialogOpen] = useState(false);
  const [batchCategoryId, setBatchCategoryId] = useState<number | undefined>(undefined);
  
  // 文檔編輯對話框狀態
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<any>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategoryId, setEditCategoryId] = useState<number | undefined>(undefined);
  
  // 分類管理對話框狀態
  const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false);
  const [isEditingCategory, setIsEditingCategory] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<any>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryKeywords, setCategoryKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState("");

  // 獲取文檔列表
  const { data: documentsData, isLoading: isLoadingDocuments, refetch: refetchDocuments } = 
    trpc.cloudKnowledgeBase.listDocuments.useQuery({ 
      categoryId: selectedCategoryFilter 
    });

  // 獲取分類列表
  const { data: categoriesData, isLoading: isLoadingCategories, refetch: refetchCategories } = 
    trpc.cloudKnowledgeBase.listCategories.useQuery();

  const documents = documentsData?.documents || [];
  const categories = categoriesData?.categories || [];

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
    setEditCategoryId(doc.categoryId || undefined);
    setIsEditDialogOpen(true);
  };

  // 保存文檔編輯
  const handleSaveDocument = () => {
    if (!selectedDocument) return;

    updateDocumentMutation.mutate({
      id: selectedDocument.id,
      documentTitle: editTitle,
      categoryId: editCategoryId,
    });
  };

  // 刪除文檔
  const handleDeleteDocument = (id: number) => {
    if (confirm("確定要刪除這個文檔嗎？此操作無法撤銷。")) {
      deleteDocumentMutation.mutate({ id });
    }
  };

  // 批次選擇文檔
  const handleSelectDocument = (id: number) => {
    setSelectedDocumentIds(prev =>
      prev.includes(id) ? prev.filter(docId => docId !== id) : [...prev, id]
    );
  };

  // 全選/取消全選
  const handleSelectAll = () => {
    if (selectedDocumentIds.length === filteredDocuments.length) {
      setSelectedDocumentIds([]);
    } else {
      setSelectedDocumentIds(filteredDocuments.map((doc: any) => doc.id));
    }
  };

  // 批次刪除文檔
  const handleBatchDelete = () => {
    if (selectedDocumentIds.length === 0) return;
    
    if (confirm(`確定要刪除選中的 ${selectedDocumentIds.length} 個文檔嗎？此操作無法撤銷。`)) {
      Promise.all(
        selectedDocumentIds.map(id => deleteDocumentMutation.mutateAsync({ id }))
      ).then(() => {
        toast.success(`成功刪除 ${selectedDocumentIds.length} 個文檔`);
        setSelectedDocumentIds([]);
        refetchDocuments();
      }).catch((error) => {
        toast.error(`批次刪除失敗：${error.message}`);
      });
    }
  };

  // 打開批次編輯對話框
  const handleBatchEdit = () => {
    if (selectedDocumentIds.length === 0) return;
    setBatchCategoryId(undefined);
    setIsBatchEditDialogOpen(true);
  };

  // 批次更新分類
  const handleBatchUpdateCategory = () => {
    if (selectedDocumentIds.length === 0) return;
    
    Promise.all(
      selectedDocumentIds.map(id => {
        const doc = documents.find((d: any) => d.id === id);
        return updateDocumentMutation.mutateAsync({
          id,
          documentTitle: doc?.documentTitle,
          categoryId: batchCategoryId,
        });
      })
    ).then(() => {
      toast.success(`成功更新 ${selectedDocumentIds.length} 個文檔的分類`);
      setSelectedDocumentIds([]);
      setIsBatchEditDialogOpen(false);
      refetchDocuments();
    }).catch((error) => {
      toast.error(`批次更新失敗：${error.message}`);
    });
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
    setCategoryName(category.name || "");
    setCategoryDescription(category.description || "");
    setCategoryKeywords(category.keywords ? JSON.parse(category.keywords) : []);
    setIsCategoryDialogOpen(true);
  };

  // 保存分類
  const handleSaveCategory = () => {
    if (!categoryName.trim()) {
      toast.error("請填寫分類名稱");
      return;
    }

    if (isEditingCategory && selectedCategory) {
      updateCategoryMutation.mutate({
        id: selectedCategory.id,
        name: categoryName,
        description: categoryDescription,
        keywords: categoryKeywords,
      });
    } else {
      createCategoryMutation.mutate({
        name: categoryName,
        description: categoryDescription,
        keywords: categoryKeywords,
      });
    }
  };

  // 刪除分類
  const handleDeleteCategory = (id: number) => {
    if (confirm("確定要刪除這個分類嗎？")) {
      deleteCategoryMutation.mutate({ id });
    }
  };

  // 添加關鍵字
  const handleAddKeyword = () => {
    if (newKeyword.trim() && !categoryKeywords.includes(newKeyword.trim())) {
      setCategoryKeywords([...categoryKeywords, newKeyword.trim()]);
      setNewKeyword("");
    }
  };

  // 移除關鍵字
  const handleRemoveKeyword = (keyword: string) => {
    setCategoryKeywords(categoryKeywords.filter(k => k !== keyword));
  };

  // 重置分類表單
  const resetCategoryForm = () => {
    setCategoryName("");
    setCategoryDescription("");
    setCategoryKeywords([]);
    setNewKeyword("");
  };

  // 過濾文檔
  const filteredDocuments = documents.filter((doc: any) =>
    doc.documentTitle?.toLowerCase().includes(searchKeyword.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />
      
      <div className="container py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold mb-2">知識庫管理</h1>
          <p className="text-muted-foreground">
            管理 PDF 教材和知識庫分類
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
                    <CardTitle>上傳歷史</CardTitle>
                    <CardDescription>
                      查看和管理已上傳的知識庫文檔
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      value={selectedCategoryFilter?.toString() || "all"}
                      onValueChange={(value) => setSelectedCategoryFilter(value === "all" ? undefined : parseInt(value))}
                    >
                      <SelectTrigger className="w-40">
                        <SelectValue placeholder="所有分類" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">所有分類</SelectItem>
                        {categories.map((cat: any) => (
                          <SelectItem key={cat.id} value={cat.id.toString()}>
                            {cat.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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
                ) : filteredDocuments.length > 0 ? (
                  <>
                    {/* 批次操作工具列 */}
                    <div className="flex items-center justify-between mb-4 pb-4 border-b">
                      <div className="flex items-center gap-4">
                        <Checkbox
                          checked={selectedDocumentIds.length === filteredDocuments.length}
                          onCheckedChange={handleSelectAll}
                        />
                        <span className="text-sm text-muted-foreground">
                          {selectedDocumentIds.length > 0
                            ? `已選擇 ${selectedDocumentIds.length} 個文檔`
                            : "全選"}
                        </span>
                      </div>
                      {selectedDocumentIds.length > 0 && (
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleBatchEdit}
                          >
                            <Tag className="w-4 h-4 mr-1" />
                            批次設定分類
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleBatchDelete}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="w-4 h-4 mr-1" />
                            批次刪除
                          </Button>
                        </div>
                      )}
                    </div>
                    <div className="space-y-3">
                      {filteredDocuments.map((doc: any) => (
                        <div
                          key={doc.id}
                          className="flex items-center gap-3 p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                        >
                          <Checkbox
                            checked={selectedDocumentIds.includes(doc.id)}
                            onCheckedChange={() => handleSelectDocument(doc.id)}
                          />
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="font-medium">{doc.documentTitle || "未命名文檔"}</h3>
                              {doc.categoryId && categories.find((c: any) => c.id === doc.categoryId) && (
                                <Badge variant="secondary">
                                  {categories.find((c: any) => c.id === doc.categoryId)?.name}
                                </Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">
                              {doc.chunksCount} chunks · {(doc.totalSize / 1024).toFixed(2)} KB · {new Date(doc.createdAt).toLocaleDateString()}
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
                              onClick={() => handleDeleteDocument(doc.id)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="w-4 h-4 mr-1" />
                              刪除
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    {searchKeyword || selectedCategoryFilter ? "沒有找到符合的文檔" : "尚無上傳記錄"}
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
                    <CardTitle>分類管理</CardTitle>
                    <CardDescription>
                      管理知識庫分類和關鍵字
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
                ) : categories.length > 0 ? (
                  <div className="space-y-3">
                    {categories.map((category: any) => {
                      const keywords = category.keywords ? JSON.parse(category.keywords) : [];
                      return (
                        <div
                          key={category.id}
                          className="flex items-start justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                        >
                          <div className="flex-1">
                            <h3 className="font-medium">{category.name}</h3>
                            {category.description && (
                              <p className="text-sm text-muted-foreground mt-1">{category.description}</p>
                            )}
                            {keywords.length > 0 && (
                              <div className="flex flex-wrap gap-2 mt-2">
                                {keywords.map((keyword: string, index: number) => (
                                  <Badge key={index} variant="outline">
                                    {keyword}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 ml-4">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditCategory(category)}
                            >
                              <Pencil className="w-4 h-4 mr-1" />
                              編輯
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteCategory(category.id)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="w-4 h-4 mr-1" />
                              刪除
                            </Button>
                          </div>
                        </div>
                      );
                    })}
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>編輯文檔</DialogTitle>
            <DialogDescription>
              修改文檔名稱和分類
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-title">文檔名稱</Label>
              <Input
                id="edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="輸入文檔名稱"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-category">分類</Label>
              <Select
                value={editCategoryId?.toString() || "none"}
                onValueChange={(value) => setEditCategoryId(value === "none" ? undefined : parseInt(value))}
              >
                <SelectTrigger id="edit-category">
                  <SelectValue placeholder="選擇分類" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">無分類</SelectItem>
                  {categories.map((cat: any) => (
                    <SelectItem key={cat.id} value={cat.id.toString()}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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

      {/* 新增/編輯分類對話框 */}
      <Dialog open={isCategoryDialogOpen} onOpenChange={setIsCategoryDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{isEditingCategory ? "編輯分類" : "新增分類"}</DialogTitle>
            <DialogDescription>
              設定分類名稱、描述和關鍵字
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="category-name">分類名稱 *</Label>
              <Input
                id="category-name"
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="例如：管理學、行銷學"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="category-description">描述</Label>
              <Textarea
                id="category-description"
                value={categoryDescription}
                onChange={(e) => setCategoryDescription(e.target.value)}
                placeholder="簡短描述這個分類的內容"
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label>關鍵字</Label>
              <div className="flex gap-2">
                <Input
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddKeyword();
                    }
                  }}
                  placeholder="輸入關鍵字後按 Enter"
                />
                <Button type="button" onClick={handleAddKeyword}>
                  添加
                </Button>
              </div>
              {categoryKeywords.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {categoryKeywords.map((keyword, index) => (
                    <Badge key={index} variant="secondary" className="gap-1">
                      {keyword}
                      <X
                        className="w-3 h-3 cursor-pointer hover:text-destructive"
                        onClick={() => handleRemoveKeyword(keyword)}
                      />
                    </Badge>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                關鍵字用於智能搜尋，AI 會根據用戶問題自動匹配相關分類
              </p>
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

      {/* 批次編輯分類對話框 */}
      <Dialog open={isBatchEditDialogOpen} onOpenChange={setIsBatchEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>批次設定分類</DialogTitle>
            <DialogDescription>
              為選中的 {selectedDocumentIds.length} 個文檔設定分類
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="batch-category">分類</Label>
              <Select
                value={batchCategoryId?.toString() || "none"}
                onValueChange={(value) => setBatchCategoryId(value === "none" ? undefined : parseInt(value))}
              >
                <SelectTrigger id="batch-category">
                  <SelectValue placeholder="選擇分類" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">無分類</SelectItem>
                  {categories.map((cat: any) => (
                    <SelectItem key={cat.id} value={cat.id.toString()}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsBatchEditDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleBatchUpdateCategory} disabled={updateDocumentMutation.isPending}>
              {updateDocumentMutation.isPending ? "更新中..." : "確定"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
