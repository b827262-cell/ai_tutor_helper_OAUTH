import { useAuth } from "@/_core/hooks/useAuth";
import { NicknameDialog } from "@/components/NicknameDialog";
import { TextBannerCarousel } from "@/components/TextBannerCarousel";
import { Button } from "@/components/ui/button";
import { AudioWaveform } from "@/components/AudioWaveform";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";
import {
  Bot,
  Camera,
  Cloud,
  FileText,
  Home,
  Loader2,
  Menu,
  MessageSquare,
  PlusCircle,
  RotateCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
  Check,
  Edit2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { MarkdownWithMath } from "@/components/MarkdownWithMath";
import { toast } from "sonner";
import { getLoginUrl } from "@/const";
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

export default function Chat() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/chat/:id");
  const conversationId = params?.id ? parseInt(params.id) : null;

  const [message, setMessage] = useState("");
  // 只使用 Manus AI (GPT-4o)
  const aiModel = "manus";
  const [teachingMode, setTeachingMode] = useState<"direct" | "socratic">("socratic");
  const [hintLevel, setHintLevel] = useState<"none" | "subtle" | "medium" | "detailed">("none");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadedFileIds, setUploadedFileIds] = useState<number[]>([]);
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  // 錄音功能已移除，統一使用 VoiceRecorder 組件
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [imageRotations, setImageRotations] = useState<Record<string, number>>({});
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [conversationToDelete, setConversationToDelete] = useState<number | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedConversations, setSelectedConversations] = useState<Set<number>>(new Set());
  const [batchDeleteDialogOpen, setBatchDeleteDialogOpen] = useState(false);
  const [editingConversationId, setEditingConversationId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [streamingMessage, setStreamingMessage] = useState<string>(""); // 串流回應的訊息
  const [isStreaming, setIsStreaming] = useState(false); // 是否正在串流
  const [showNicknameDialog, setShowNicknameDialog] = useState(false); // 是否顯示暱稱對話框

  const messagesEndRef = useRef<HTMLDivElement>(null);  
  
  // 旋轉圖片
  const rotateImage = (imageKey: string) => {
    setImageRotations(prev => ({
      ...prev,
      [imageKey]: ((prev[imageKey] || 0) + 90) % 360
    }));
  };
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const chatAreaRef = useRef<HTMLDivElement>(null);

  // 查詢
  const conversationsQuery = trpc.conversation.list.useQuery({ limit: 50 });
  const conversationQuery = trpc.conversation.getById.useQuery(
    { id: conversationId! },
    { enabled: !!conversationId }
  );
  const messagesQuery = trpc.message.list.useQuery(
    { conversationId: conversationId! },
    { enabled: !!conversationId }
  );
  const usageStatsQuery = trpc.usage.getTodayStats.useQuery(undefined, {
    refetchInterval: 10000, // 每 10 秒重新獲取
  });

  // 突變
  const utils = trpc.useUtils();
  const createConversationMutation = trpc.conversation.create.useMutation();
  const [referencedPdfs, setReferencedPdfs] = useState<Array<{ id: number; title: string; category: string; pageNumber?: number }>>([]);
  
  const sendMessageMutation = trpc.message.send.useMutation({
    onSuccess: async (data) => {
      // 儲存參考講義資訊
      if (data.referencedPdfs && data.referencedPdfs.length > 0) {
        setReferencedPdfs(data.referencedPdfs);
      } else {
        setReferencedPdfs([]);
      }
      // 重新獲取使用統計
      usageStatsQuery.refetch();
    },
    onError: (error) => {
      // 如果是達到限制的錯誤，顯示特殊提示
      if (error.message.includes("已達到今日對話次數上限")) {
        toast.error(error.message, { duration: 5000 });
        // 重新獲取使用統計
        usageStatsQuery.refetch();
      } else {
        toast.error("發送訊息失敗：" + error.message);
      }
    },
  });
  const uploadFileMutation = trpc.conversation.uploadFile.useMutation();
  const transcribeMutation = trpc.voice.transcribe.useMutation();
  const deleteConversationMutation = trpc.conversation.delete.useMutation({
    onSuccess: () => {
      utils.conversation.list.invalidate();
      toast.success("對話已刪除");
      // 如果刪除的是當前對話，跳轉到首頁
      if (conversationToDelete === conversationId) {
        setLocation("/chat");
      }
      setDeleteDialogOpen(false);
      setConversationToDelete(null);
    },
    onError: (error) => {
      toast.error("刪除失敗：" + error.message);
    },
  });
  const updateTitleMutation = trpc.conversation.updateTitle.useMutation({
    onSuccess: () => {
      utils.conversation.list.invalidate();
      toast.success("對話標題已更新");
    },
    onError: (error) => {
      toast.error("更新失敗：" + error.message);
    },
  });
  const updateNicknameMutation = trpc.auth.updateNickname.useMutation({
    onSuccess: (data) => {
      utils.auth.me.invalidate(); // 重新獲取用戶資料
      toast.success(`歡迎，${data.nickname}！讓我們一起開始學習之旅。`);
      setShowNicknameDialog(false);
    },
    onError: (error) => {
      toast.error("儲存暱稱失敗：" + error.message);
    },
  });
  // const transcribeMutation = trpc.voice.transcribe.useMutation({
  //   onSuccess: (result: any) => {
  //     setMessage((prev) => prev + (prev ? ' ' : '') + result.text);
  //     toast.success('語音轉文字完成');
  //   },
  //   onError: (error: any) => {
  //     console.error('Transcription error:', error);
  //     toast.error('語音轉文字失敗，請再試一次');
  //   },
  // });

  // 檢查用戶是否有暱稱，如果沒有則顯示對話框
  useEffect(() => {
    if (user && !user.nickname) {
      setShowNicknameDialog(true);
    }
  }, [user]);

  // 自動滾動到最新訊息（僅當訊息數量改變時）
  const prevMessageCountRef = useRef<number>(0);
  useEffect(() => {
    const currentMessageCount = messagesQuery.data?.length || 0;
    if (currentMessageCount > prevMessageCountRef.current) {
      // 只有當有新訊息時才滾動
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100); // 稍微延遲，等待 DOM 更新
    }
    prevMessageCountRef.current = currentMessageCount;
  }, [messagesQuery.data?.length]);

  // 當 AI 開始思考時，自動滾動到底部（顯示載入動畫）
  useEffect(() => {
    if (sendMessageMutation.isPending) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    }
  }, [sendMessageMutation.isPending]);

  // 檢查用戶是否有暱稱，如果沒有則顯示對話框
  useEffect(() => {
    if (user && !user.nickname) {
      setShowNicknameDialog(true);
    }
  }, [user]);

  // 貼上圖片處理
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.indexOf("image") !== -1) {
          const file = item.getAsFile();
          if (file) {
            handleFileUpload([file]);
            toast.success("圖片已貼上");
          }
        }
      }
    };

    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [conversationId]);

  // 拖放處理
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFileUpload(files);
    }
  };

  // 建立新對話
  const handleNewConversation = async () => {
    try {
      const result = await createConversationMutation.mutateAsync({});
      setLocation(`/chat/${result.conversationId}`);
      conversationsQuery.refetch();
    } catch (error) {
      toast.error("建立對話失敗");
    }
  };

  // 上傳檔案
  const handleFileUpload = async (files: File[]) => {
    if (!conversationId) {
      toast.error("請先建立對話");
      return;
    }

    // 檢查檔案大小（限制16MB）
    const maxSize = 16 * 1024 * 1024;
    const oversizedFiles = files.filter((f) => f.size > maxSize);
    if (oversizedFiles.length > 0) {
      toast.error(`檔案 ${oversizedFiles[0].name} 超過16MB限制`);
      return;
    }

    // 前端檔案類型和限制檢查
    for (const file of files) {
      const fileName = file.name.toLowerCase();
      const fileType = file.type;
      const fileSize = file.size;

      // 檢查檔案類型
      const allowedTypes = [
        'image/jpeg', 'image/png', 'image/gif', 'image/webp',
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
        'text/plain'
      ];
      
      const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.doc', '.docx', '.txt'];
      const hasValidExtension = allowedExtensions.some(ext => fileName.endsWith(ext));
      const hasValidType = allowedTypes.includes(fileType);

      if (!hasValidExtension && !hasValidType) {
        toast.error(
          `不支援的檔案類型：${file.name}\n\n` +
          `支援的格式：\n` +
          `• 圖片：JPG, PNG, GIF, WebP\n` +
          `• 文件：PDF, Word (.doc/.docx), TXT`,
          { duration: 6000 }
        );
        return;
      }

      // PDF 檔案頁數預估（基於檔案大小）
      if (fileName.endsWith('.pdf') || fileType === 'application/pdf') {
        // 一般 PDF 每頁約 50-200KB，我們使用保守估計 50KB/頁
        const estimatedPages = Math.ceil(fileSize / (50 * 1024));
        
        if (estimatedPages > 10) {
          toast.error(
            `PDF 檔案 ${file.name} 預估有 ${estimatedPages} 頁，超過 10 頁限制。\n\n` +
            `建議使用線上工具分割 PDF：\n` +
            `• iLovePDF: https://www.ilovepdf.com/zh-tw/split_pdf\n` +
            `• Smallpdf: https://smallpdf.com/tw/split-pdf\n\n` +
            `或者，請只截圖/拍照您要問的那幾頁上傳。`,
            { duration: 10000 }
          );
          return;
        }
        
        if (estimatedPages > 2) {
          toast.info(
            `此 PDF 有約 ${estimatedPages} 頁，建議您明確指定要討論的頁數，\n` +
            `例如：「請解釋第 3-4 頁的內容」`,
            { duration: 6000 }
          );
        }
      }

      // Word 檔案字數預估（基於檔案大小）
      if (fileName.endsWith('.doc') || fileName.endsWith('.docx') || 
          fileType === 'application/msword' || 
          fileType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        // 一般 Word 文件每 1000 字約 10-20KB，我們使用保守估計 10KB/1000字
        const estimatedChars = Math.ceil(fileSize / (10 * 1024)) * 1000;
        
        if (estimatedChars > 2000) {
          toast.error(
            `Word 文件 ${file.name} 預估有 ${estimatedChars} 字，超過 2000 字限制。\n\n` +
            `請只上傳包含問題的相關段落，或截圖/拍照上傳。`,
            { duration: 8000 }
          );
          return;
        }
      }

      // TXT 檔案字數預估（基於檔案大小）
      if (fileName.endsWith('.txt') || fileType === 'text/plain') {
        // TXT 文件每個字元約 1-2 bytes（UTF-8 中文 3 bytes），我們使用保守估計 2 bytes/字
        const estimatedChars = Math.ceil(fileSize / 2);
        
        if (estimatedChars > 2000) {
          toast.error(
            `文字檔案 ${file.name} 預估有 ${estimatedChars} 字，超過 2000 字限制。\n\n` +
            `請只上傳包含問題的相關段落。`,
            { duration: 8000 }
          );
          return;
        }
      }
    }

    setSelectedFiles([...selectedFiles, ...files]);
    setIsUploadingFiles(true);

    try {
      // 使用 Promise.all 等待所有檔案上傳完成
      await Promise.all(
        files.map(file => {
          return new Promise<void>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = async (e) => {
              try {
                const base64Data = e.target?.result as string;
                const base64 = base64Data.split(",")[1];

                const result = await uploadFileMutation.mutateAsync({
                  conversationId,
                  fileData: base64,
                  fileName: file.name,
                  mimeType: file.type,
                });

                setUploadedFileIds((prev) => [...prev, result.fileId]);
                
                // 如果是 PDF 或 Word 檔案，顯示提取的文字內容
                if (file.type === 'application/pdf' || file.type.includes('word')) {
                  const previewText = result.extractedContent.length > 200 
                    ? result.extractedContent.substring(0, 200) + '...' 
                    : result.extractedContent;
                  toast.success(
                    `${file.name} 上傳成功\n\n提取的內容預覽：\n${previewText}`,
                    { duration: 8000 }
                  );
                } else {
                  toast.success(`${file.name} 上傳成功`);
                }
                resolve();
              } catch (error) {
                toast.error(`${file.name} 上傳失敗`);
                reject(error);
              }
            };
            reader.onerror = () => {
              toast.error(`${file.name} 讀取失敗`);
              reject(new Error('File read error'));
            };
            reader.readAsDataURL(file);
          });
        })
      );
    } catch (error) {
      console.error('檔案上傳錯誤:', error);
    } finally {
      setIsUploadingFiles(false);
    }
  };

  // 相機拍照
  const handleCameraCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFileUpload(Array.from(files));
    }
  };

  // 刪除對話
  const handleDeleteClick = (convId: number, e: React.MouseEvent) => {
    e.stopPropagation(); // 防止觸發對話切換
    setConversationToDelete(convId);
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = () => {
    if (conversationToDelete) {
      deleteConversationMutation.mutate({ id: conversationToDelete });
    }
  };

  // 批量刪除
  const toggleBatchMode = () => {
    setBatchMode(!batchMode);
    setSelectedConversations(new Set());
  };

  const toggleConversationSelection = (convId: number) => {
    const newSelected = new Set(selectedConversations);
    if (newSelected.has(convId)) {
      newSelected.delete(convId);
    } else {
      newSelected.add(convId);
    }
    setSelectedConversations(newSelected);
  };

  const selectAllConversations = () => {
    if (filteredConversations) {
      const allIds = new Set(filteredConversations.map(c => c.id));
      setSelectedConversations(allIds);
    }
  };

  const handleBatchDelete = () => {
    if (selectedConversations.size > 0) {
      setBatchDeleteDialogOpen(true);
    }
  };

  const handleConfirmBatchDelete = async () => {
    const idsToDelete = Array.from(selectedConversations);
    for (const id of idsToDelete) {
      await deleteConversationMutation.mutateAsync({ id });
    }
    setBatchDeleteDialogOpen(false);
    setBatchMode(false);
    setSelectedConversations(new Set());
    toast.success(`已刪除 ${idsToDelete.length} 個對話`);
  };

  // 重命名對話
  const handleEditClick = (convId: number, currentTitle: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingConversationId(convId);
    setEditingTitle(currentTitle);
  };

  const handleSaveTitle = async (convId: number) => {
    if (editingTitle.trim()) {
      await updateTitleMutation.mutateAsync({ id: convId, title: editingTitle.trim() });
      setEditingConversationId(null);
      setEditingTitle("");
    }
  };

  const handleCancelEdit = () => {
    setEditingConversationId(null);
    setEditingTitle("");
  };

  // 錄音功能已移除，統一使用 VoiceRecorder 組件

  // 語音轉文字
  const handleAudioTranscription = async (audioBlob: Blob) => {
    try {
      toast.info('正在轉換語音為文字...');
      
      // 將 audio blob 轉換為 base64
      const reader = new FileReader();
      reader.onload = async (e) => {
        const base64Data = e.target?.result as string;
        const base64 = base64Data.split(',')[1];

        // 使用 tRPC mutation 進行語音識別
        const result = await transcribeMutation.mutateAsync({
          audioBase64: base64,
          filename: `recording-${Date.now()}.webm`,
        });
        
        if (result.success) {
          // 將識別的文字填入輸入框
          setMessage(result.text);
          toast.success('語音轉文字完成');
        } else {
          toast.error('語音識別失敗');
        }
      };
      reader.readAsDataURL(audioBlob);
    } catch (error) {
      console.error('Error handling audio:', error);
      toast.error('處理語音檔案失敗');
    }
  };

  // 發送訊息（串流模式）
  const sendMessageWithStream = async (params: {
    conversationId: number;
    content: string;
    aiModel: string;
    teachingMode: string;
    hintLevel?: string;
    attachments?: Array<{ fileId: number; fileName: string; fileUrl: string; mimeType: string }>;
  }) => {
    setIsStreaming(true);
    setStreamingMessage("");

    try {
      const response = await fetch("/api/stream/message", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(params),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error("No reader available");
      }

      let accumulatedMessage = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = line.slice(6);
            if (data === "[DONE]") {
              setIsStreaming(false);
              // 重新獲取訊息列表
              messagesQuery.refetch();
              conversationsQuery.refetch();
              usageStatsQuery.refetch();
              return;
            }

            try {
              const parsed = JSON.parse(data);
              if (parsed.content) {
                accumulatedMessage += parsed.content;
                setStreamingMessage(accumulatedMessage);
                // 自動滾動到底部
                setTimeout(() => {
                  messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
                }, 50);
              }
              if (parsed.referencedPdfs) {
                setReferencedPdfs(parsed.referencedPdfs);
              }
            } catch (e) {
              console.error("Failed to parse SSE data:", e);
            }
          }
        }
      }
    } catch (error) {
      console.error("Stream error:", error);
      toast.error("串流回應失敗，請重試");
      setIsStreaming(false);
      setStreamingMessage("");
    }
  };

  // 發送訊息
  const handleSendMessage = async (customMessage?: string) => {
    // 如果有自訂訊息，直接使用；否則使用輸入框的內容
    const messageToSend = customMessage !== undefined ? customMessage : message;
    
    // 驗證：至少要有文字或圖片
    if (!messageToSend.trim() && selectedFiles.length === 0) {
      toast.error("請輸入訊息或上傳圖片");
      return;
    }
    if (!conversationId) {
      toast.error("請先建立對話");
      return;
    }

    // 如果只有圖片沒有文字，使用預設文字
    const content = messageToSend.trim() || (selectedFiles.length > 0 ? "請幫我看看這張圖片" : "");
    const attachments = uploadedFileIds.map((fileId, index) => ({
      fileId,
      fileName: selectedFiles[index]?.name || "file",
      fileUrl: "",
      mimeType: selectedFiles[index]?.type || "application/octet-stream",
    }));

    setMessage("");
    setSelectedFiles([]);
    setUploadedFileIds([]);

    try {
      // 使用串流模式發送訊息
      await sendMessageWithStream({
        conversationId,
        content,
        aiModel,
        teachingMode,
        hintLevel: hintLevel !== "none" ? hintLevel : undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
      });

      // 重置提示級別
      setHintLevel("none");
    } catch (error) {
      toast.error("發送訊息失敗");
    }
  };

  // 搜尋對話
  const filteredConversations = conversationsQuery.data?.filter((conv) =>
    conv.title?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // 登入檢查：未登入時跳轉到登入頁面
  useEffect(() => {
    if (!user) {
      // 跳轉到 Manus OAuth 登入頁面
      window.location.href = getLoginUrl();
    }
  }, [user]);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">正在跳轉到登入頁面...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background">
      {/* 遮罩層（手機版） */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden" 
          onClick={() => setSidebarOpen(false)}
        />
      )}
      
      {/* 側邊欄 */}
      <div className={`w-80 border-r border-border flex flex-col h-screen overflow-hidden transition-transform duration-300 md:translate-x-0 ${
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      } fixed md:relative md:z-0 z-50 bg-background`}>
        {/* 側邊欄標題 */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">iBrain智能助教</h2>
            <div className="flex gap-2">
              <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSidebarOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setLocation("/")}>
                <Home className="w-4 h-4" />
                </Button>
            </div>
          </div>
          <Button onClick={handleNewConversation} className="w-full" disabled={createConversationMutation.isPending}>
            <PlusCircle className="w-4 h-4 mr-2" />
            新對話
          </Button>
        </div>

        {/* 搜尋框 */}
        <div className="p-4 border-b border-border">
          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="搜尋對話..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          {/* 批量操作按鈕 */}
          <div className="flex gap-2">
            <Button
              variant={batchMode ? "secondary" : "outline"}
              size="sm"
              onClick={toggleBatchMode}
              className="flex-1"
            >
              {batchMode ? "取消選擇" : "批量管理"}
            </Button>
            {batchMode && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={selectAllConversations}
                  disabled={!filteredConversations || filteredConversations.length === 0}
                >
                  全選
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleBatchDelete}
                  disabled={selectedConversations.size === 0}
                >
                  <Trash2 className="w-4 h-4 mr-1" />
                  刪除 ({selectedConversations.size})
                </Button>
              </>
            )}
          </div>
        </div>

        {/* 對話列表 */}
        <div className="flex-1 overflow-y-auto">
          {conversationsQuery.isLoading ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : filteredConversations && filteredConversations.length > 0 ? (
            <div className="p-2">
              {filteredConversations.map((conv) => (
                <div key={conv.id} className="relative group flex items-start gap-2 mb-1">
                  {/* 批量選擇 checkbox */}
                  {batchMode && (
                    <div className="pt-3">
                      <Checkbox
                        checked={selectedConversations.has(conv.id)}
                        onCheckedChange={() => toggleConversationSelection(conv.id)}
                      />
                    </div>
                  )}
                  
                  {/* 對話內容 */}
                  <div className="flex-1 relative">
                    <Button
                      variant={conversationId === conv.id ? "secondary" : "ghost"}
                      className="w-full justify-start h-auto py-3 pr-20 min-h-[3rem]"
                      onClick={() => !batchMode && setLocation(`/chat/${conv.id}`)}
                      disabled={batchMode}
                    >
                      <MessageSquare className="w-4 h-4 mr-2 flex-shrink-0 mt-0.5" />
                      <div className="flex-1 text-left min-w-0">
                        {editingConversationId === conv.id ? (
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <Input
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              className="h-7 text-sm"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  handleSaveTitle(conv.id);
                                } else if (e.key === "Escape") {
                                  handleCancelEdit();
                                }
                              }}
                            />
                          </div>
                        ) : (
                          <>
                            <p className="text-sm font-medium whitespace-normal break-words">{conv.title || "新對話"}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {new Date(conv.lastMessageAt).toLocaleDateString("zh-TW")}
                            </p>
                          </>
                        )}
                      </div>
                    </Button>
                    
                    {/* 操作按鈕 */}
                    {!batchMode && (
                      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-1">
                        {editingConversationId === conv.id ? (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 hover:bg-green-500/10"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSaveTitle(conv.id);
                              }}
                              title="保存"
                            >
                              <Check className="w-4 h-4 text-green-600" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 hover:bg-muted"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCancelEdit();
                              }}
                              title="取消"
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 hover:bg-blue-500/10"
                              onClick={(e) => handleEditClick(conv.id, conv.title || "新對話", e)}
                              title="重命名"
                            >
                              <Edit2 className="w-4 h-4 text-blue-600" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 hover:bg-destructive/10"
                              onClick={(e) => handleDeleteClick(conv.id, e)}
                              title="刪除對話"
                            >
                              <Trash2 className="w-4 h-4 text-destructive" />
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center p-8 text-center">
              <MessageSquare className="w-12 h-12 text-muted-foreground mb-4" />
              <p className="text-sm text-muted-foreground">還沒有對話記錄</p>
            </div>
          )}
        </div>
      </div>

      {/* 對話區域 */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* 文字輪播 Banner */}
        <TextBannerCarousel />
        
        {conversationId ? (
          <>
            {/* 對話標題 */}
            <div className="p-4 border-b border-border flex items-center gap-3">
              <Button 
                variant="ghost" 
                size="icon" 
                className="md:hidden" 
                onClick={() => setSidebarOpen(true)}
              >
                <Menu className="w-5 h-5" />
              </Button>
              <div className="flex-1">
                <h1 className="text-xl font-semibold">{conversationQuery.data?.title || "新對話"}</h1>
                {conversationQuery.data?.subject && (
                  <p className="text-sm text-muted-foreground">{conversationQuery.data.subject}</p>
                )}
              </div>
              {/* 教學模式選擇器 */}
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground hidden md:inline">教學模式:</span>
                <Select value={teachingMode} onValueChange={(v: "direct" | "socratic") => setTeachingMode(v)}>
                  <SelectTrigger className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="socratic">
                      <div className="flex items-center gap-2">
                        <Bot className="w-4 h-4" />
                        <span>🎯 引導式教學</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="direct">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4" />
                        <span>💡 直接解答</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* 訊息列表 */}
            <div
              ref={chatAreaRef}
              className={`flex-1 overflow-auto relative ${isDragging ? "bg-primary/5" : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {isDragging && (
                <div className="absolute inset-0 flex items-center justify-center bg-primary/10 border-2 border-dashed border-primary z-10">
                  <div className="text-center">
                    <Upload className="w-16 h-16 mx-auto mb-4 text-primary" />
                    <p className="text-lg font-semibold">拖放檔案到這裡</p>
                    <p className="text-sm text-muted-foreground">支援圖片、PDF、Word、TXT</p>
                  </div>
                </div>
              )}

              <div className="h-full p-4 pb-[300px] md:pb-32">
                {messagesQuery.isLoading ? (
                  <div className="flex items-center justify-center h-full">
                    <Loader2 className="w-8 h-8 animate-spin" />
                  </div>
                ) : messagesQuery.data && messagesQuery.data.length > 0 ? (
                  <div className="space-y-4 max-w-4xl mx-auto">
                    {messagesQuery.data.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                      >
                        <div className="flex flex-col gap-1 max-w-[80%]">
                          {/* 用戶暱稱標籤 */}
                          {msg.role === "user" && (
                            <div className="flex justify-end">
                              <span className="text-xs text-muted-foreground px-2">
                                {user?.name || "學習者"}
                              </span>
                            </div>
                          )}
                          <Card
                            className={`p-4 ${
                              msg.role === "user"
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted"
                            }`} style={{paddingTop: '0px', borderRadius: '19px'}}
                          >
                            <div className="flex items-start gap-2 mb-2">
                              {msg.role === "assistant" && (
                                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                    <>
                                    <Cloud className="w-3 h-3" />
                                    <span>Manus AI (gemini-2.5-flash)</span>
                                  </>
                                </div>
                              )}
                            </div>
                          {/* 附件預覽（圖片） */}
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="mt-3 space-y-2">
                              {msg.attachments.map((att, idx) => {
                                const isImage = att.mimeType?.startsWith('image/');
                                const imageKey = `${msg.id}-${idx}`;
                                const rotation = imageRotations[imageKey] || 0;
                                return isImage && att.fileUrl ? (
                                  <div key={idx} className="relative group">
                                    <div className="relative inline-block">
                                      <img 
                                        src={att.fileUrl} 
                                        alt={att.fileName}
                                        className="max-w-full max-h-64 rounded-lg border border-border cursor-pointer hover:opacity-90 transition-all"
                                        style={{ transform: `rotate(${rotation}deg)` }}
                                        onClick={() => window.open(att.fileUrl, '_blank')}
                                      />
                                      <Button
                                        size="icon"
                                        variant="secondary"
                                        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          rotateImage(imageKey);
                                        }}
                                      >
                                        <RotateCw className="w-4 h-4" />
                                      </Button>
                                    </div>
                                    <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                      <FileText className="w-3 h-3" />
                                      <span>{att.fileName}</span>
                                    </div>
                                  </div>
                                ) : (
                                  <div key={idx} className="flex items-center gap-2 text-xs">
                                    <FileText className="w-3 h-3" />
                                    <span>{att.fileName}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          <MarkdownWithMath>{msg.content}</MarkdownWithMath>
                          
                          {/* 參考講義（僅管理員可見） */}
                          {msg.role === "assistant" && 
                           messagesQuery.data && 
                           msg.id === messagesQuery.data[messagesQuery.data.length - 1]?.id && 
                           referencedPdfs.length > 0 && 
                           user?.role === "admin" && (
                            <div className="mt-4 pt-4 border-t border-border">
                              <div className="flex items-center gap-2 mb-2">
                                <FileText className="w-4 h-4 text-muted-foreground" />
                                <span className="text-sm font-medium text-muted-foreground">參考講義</span>
                              </div>
                              <div className="space-y-2">
                                {referencedPdfs.map((pdf) => (
                                   <div
                                    key={`${pdf.id}-${pdf.pageNumber || 0}`}
                                    onClick={() => setLocation(`/pdf/${pdf.id}${pdf.pageNumber ? `?page=${pdf.pageNumber}` : ''}`)}
                                    className="block p-3 rounded-lg bg-accent/50 hover:bg-accent transition-colors cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2">
                                      <FileText className="w-4 h-4 text-primary" />
                                      <span className="text-sm font-medium">{pdf.title}</span>
                                      {pdf.pageNumber && (
                                        <span className="text-xs font-semibold text-primary">第 {pdf.pageNumber} 頁</span>
                                      )}
                                      <span className="text-xs text-muted-foreground">({pdf.category})</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          </Card>
                        </div>
                      </div>
                    ))}
                    
                    {/* 串流訊息顯示 */}
                    {isStreaming && streamingMessage && (
                      <div className="flex justify-start">
                        <div className="flex flex-col gap-1 max-w-[80%]">
                          <Card className="p-4 bg-muted" style={{paddingTop: '0px', borderRadius: '19px'}}>
                            <div className="flex items-start gap-2 mb-2">
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Cloud className="w-3 h-3" />
                                <span>Manus AI (gemini-2.5-flash)</span>
                              </div>
                            </div>
                            <MarkdownWithMath>{streamingMessage}</MarkdownWithMath>
                            {/* 打字機游標 */}
                            <span className="inline-block w-2 h-4 bg-primary animate-pulse ml-1" />
                          </Card>
                        </div>
                      </div>
                    )}
                    
                    {/* AI 正在思考的載入動畫（只在未串流時顯示） */}
                    {!isStreaming && sendMessageMutation.isPending && (
                      <div className="flex gap-3 mb-4">
                        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                          <Bot className="w-5 h-5 text-primary" />
                        </div>
                        <Card className="flex-1 p-4">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span className="text-sm">
                              {user?.role === "admin" ? "AI 正在搜尋知識庫並思考中..." : "AI 正在思考中..."}
                            </span>
                          </div>
                        </Card>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-center">
                    <Bot className="w-16 h-16 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">開始對話</h3>
                    <p className="text-sm text-muted-foreground max-w-md mb-4">
                      上傳題目或直接輸入問題，AI會幫助你解答學習上的疑問
                    </p>
                    <div className="flex gap-2 text-xs text-muted-foreground">
                      <span>💡 支援拖放檔案</span>
                      <span>📋 支援Ctrl+V貼上圖片</span>
                      <span>📸 支援相機拍照</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 輸入區域 */}
            <div className="border-t border-border p-4 bg-background flex-shrink-0" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>
              {/* 提示系統 */}
              {teachingMode === "socratic" && (
                <div className="mb-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">需要幫助？</span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-xs px-2 py-0"
                      onClick={() => {
                        if (!conversationId) {
                          toast.error("請先建立對話");
                          return;
                        }
                        setHintLevel("subtle");
                        handleSendMessage("👁️ 小提示");
                      }}
                    >
                      👁️ 小提示
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-xs px-2 py-0"
                      onClick={() => {
                        if (!conversationId) {
                          toast.error("請先建立對話");
                          return;
                        }
                        setHintLevel("medium");
                        handleSendMessage("👋 幫更多");
                      }}
                    >
                      👋 幫更多
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-xs px-2 py-0"
                      onClick={() => {
                        if (!conversationId) {
                          toast.error("請先建立對話");
                          return;
                        }
                        setHintLevel("detailed");
                        handleSendMessage("📖 引導我");
                      }}
                    >
                      📖 引導我
                    </Button>
                  </div>
                </div>
              )}

              {/* 已選檔案 */}
              {selectedFiles.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {selectedFiles.map((file, idx) => {
                    const isImage = file.type.startsWith('image/');
                    const previewUrl = isImage ? URL.createObjectURL(file) : null;
                    
                    return (
                      <div key={idx} className="relative group">
                        <div className="flex items-center gap-2 bg-muted px-3 py-2 rounded-lg text-sm border border-border hover:border-primary transition-colors">
                          {isImage && previewUrl ? (
                            <img 
                              src={previewUrl} 
                              alt={file.name}
                              className="w-12 h-12 object-cover rounded cursor-pointer hover:opacity-80 transition-opacity"
                              onClick={() => setPreviewImage(previewUrl)}
                            />
                          ) : (
                            <div className="w-12 h-12 flex items-center justify-center bg-background rounded">
                              <FileText className="w-6 h-6 text-muted-foreground" />
                            </div>
                          )}
                          <div className="flex flex-col min-w-0">
                            <span className="font-medium truncate max-w-[150px]" title={file.name}>
                              {file.name}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {(file.size / 1024).toFixed(1)} KB
                            </span>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 ml-2"
                            onClick={() => {
                              setSelectedFiles(selectedFiles.filter((_, i) => i !== idx));
                              setUploadedFileIds(uploadedFileIds.filter((_, i) => i !== idx));
                            }}
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 輸入框 */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.txt"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    handleFileUpload(Array.from(e.target.files));
                    // 重置 input value 以支援連續上傳相同檔案
                    e.target.value = '';
                  }
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleCameraCapture}
              />
              {/* 音波視覺效果已移至 VoiceRecorder 組件 */}
              
              {/* 剩餘次數顯示 */}
              {usageStatsQuery.data && (
                <div className="mb-2 text-sm text-muted-foreground flex items-center justify-between">
                  <span>
                    今日已使用 <span className="font-semibold text-foreground">{usageStatsQuery.data.limit.currentCount}</span> / {usageStatsQuery.data.limit.limit} 次對話
                    {usageStatsQuery.data.limit.remaining <= 5 && usageStatsQuery.data.limit.remaining > 0 && (
                      <span className="ml-2 text-orange-500">（剩餘 {usageStatsQuery.data.limit.remaining} 次）</span>
                    )}
                  </span>
                  {usageStatsQuery.data.subscriptionPlan === "free" && (
                    <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => toast.info("升級功能即將推出，敷請期待！")}>
                      升級到付費方案
                    </Button>
                  )}
                </div>
              )}
              
              {/* 輸入訊息框（獨立一行） */}
              <div className="mb-2">
                <Textarea
                  placeholder={isUploadingFiles ? "檔案上傳中，請稍候..." : "輸入訊息... (Ctrl+V可貼上圖片，Shift+Enter換行)"}
                  value={message}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                    setMessage(e.target.value);
                    // 自動調整高度
                    e.target.style.height = 'auto';
                    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px';
                  }}
                  onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  onFocus={() => {
                    // 當用戶點擊輸入框時，自動滾動到最底部
                    // 使用 setTimeout 確保鍵盤彈出後再滾動
                    setTimeout(() => {
                      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
                    }, 300);
                  }}
                  disabled={sendMessageMutation.isPending || isUploadingFiles}
                  className="w-full min-h-[40px] max-h-[200px] resize-none"
                  rows={1}
                />
              </div>
              
              {/* 功能按鈕列（獨立一行） */}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={false}
                  title="上傳檔案"
                >
                  {false ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => cameraInputRef.current?.click()}
                  title="拍照"
                >
                  <Camera className="w-4 h-4" />
                </Button>
                {/* 語音輸入按鈕（按住說話） */}
                <VoiceRecorder
                  onTranscript={(text) => {
                    // 將識別的文字填入輸入框
                    setMessage(text);
                    // 自動發送訊息
                    handleSendMessage(text);
                  }}
                  onError={(error) => {
                    toast.error(error);
                  }}
                />

                <div className="flex-1" />
                <Button
                  onClick={() => handleSendMessage()}
                  disabled={sendMessageMutation.isPending || (!message.trim() && selectedFiles.length === 0) || isUploadingFiles}
                  title={isUploadingFiles ? "檔案上傳中，請稍候..." : "發送訊息"}
                >
                  {sendMessageMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            {conversationQuery.isLoading ? (
              <div className="flex flex-col items-center gap-4">
                <Loader2 className="w-12 h-12 text-primary animate-spin" />
                <p className="text-sm text-muted-foreground">載入對話中...</p>
              </div>
            ) : conversationQuery.isError ? (
              <div className="flex flex-col items-center gap-4">
                <MessageSquare className="w-20 h-20 text-muted-foreground mb-2" />
                <h3 className="text-lg font-semibold text-destructive">載入失敗</h3>
                <p className="text-sm text-muted-foreground">無法載入對話，請重新整理頁面</p>
                <Button onClick={() => conversationQuery.refetch()} variant="outline">
                  <RotateCw className="w-4 h-4 mr-2" />
                  重試
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <MessageSquare className="w-20 h-20 text-muted-foreground mb-6" />
                <h2 className="text-2xl font-bold mb-2">歡迎使用iBrain智能助教</h2>
                <p className="text-muted-foreground mb-6 max-w-md">
                  選擇左側的對話或建立新對話開始學習
                </p>
                <Button onClick={handleNewConversation} size="lg">
                  <PlusCircle className="w-5 h-5 mr-2" />
                  開始新對話
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 刪除確認對話框 */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除對話</AlertDialogTitle>
            <AlertDialogDescription>
              此操作無法復原。刪除後，此對話的所有訊息都將永久刪除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 批量刪除確認對話框 */}
      <AlertDialog open={batchDeleteDialogOpen} onOpenChange={setBatchDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認批量刪除</AlertDialogTitle>
            <AlertDialogDescription>
              您即將刪除 {selectedConversations.size} 個對話。此操作無法復原，所有選中對話的訊息都將永久刪除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmBatchDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              刪除 {selectedConversations.size} 個對話
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 圖片預覽 Dialog */}
      <Dialog open={previewImage !== null} onOpenChange={() => setPreviewImage(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>圖片預覽</DialogTitle>
          </DialogHeader>
          {previewImage && (
            <div className="flex items-center justify-center p-4">
              <img 
                src={previewImage} 
                alt="預覽" 
                className="max-w-full max-h-[70vh] object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 暱稱詢問對話框 */}
      <NicknameDialog
        open={showNicknameDialog}
        onNicknameSet={(nickname) => updateNicknameMutation.mutate({ nickname })}
        isLoading={updateNicknameMutation.isPending}
      />
    </div>
  );
}
