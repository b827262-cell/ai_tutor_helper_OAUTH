import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Search, MessageSquare, User, Mail, Image as ImageIcon, ChevronLeft, ChevronRight, Bot, Eye } from "lucide-react";
import { cn } from "@/lib/utils";

// 助教風格對應名稱
const CHAT_STYLE_LABELS: Record<string, string> = {
  brother_kind: "親切學長",
  brother_strict: "嚴格學長",
  brother_funny: "幽默學長",
  sister_kind: "親切學姊",
  sister_strict: "嚴格學姊",
  sister_funny: "幽默學姊",
};

export default function AdminConversationLogs() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // 對話列表
  const { data: listData, isLoading } = trpc.adminConversations.listAllConversations.useQuery({
    page,
    pageSize: 20,
    search: search || undefined,
  });

  // 單筆對話詳情
  const { data: detailData, isLoading: isLoadingDetail } = trpc.adminConversations.getConversationDetail.useQuery(
    { conversationId: selectedConvId! },
    { enabled: selectedConvId !== null }
  );

  const handleSearch = () => {
    setSearch(searchInput);
    setPage(1);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  return (
    <div className="container mx-auto py-8 space-y-6">
      {/* 標題 */}
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <MessageSquare className="h-8 w-8 text-primary" />
          對話完整記錄
        </h1>
        <p className="text-muted-foreground mt-1">
          查看所有學員與 AI 助教的完整對話內容，包含截圖與附件
        </p>
      </div>

      {/* 搜尋列 */}
      <div className="flex gap-2">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="搜尋學員姓名、Email 或對話標題..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={handleKeyDown}
            className="pl-10"
          />
        </div>
        <Button onClick={handleSearch}>搜尋</Button>
        {search && (
          <Button variant="outline" onClick={() => { setSearch(""); setSearchInput(""); setPage(1); }}>
            清除
          </Button>
        )}
      </div>

      {/* 統計 */}
      {listData && (
        <p className="text-sm text-muted-foreground">
          共 <span className="font-semibold text-foreground">{listData.total}</span> 筆對話記錄
          {search && `（搜尋：「${search}」）`}
        </p>
      )}

      {/* 對話列表 */}
      <div className="border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead>學員</TableHead>
              <TableHead>Gmail</TableHead>
              <TableHead>對話標題</TableHead>
              <TableHead className="text-center">助教</TableHead>
              <TableHead className="text-center">訊息數</TableHead>
              <TableHead className="text-center">最後活動</TableHead>
              <TableHead className="text-center">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                  載入中...
                </TableCell>
              </TableRow>
            ) : listData?.conversations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                  沒有找到對話記錄
                </TableCell>
              </TableRow>
            ) : (
              listData?.conversations.map((conv) => (
                <TableRow key={conv.id} className="hover:bg-muted/30">
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <User className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="font-medium">{conv.userName}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1 text-sm text-muted-foreground">
                      <Mail className="h-3 w-3 shrink-0" />
                      <span>{conv.userEmail || "—"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[240px]">
                    <p className="truncate text-sm">{conv.title}</p>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="outline" className="text-xs">
                      {CHAT_STYLE_LABELS[conv.chatStyle || ""] || conv.chatStyle || "—"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="text-sm font-medium">{conv.messageCount}</span>
                  </TableCell>
                  <TableCell className="text-center text-xs text-muted-foreground">
                    {conv.lastMessageAt
                      ? new Date(conv.lastMessageAt).toLocaleString("zh-TW")
                      : "—"}
                  </TableCell>
                  <TableCell className="text-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedConvId(conv.id)}
                      className="gap-1"
                    >
                      <Eye className="h-3 w-3" />
                      查看
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* 分頁 */}
      {listData && listData.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            第 {listData.page} / {listData.totalPages} 頁
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
              上一頁
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page === listData.totalPages}
              onClick={() => setPage(page + 1)}
            >
              下一頁
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* 對話詳情 Dialog */}
      <Dialog open={selectedConvId !== null} onOpenChange={() => setSelectedConvId(null)}>
        <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
            <DialogTitle className="text-lg">
              {detailData?.conversation.title || "對話詳情"}
            </DialogTitle>
            {detailData && (
              <DialogDescription className="flex flex-wrap gap-3 mt-1">
                <span className="flex items-center gap-1">
                  <User className="h-3.5 w-3.5" />
                  {detailData.conversation.userName}
                </span>
                <span className="flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" />
                  {detailData.conversation.userEmail || "未提供"}
                </span>
                <Badge variant="outline" className="text-xs">
                  {CHAT_STYLE_LABELS[detailData.conversation.chatStyle || ""] || detailData.conversation.chatStyle || "未知助教"}
                </Badge>
                <span className="text-xs">
                  {detailData.conversation.createdAt
                    ? new Date(detailData.conversation.createdAt).toLocaleString("zh-TW")
                    : ""}
                </span>
              </DialogDescription>
            )}
          </DialogHeader>

          {/* 訊息列表 */}
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {isLoadingDetail ? (
              <div className="text-center py-12 text-muted-foreground">載入中...</div>
            ) : detailData?.messages.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">此對話沒有訊息</div>
            ) : (
              detailData?.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "flex gap-3",
                    msg.role === "user" ? "flex-row" : "flex-row"
                  )}
                >
                  {/* 頭像 */}
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold",
                    msg.role === "user"
                      ? "bg-blue-100 text-blue-700"
                      : "bg-purple-100 text-purple-700"
                  )}>
                    {msg.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                  </div>

                  <div className="flex-1 min-w-0">
                    {/* 角色標籤 + 時間 */}
                    <div className="flex items-center gap-2 mb-1">
                      <span className={cn(
                        "text-xs font-semibold",
                        msg.role === "user" ? "text-blue-600" : "text-purple-600"
                      )}>
                        {msg.role === "user" ? "學員" : "AI 助教"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {msg.createdAt ? new Date(msg.createdAt).toLocaleString("zh-TW") : ""}
                      </span>
                      {msg.totalTokens && msg.role === "assistant" && (
                        <span className="text-xs text-muted-foreground">
                          ({msg.totalTokens} tokens)
                        </span>
                      )}
                    </div>

                    {/* 附件/截圖 */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {msg.attachments.map((att, idx) => {
                          const isImage = att.mimeType?.startsWith("image/");
                          return (
                            <div key={idx}>
                              {isImage && att.fileUrl ? (
                                <button
                                  onClick={() => setPreviewImage(att.fileUrl!)}
                                  className="block border rounded-lg overflow-hidden hover:opacity-80 transition-opacity"
                                >
                                  <img
                                    src={att.fileUrl}
                                    alt={att.fileName || "截圖"}
                                    className="h-24 w-auto object-contain bg-muted"
                                  />
                                  <div className="px-2 py-1 text-xs text-muted-foreground flex items-center gap-1">
                                    <ImageIcon className="h-3 w-3" />
                                    {att.fileName || "圖片"}
                                  </div>
                                </button>
                              ) : (
                                <div className="border rounded-lg px-3 py-2 text-xs text-muted-foreground flex items-center gap-1 bg-muted/30">
                                  📎 {att.fileName || "附件"}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 訊息內容 */}
                    <div className={cn(
                      "rounded-lg px-4 py-3 text-sm whitespace-pre-wrap break-words",
                      msg.role === "user"
                        ? "bg-blue-50 text-blue-900 border border-blue-100"
                        : "bg-muted text-foreground"
                    )}>
                      {msg.content}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 底部關閉 */}
          <div className="px-6 py-4 border-t shrink-0 flex justify-end">
            <Button variant="outline" onClick={() => setSelectedConvId(null)}>
              關閉
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 圖片預覽 Dialog */}
      <Dialog open={!!previewImage} onOpenChange={() => setPreviewImage(null)}>
        <DialogContent className="max-w-4xl p-2">
          <DialogHeader className="sr-only">
            <DialogTitle>圖片預覽</DialogTitle>
          </DialogHeader>
          {previewImage && (
            <img
              src={previewImage}
              alt="預覽圖片"
              className="w-full max-h-[80vh] object-contain rounded"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
