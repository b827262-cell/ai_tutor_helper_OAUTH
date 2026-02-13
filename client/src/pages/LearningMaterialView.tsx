/**
 * PDF 學習頁面（分割畫面）
 * 左側：PDF 閱讀器（支援翻頁）
 * 右側：AI 學習助教對話框（支援貼上圖片、快捷按鈕）
 */

import { useState, useRef, useEffect } from "react";
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Send,
  HelpCircle,
  BookOpen,
  Target,
  Image as ImageIcon,
  Save,
  ZoomIn,
  ZoomOut,
  Trash2,
  Scissors,
  RotateCw,
  Eraser,
  Download,
  X,
  Check,
  PanelLeftClose,
  PanelRightClose,
  Columns2,
  Settings,
} from "lucide-react";
import html2canvas from "html2canvas";
import { Streamdown } from "streamdown";
import PdfViewerWithCrop from "@/components/PdfViewerWithCrop";
import * as pdfjs from "pdfjs-dist";

// 設置 PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface Message {
  role: "user" | "assistant";
  content: string;
  image?: string; // Base64 圖片
}

export default function LearningMaterialView() {
  const [, params] = useRoute("/learning/:id");
  const materialId = params?.id ? parseInt(params.id) : 0;

  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.3); // PDF 縮放比例（預設 130%）
  const [viewMode, setViewMode] = useState<'split' | 'pdf-only' | 'chat-only'>('split'); // 顯示模式
  
  // AI 回應設定
  const [responseMode, setResponseMode] = useState<'streaming' | 'complete'>(() => {
    return (localStorage.getItem('aiResponseMode') as 'streaming' | 'complete') || 'streaming';
  });
  const [streamingSpeed, setStreamingSpeed] = useState<'slow' | 'normal' | 'fast'>(() => {
    return (localStorage.getItem('aiStreamingSpeed') as 'slow' | 'normal' | 'fast') || 'normal';
  });
  const [showSettings, setShowSettings] = useState(false);
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pastedImage, setPastedImage] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // 截圖相關 state
  const [cropMode, setCropMode] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const confirmCropRef = useRef<(() => void) | null>(null);
  const [isScreenshotMode, setIsScreenshotMode] = useState(false);
  const [selectionStart, setSelectionStart] = useState<{ x: number; y: number } | null>(null);
  const [selectionEnd, setSelectionEnd] = useState<{ x: number; y: number } | null>(null);
  const [screenshotImage, setScreenshotImage] = useState<string | null>(null);
  const [isEditingScreenshot, setIsEditingScreenshot] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [isCropping, setIsCropping] = useState(false); // 裁切模式
  const [isDragging, setIsDragging] = useState(false); // 正在拖曳
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null);
  const [cropEnd, setCropEnd] = useState<{ x: number; y: number } | null>(null);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const cropImageRef = useRef<HTMLImageElement>(null);

  // 獲取學習資料詳情
  const { data: materialData } = trpc.learningMaterials.getById.useQuery({ id: materialId });

  // 獲取對話記錄
  const { data: conversationData } = trpc.learningMaterials.getConversation.useQuery({
    materialId,
  });

  // 保存對話記錄 mutation
  const saveConversationMutation = trpc.learningMaterials.saveConversation.useMutation({
    onSuccess: () => {
      toast.success("對話記錄已保存");
    },
    onError: (error) => {
      toast.error(`保存失敗：${error.message}`);
    },
  });

  // 載入對話記錄
  useEffect(() => {
    if (conversationData?.conversation) {
      const savedMessages = conversationData.conversation.conversationData as Message[];
      if (savedMessages && Array.isArray(savedMessages)) {
        setMessages(savedMessages);
      }
      if (conversationData.conversation.pageNumber) {
        setPageNumber(conversationData.conversation.pageNumber);
      }
    }
  }, [conversationData]);

  // 自動保存對話記錄（頁面離開時）
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (messages.length > 0) {
        saveConversation();
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [messages]);

  // 自動滾動到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // PDF 載入完成
  function onDocumentLoadSuccess({ numPages }: { numPages: number }) {
    setNumPages(numPages);
  }

  // 上一頁
  function goToPrevPage() {
    setPageNumber((prev) => Math.max(prev - 1, 1));
  }

  // 下一頁
  function goToNextPage() {
    setPageNumber((prev) => Math.min(prev + 1, numPages));
  }

  // 處理鍵盤事件（左右鍵翻頁、+/- 鍵縮放）
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // 左右箭頭鍵翻頁
      if (e.key === "ArrowLeft") {
        goToPrevPage();
      } else if (e.key === "ArrowRight") {
        goToNextPage();
      }
      // + 鍵放大（支援 + 和 =）
      else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setScale((prev) => Math.min(2.0, prev + 0.1));
      }
      // - 鍵縮小
      else if (e.key === "-") {
        e.preventDefault();
        setScale((prev) => Math.max(0.5, prev - 0.1));
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [numPages]);

  // 處理貼上圖片
  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.indexOf("image") !== -1) {
        const file = item.getAsFile();
        if (file) {
          const reader = new FileReader();
          reader.onload = (event) => {
            const base64 = event.target?.result as string;
            setPastedImage(base64);
            toast.success("圖片已貼上，可以開始提問");
          };
          reader.readAsDataURL(file);
        }
        break;
      }
    }
  }

  // 發送訊息（支援流式和完整回應模式）
  async function sendMessage(quickPrompt?: string) {
    const messageContent = quickPrompt || input.trim();
    if (!messageContent && !pastedImage) {
      toast.error("請輸入問題或貼上圖片");
      return;
    }

    const userMessage: Message = {
      role: "user",
      content: messageContent,
      image: pastedImage || undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setPastedImage(null);
    setIsStreaming(true);

    // 使用 EventSource 接收流式回應
    try {
      const response = await fetch("/api/stream/learning-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          materialId,
          message: messageContent,
          image: pastedImage || undefined,
          conversationHistory: messages.map((msg) => ({
            role: msg.role,
            content: msg.content,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error("網路請求失敗");
      }

      // 讀取流式回應
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantContent = "";

      // 添加一個空的 assistant 訊息
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "" },
      ]);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("event: ")) {
            const event = line.substring(7).trim();
            if (event === "done") {
              setIsStreaming(false);
              break;
            } else if (event === "error") {
              setIsStreaming(false);
              toast.error("AI 對話失敗");
              break;
            }
          } else if (line.startsWith("data: ")) {
            const data = JSON.parse(line.substring(6));
            if (data.content) {
              assistantContent += data.content;
              
              // 完整回應模式：不更新中間狀態，等待完成後一次顯示
              if (responseMode === 'complete') {
                // 不做任何事，等待 done 事件
                continue;
              }
              
              // 流式回應模式：根據速度設定更新
              const speedDelay = streamingSpeed === 'slow' ? 100 : streamingSpeed === 'fast' ? 0 : 30;
              
              if (speedDelay > 0) {
                await new Promise(resolve => setTimeout(resolve, speedDelay));
              }
              
              // 更新最後一個訊息
              setMessages((prev) => {
                const newMessages = [...prev];
                newMessages[newMessages.length - 1].content = assistantContent;
                return newMessages;
              });
            }
          }
        }
      }
      
      // 完整回應模式：在所有內容接收完成後，一次性更新
      if (responseMode === 'complete' && assistantContent) {
        setMessages((prev) => {
          const newMessages = [...prev];
          newMessages[newMessages.length - 1].content = assistantContent;
          return newMessages;
        });
      }

      setIsStreaming(false);
    } catch (error: any) {
      console.error("流式回應錯誤:", error);
      toast.error(`AI 對話失敗：${error.message}`);
      setIsStreaming(false);
    }
  }

  // 快捷按鈕
  const quickButtons = [
    { icon: HelpCircle, label: "不懂，請簡單說明", prompt: "我不太懂這部分內容，可以用更簡單的方式說明嗎？" },
    { icon: BookOpen, label: "延伸學習", prompt: "這個主題有哪些延伸學習的內容？可以推薦相關資源嗎？" },
    { icon: Target, label: "知識點建立", prompt: "請幫我整理這個主題的重點知識點，建立知識架構。" },
  ];

  // 保存對話記錄
  function saveConversation() {
    saveConversationMutation.mutate({
      materialId,
      pageNumber,
      conversationData: messages,
    });
  }

  // 處理截圖完成（從 PdfViewerWithCrop 組件回傳）
  async function handleCropComplete(imageBlob: Blob) {
    try {
      // 扣除 1 點（截圖功能）
      const deductResult = await trpc.credits.deductCredits.mutateAsync({
        amount: 1,
        type: 'learning_screenshot',
        description: '資料學習截圖',
      });
      
      if (!deductResult.success) {
        toast.error('點數不足，無法使用截圖功能');
        setCropMode(false);
        return;
      }
      // 將 Blob 轉換為 base64
      const reader = new FileReader();
      const base64Data = await new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const result = reader.result as string;
          resolve(result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(imageBlob);
      });
      
      // 自動貼到對話框
      setPastedImage(base64Data);
      setCropMode(false); // 關閉截圖模式
      toast.success('截圖已添加到對話框，可以開始提問');
      
      // 等待一小段時間讓 DOM 更新，然後滾動到對話框並聚焦
      setTimeout(() => {
        // 滾動到輸入框
        textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // 聚焦到輸入框
        textareaRef.current?.focus();
      }, 100);
    } catch (error) {
      console.error('處理截圖失敗:', error);
      toast.error('處理截圖失敗，請再試一次');
    }
  }
  
  // 截圖功能：截取當前 PDF 頁面（舊版，保留作為備用）
  async function handleScreenshot() {
    const pdfElement = document.querySelector('.react-pdf__Page') as HTMLElement;
    if (!pdfElement) {
      toast.error('無法截取 PDF 頁面');
      return;
    }

    try {
      // 使用 canvas API 直接截取 PDF 頁面，避免 OKLCH 顏色問題
      const pdfCanvas = pdfElement.querySelector('canvas') as HTMLCanvasElement;
      if (!pdfCanvas) {
        toast.error('無法找到 PDF 畫布');
        return;
      }

      // 直接使用 PDF 的 canvas 轉換為圖片
      const imageData = pdfCanvas.toDataURL('image/png');
      setScreenshotImage(imageData);
      setIsEditingScreenshot(true);
      setRotation(0);
      toast.success('截圖成功！請編輯後確認');
    } catch (error) {
      console.error('截圖失敗:', error);
      toast.error('截圖失敗，請再試一次');
    }
  }

  // 旋轉截圖
  function rotateScreenshot() {
    setRotation((prev) => (prev + 90) % 360);
  }

  // 確認截圖（傳送給 AI）
  function confirmScreenshot() {
    if (screenshotImage) {
      setPastedImage(screenshotImage);
      setIsEditingScreenshot(false);
      setScreenshotImage(null);
      toast.success('截圖已添加到對話框');
    }
  }

  // 取消截圖
  function cancelScreenshot() {
    setIsEditingScreenshot(false);
    setScreenshotImage(null);
    setRotation(0);
    setIsCropping(false);
    setCropStart(null);
    setCropEnd(null);
  }

  // 進入裁切模式
  function enterCropMode() {
    if (!cropImageRef.current) return;
    
    // 獲取圖片尺寸
    const rect = cropImageRef.current.getBoundingClientRect();
    const imgWidth = rect.width;
    const imgHeight = rect.height;
    
    // 根據圖片寬高比動態調整裁切框大小
    // 確保四周至少有 15% 的邊距，裁切框最大 70%
    const aspectRatio = imgWidth / imgHeight;
    let cropRatio;
    
    if (aspectRatio > 1.5) {
      // 橫向圖片（寬 > 高）：使用 70% 大小
      cropRatio = 0.7;
    } else if (aspectRatio < 0.67) {
      // 縱向圖片（高 > 寬）：使用 50% 大小
      cropRatio = 0.5;
    } else {
      // 接近正方形：使用 60% 大小
      cropRatio = 0.6;
    }
    
    const cropWidth = imgWidth * cropRatio;
    const cropHeight = imgHeight * cropRatio;
    const offsetX = (imgWidth - cropWidth) / 2;
    const offsetY = (imgHeight - cropHeight) / 2;
    
    setIsCropping(true);
    setCropStart({ x: offsetX, y: offsetY });
    setCropEnd({ x: offsetX + cropWidth, y: offsetY + cropHeight });
    toast.info('拖曳裁切框的邊緣或角落調整範圍');
  }

  // 裁切拖曳狀態
  const [dragHandle, setDragHandle] = useState<string | null>(null); // 'tl', 'tr', 'bl', 'br', 't', 'r', 'b', 'l', 'move'
  const [dragStartPos, setDragStartPos] = useState<{ x: number; y: number } | null>(null);
  const [originalCropBox, setOriginalCropBox] = useState<{ start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  const [isTouchMode, setIsTouchMode] = useState(false); // 是否為觸控模式

  // 判斷滑鼠/觸控位置在哪個控制點附近
  function getHandleAtPosition(mouseX: number, mouseY: number): string | null {
    if (!cropStart || !cropEnd) return null;
    
    const x1 = Math.min(cropStart.x, cropEnd.x);
    const y1 = Math.min(cropStart.y, cropEnd.y);
    const x2 = Math.max(cropStart.x, cropEnd.x);
    const y2 = Math.max(cropStart.y, cropEnd.y);
    // 觸控模式下增加感應範圍，方便手指點擊
    const threshold = isTouchMode ? 25 : 15;
    
    // 檢查四個角
    if (Math.abs(mouseX - x1) < threshold && Math.abs(mouseY - y1) < threshold) return 'tl';
    if (Math.abs(mouseX - x2) < threshold && Math.abs(mouseY - y1) < threshold) return 'tr';
    if (Math.abs(mouseX - x1) < threshold && Math.abs(mouseY - y2) < threshold) return 'bl';
    if (Math.abs(mouseX - x2) < threshold && Math.abs(mouseY - y2) < threshold) return 'br';
    
    // 檢查四條邊
    if (Math.abs(mouseY - y1) < threshold && mouseX > x1 && mouseX < x2) return 't';
    if (Math.abs(mouseY - y2) < threshold && mouseX > x1 && mouseX < x2) return 'b';
    if (Math.abs(mouseX - x1) < threshold && mouseY > y1 && mouseY < y2) return 'l';
    if (Math.abs(mouseX - x2) < threshold && mouseY > y1 && mouseY < y2) return 'r';
    
    // 檢查是否在框內（可移動整個框）
    if (mouseX > x1 && mouseX < x2 && mouseY > y1 && mouseY < y2) return 'move';
    
    return null;
  }

  // 裁切滑鼠事件
  function handleCropMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    if (!isCropping || !cropImageRef.current || !cropStart || !cropEnd) return;
    const rect = cropImageRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    const handle = getHandleAtPosition(mouseX, mouseY);
    if (handle) {
      setDragHandle(handle);
      setDragStartPos({ x: mouseX, y: mouseY });
      setOriginalCropBox({ start: { ...cropStart }, end: { ...cropEnd } });
      setIsDragging(true);
    }
  }

  function handleCropMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!isCropping || !cropImageRef.current) return;
    const rect = cropImageRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    // 更新游標樣式
    if (!isDragging && cropStart && cropEnd) {
      const handle = getHandleAtPosition(mouseX, mouseY);
      const cursorMap: Record<string, string> = {
        'tl': 'nwse-resize', 'tr': 'nesw-resize', 'bl': 'nesw-resize', 'br': 'nwse-resize',
        't': 'ns-resize', 'b': 'ns-resize', 'l': 'ew-resize', 'r': 'ew-resize',
        'move': 'move'
      };
      e.currentTarget.style.cursor = handle ? cursorMap[handle] : 'default';
    }
    
    // 拖曳調整裁切框
    if (isDragging && dragHandle && dragStartPos && originalCropBox) {
      const dx = mouseX - dragStartPos.x;
      const dy = mouseY - dragStartPos.y;
      
      let newStart = { ...originalCropBox.start };
      let newEnd = { ...originalCropBox.end };
      
      switch (dragHandle) {
        case 'tl':
          newStart.x = originalCropBox.start.x + dx;
          newStart.y = originalCropBox.start.y + dy;
          break;
        case 'tr':
          newEnd.x = originalCropBox.end.x + dx;
          newStart.y = originalCropBox.start.y + dy;
          break;
        case 'bl':
          newStart.x = originalCropBox.start.x + dx;
          newEnd.y = originalCropBox.end.y + dy;
          break;
        case 'br':
          newEnd.x = originalCropBox.end.x + dx;
          newEnd.y = originalCropBox.end.y + dy;
          break;
        case 't':
          newStart.y = originalCropBox.start.y + dy;
          break;
        case 'b':
          newEnd.y = originalCropBox.end.y + dy;
          break;
        case 'l':
          newStart.x = originalCropBox.start.x + dx;
          break;
        case 'r':
          newEnd.x = originalCropBox.end.x + dx;
          break;
        case 'move':
          newStart.x = originalCropBox.start.x + dx;
          newStart.y = originalCropBox.start.y + dy;
          newEnd.x = originalCropBox.end.x + dx;
          newEnd.y = originalCropBox.end.y + dy;
          break;
      }
      
      // 限制在圖片範圍內
      const imgWidth = rect.width;
      const imgHeight = rect.height;
      newStart.x = Math.max(0, Math.min(newStart.x, imgWidth));
      newStart.y = Math.max(0, Math.min(newStart.y, imgHeight));
      newEnd.x = Math.max(0, Math.min(newEnd.x, imgWidth));
      newEnd.y = Math.max(0, Math.min(newEnd.y, imgHeight));
      
      setCropStart(newStart);
      setCropEnd(newEnd);
    }
  }

  function handleCropMouseUp() {
    if (!isCropping) return;
    setIsDragging(false);
    setDragHandle(null);
    setDragStartPos(null);
    setOriginalCropBox(null);
  }
  
  // 裁切觸控事件（支援平板操作）
  function handleCropTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (!isCropping || !cropImageRef.current || !cropStart || !cropEnd) return;
    e.preventDefault(); // 阻止頁面滾動
    setIsTouchMode(true); // 設定為觸控模式
    
    const touch = e.touches[0];
    const rect = cropImageRef.current.getBoundingClientRect();
    const touchX = touch.clientX - rect.left;
    const touchY = touch.clientY - rect.top;
    
    const handle = getHandleAtPosition(touchX, touchY);
    if (handle) {
      setDragHandle(handle);
      setDragStartPos({ x: touchX, y: touchY });
      setOriginalCropBox({ start: { ...cropStart }, end: { ...cropEnd } });
      setIsDragging(true);
    }
  }
  
  function handleCropTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (!isCropping || !cropImageRef.current) return;
    if (!isDragging || !dragHandle || !dragStartPos || !originalCropBox) return;
    
    e.preventDefault(); // 阻止頁面滾動
    
    const touch = e.touches[0];
    const rect = cropImageRef.current.getBoundingClientRect();
    const touchX = touch.clientX - rect.left;
    const touchY = touch.clientY - rect.top;
    
    const dx = touchX - dragStartPos.x;
    const dy = touchY - dragStartPos.y;
    
    let newStart = { ...originalCropBox.start };
    let newEnd = { ...originalCropBox.end };
    
    switch (dragHandle) {
      case 'tl':
        newStart.x = originalCropBox.start.x + dx;
        newStart.y = originalCropBox.start.y + dy;
        break;
      case 'tr':
        newEnd.x = originalCropBox.end.x + dx;
        newStart.y = originalCropBox.start.y + dy;
        break;
      case 'bl':
        newStart.x = originalCropBox.start.x + dx;
        newEnd.y = originalCropBox.end.y + dy;
        break;
      case 'br':
        newEnd.x = originalCropBox.end.x + dx;
        newEnd.y = originalCropBox.end.y + dy;
        break;
      case 't':
        newStart.y = originalCropBox.start.y + dy;
        break;
      case 'b':
        newEnd.y = originalCropBox.end.y + dy;
        break;
      case 'l':
        newStart.x = originalCropBox.start.x + dx;
        break;
      case 'r':
        newEnd.x = originalCropBox.end.x + dx;
        break;
      case 'move':
        newStart.x = originalCropBox.start.x + dx;
        newStart.y = originalCropBox.start.y + dy;
        newEnd.x = originalCropBox.end.x + dx;
        newEnd.y = originalCropBox.end.y + dy;
        break;
    }
    
    // 限制在圖片範圍內
    const imgWidth = rect.width;
    const imgHeight = rect.height;
    newStart.x = Math.max(0, Math.min(newStart.x, imgWidth));
    newStart.y = Math.max(0, Math.min(newStart.y, imgHeight));
    newEnd.x = Math.max(0, Math.min(newEnd.x, imgWidth));
    newEnd.y = Math.max(0, Math.min(newEnd.y, imgHeight));
    
    setCropStart(newStart);
    setCropEnd(newEnd);
  }
  
  function handleCropTouchEnd() {
    if (!isCropping) return;
    setIsDragging(false);
    setDragHandle(null);
    setDragStartPos(null);
    setOriginalCropBox(null);
  }

  // 確認裁切
  async function confirmCrop() {
    if (!screenshotImage || !cropStart || !cropEnd) {
      toast.error('請先框選裁切區域');
      return;
    }

    try {
      // 計算裁切區域
      const x = Math.min(cropStart.x, cropEnd.x);
      const y = Math.min(cropStart.y, cropEnd.y);
      const width = Math.abs(cropEnd.x - cropStart.x);
      const height = Math.abs(cropEnd.y - cropStart.y);

      // 創建 canvas 進行裁切
      const img = new Image();
      img.src = screenshotImage;
      await new Promise((resolve) => {
        img.onload = resolve;
      });

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        toast.error('裁切失敗');
        return;
      }

      // 裁切圖片
      ctx.drawImage(img, x, y, width, height, 0, 0, width, height);
      const croppedImage = canvas.toDataURL('image/png');

      // 更新截圖
      setScreenshotImage(croppedImage);
      setIsCropping(false);
      setCropStart(null);
      setCropEnd(null);
      toast.success('裁切成功！');
    } catch (error) {
      console.error('裁切失敗:', error);
      toast.error('裁切失敗，請再試一次');
    }
  }

  // 取消裁切
  function cancelCrop() {
    setIsCropping(false);
    setIsDragging(false);
    setCropStart(null);
    setCropEnd(null);
  }

  if (!materialData?.material) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <p className="text-muted-foreground">載入中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen">
      {/* 頂部工具列：視圖模式切換 */}
      <div className="p-2 border-b bg-white flex items-center justify-center gap-2">
        <Button
          onClick={() => setViewMode('pdf-only')}
          variant={viewMode === 'pdf-only' ? 'default' : 'outline'}
          size="sm"
          title="只顯示 PDF"
        >
          <PanelLeftClose className="w-4 h-4 mr-2" />
          只看 PDF
        </Button>
        <Button
          onClick={() => setViewMode('split')}
          variant={viewMode === 'split' ? 'default' : 'outline'}
          size="sm"
          title="分割顯示"
        >
          <Columns2 className="w-4 h-4 mr-2" />
          分割顯示
        </Button>
        <Button
          onClick={() => setViewMode('chat-only')}
          variant={viewMode === 'chat-only' ? 'default' : 'outline'}
          size="sm"
          title="只顯示對話框"
        >
          <PanelRightClose className="w-4 h-4 mr-2" />
          只看對話
        </Button>
      </div>
      
      <div className="flex flex-1 overflow-hidden">
        {/* 左側：PDF 閱讀器 */}
        {viewMode !== 'chat-only' && (
          <div className={`${viewMode === 'pdf-only' ? 'w-full' : 'w-1/2'} border-r flex flex-col bg-gray-50`}>
        <div className="p-4 border-b bg-white flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-lg">{materialData.material.title}</h2>
            <p className="text-sm text-muted-foreground">
              第 {pageNumber} 頁 / 共 {numPages} 頁
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              ⌨️ 快捷鍵：左右箭頭鍵翻頁 | Win + Shift + S 截圖  |  +放大 -縮小 pdf
            </p>
          </div>
          
          {/* 縮放控制和截圖按鈕 */}
          <div className="flex items-center gap-2">
            <Button
              onClick={() => setScale(Math.max(0.5, scale - 0.1))}
              disabled={scale <= 0.5}
              variant="outline"
              size="sm"
              title="縮小"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[60px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <Button
              onClick={() => setScale(Math.min(2.0, scale + 0.1))}
              disabled={scale >= 2.0}
              variant="outline"
              size="sm"
              title="放大"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
            <Button
              onClick={() => setCropMode(!cropMode)}
              variant={cropMode ? "default" : "outline"}
              size="sm"
              title="啟用截圖模式"
            >
              <Scissors className="w-4 h-4 mr-2" />
              {cropMode ? '取消截圖' : '截圖'}
            </Button>
            {cropMode && hasSelection && (
              <Button
                onClick={() => confirmCropRef.current?.()}
                variant="default"
                size="sm"
                className="bg-green-600 hover:bg-green-700"
                title="確認截圖"
              >
                <Check className="w-4 h-4 mr-2" />
                確認截圖
              </Button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-hidden">
          <PdfViewerWithCrop
            url={materialData.material.fileUrl}
            height="100%"
            showToolbar={false}
            cropMode={cropMode}
            onCropModeChange={setCropMode}
            onCropComplete={handleCropComplete}
            onSelectionChange={setHasSelection}
            confirmCropRef={confirmCropRef}
          />
        </div>

        <div className="p-4 border-t bg-white flex items-center justify-center gap-4">
          {/* 翻頁控制 */}
          <Button onClick={goToPrevPage} disabled={pageNumber <= 1} variant="outline">
            <ChevronLeft className="w-4 h-4 mr-2" />
            上一頁
          </Button>
          <span className="text-sm text-muted-foreground">
            {pageNumber} / {numPages}
          </span>
          <Button onClick={goToNextPage} disabled={pageNumber >= numPages} variant="outline">
            下一頁
            <ChevronRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
          </div>
        )}
        
        {/* 右側：AI 對話框 */}
        {viewMode !== 'pdf-only' && (
          <div className={`${viewMode === 'chat-only' ? 'w-full' : 'w-1/2'} flex flex-col`}>
        <div className="p-4 border-b bg-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-lg">AI 學習助教</h2>
            <Button 
              onClick={() => setShowSettings(!showSettings)} 
              variant="ghost" 
              size="sm"
              title="AI 回應設定"
            >
              <Settings className="w-4 h-4" />
            </Button>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setMessages([])} variant="outline" size="sm" title="清除此次對話">
              <Trash2 className="w-4 h-4 mr-2" />
              清除對話
            </Button>
            <Button onClick={saveConversation} variant="outline" size="sm">
              <Save className="w-4 h-4 mr-2" />
              保存對話
            </Button>
          </div>
        </div>

        {/* 快捷按鈕 */}
        <div className="p-4 border-b bg-gray-50 flex gap-2 flex-wrap">
          {quickButtons.map((btn) => (
            <Button
              key={btn.label}
              onClick={() => sendMessage(btn.prompt)}
              variant="outline"
              size="sm"
              disabled={isStreaming}
            >
              <btn.icon className="w-4 h-4 mr-2" />
              {btn.label}
            </Button>
          ))}
        </div>
        
        {/* AI 回應設定面板 */}
        {showSettings && (
          <div className="p-4 border-b bg-blue-50 space-y-3">
            <div className="text-sm font-medium mb-2">⚡ AI 回應設定</div>
            
            {/* 回應模式 */}
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">回應模式</label>
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    setResponseMode('streaming');
                    localStorage.setItem('aiResponseMode', 'streaming');
                  }}
                  variant={responseMode === 'streaming' ? 'default' : 'outline'}
                  size="sm"
                >
                  ⚡ 流式回應
                </Button>
                <Button
                  onClick={() => {
                    setResponseMode('complete');
                    localStorage.setItem('aiResponseMode', 'complete');
                  }}
                  variant={responseMode === 'complete' ? 'default' : 'outline'}
                  size="sm"
                >
                  📝 完整回應
                </Button>
              </div>
            </div>
            
            {/* 流式速度（僅在流式模式下顯示） */}
            {responseMode === 'streaming' && (
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">流式速度</label>
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      setStreamingSpeed('slow');
                      localStorage.setItem('aiStreamingSpeed', 'slow');
                    }}
                    variant={streamingSpeed === 'slow' ? 'default' : 'outline'}
                    size="sm"
                  >
                    🐢 慢速
                  </Button>
                  <Button
                    onClick={() => {
                      setStreamingSpeed('normal');
                      localStorage.setItem('aiStreamingSpeed', 'normal');
                    }}
                    variant={streamingSpeed === 'normal' ? 'default' : 'outline'}
                    size="sm"
                  >
                    🚶 正常
                  </Button>
                  <Button
                    onClick={() => {
                      setStreamingSpeed('fast');
                      localStorage.setItem('aiStreamingSpeed', 'fast');
                    }}
                    variant={streamingSpeed === 'fast' ? 'default' : 'outline'}
                    size="sm"
                  >
                    🏃 快速
                  </Button>
                </div>
              </div>
            )}
            
            <p className="text-xs text-muted-foreground mt-2">
              {responseMode === 'streaming' 
                ? '⚡ 流式回應：即時顯示 AI 回答，可調整速度' 
                : '📝 完整回應：等待完整回答後一次顯示'}
            </p>
          </div>
        )}

        {/* 對話記錄 */}
        <div className="flex-1 overflow-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="text-center text-muted-foreground py-12">
              <p className="mb-2">歡迎使用 AI 學習助教！</p>
              <p className="text-sm">您可以：</p>
              <ul className="text-sm mt-2 space-y-1">
                <li>• 截圖 PDF 內容並貼到輸入框</li>
                <li>• 使用快捷按鈕快速提問</li>
                <li>• 自行輸入問題</li>
              </ul>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <Card
                  className={`max-w-[80%] p-4 ${
                    msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-white"
                  }`}
                >
                  {msg.image && (
                    <img src={msg.image} alt="Pasted" className="max-w-full rounded mb-2" />
                  )}
                  {msg.role === "assistant" ? (
                    <div className="prose prose-sm max-w-none">
                      <Streamdown>{msg.content}</Streamdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  )}
                </Card>
              </div>
            ))
          )}
          {isStreaming && (
            <div className="flex justify-start">
              <Card className="max-w-[80%] p-4 bg-white">
                <p className="text-muted-foreground">AI 正在思考...</p>
              </Card>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* 輸入框 */}
        <div className="p-4 border-t bg-white">
          {pastedImage && (
            <div className="mb-2 relative inline-block">
              <img src={pastedImage} alt="Pasted" className="max-w-[200px] rounded border" />
              <Button
                onClick={() => setPastedImage(null)}
                variant="destructive"
                size="sm"
                className="absolute top-1 right-1"
              >
                ✕
              </Button>
            </div>
          )}
          <div className="space-y-2">
            <div className="flex gap-2">
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value.length <= 1000) {
                    setInput(value);
                  }
                }}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="輸入問題或貼上截圖（Ctrl+V）..."
                className="flex-1 resize-none"
                rows={3}
                disabled={isStreaming}
              />
              <Button onClick={() => sendMessage()} disabled={isStreaming || (!input.trim() && !pastedImage)}>
                <Send className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex justify-between items-center">
              <p className="text-xs text-muted-foreground">
                提示：您可以直接貼上截圖（Ctrl+V），或使用快捷按鈕快速提問
              </p>
              <span className={`text-xs ${
                input.length > 900 ? 'text-red-500' : 'text-gray-500'
              }`}>
                {input.length} / 1000 字
              </span>
            </div>
          </div>
        </div>
          </div>
        )}
      </div>

      {/* 截圖編輯對話框 */}
      {isEditingScreenshot && screenshotImage && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col">
            {/* 標題列和工具列 */}
            <div className="p-4 border-b flex items-center justify-between">
              <h3 className="font-semibold text-lg">編輯截圖</h3>
              
              {/* 編輯工具 */}
              <div className="flex gap-2">
                <Button onClick={rotateScreenshot} variant="outline" size="sm">
                  <RotateCw className="w-4 h-4 mr-2" />
                  旋轉
                </Button>
                {!isCropping ? (
                  <Button onClick={enterCropMode} variant="outline" size="sm">
                    <Scissors className="w-4 h-4 mr-2" />
                    裁切
                  </Button>
                ) : (
                  <>
                    <Button onClick={confirmCrop} variant="default" size="sm">
                      確認裁切
                    </Button>
                    <Button onClick={cancelCrop} variant="outline" size="sm">
                      取消裁切
                    </Button>
                  </>
                )}
                <Button onClick={cancelScreenshot} variant="ghost" size="sm">
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* 截圖預覽區域 */}
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-gray-50" style={{ maxHeight: 'calc(90vh - 200px)' }}>
              <div
                className="relative inline-block"
                onMouseDown={handleCropMouseDown}
                onMouseMove={handleCropMouseMove}
                onMouseUp={handleCropMouseUp}
                onTouchStart={handleCropTouchStart}
                onTouchMove={handleCropTouchMove}
                onTouchEnd={handleCropTouchEnd}
              >
                <img
                  ref={cropImageRef}
                  src={screenshotImage}
                  alt="Screenshot"
                  className="object-contain"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transition: 'transform 0.3s ease',
                    maxWidth: '100%',
                    maxHeight: 'calc(90vh - 250px)',
                  }}
                />
                {/* 裁切框視覺化 */}
                {isCropping && cropStart && cropEnd && (() => {
                  const x1 = Math.min(cropStart.x, cropEnd.x);
                  const y1 = Math.min(cropStart.y, cropEnd.y);
                  const x2 = Math.max(cropStart.x, cropEnd.x);
                  const y2 = Math.max(cropStart.y, cropEnd.y);
                  const width = x2 - x1;
                  const height = y2 - y1;
                  
                  return (
                    <>
                      {/* 框外變暗遮罩 */}
                      <div className="absolute inset-0 bg-black/50" style={{ pointerEvents: 'none' }} />
                      
                      {/* 裁切框區域（透明）*/}
                      <div
                        className="absolute border-2 border-blue-500"
                        style={{
                          left: x1,
                          top: y1,
                          width,
                          height,
                          pointerEvents: 'none',
                          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.5)',
                        }}
                      >
                        {/* 四個角的控制點（拖曳時放大變色） */}
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ left: isDragging ? -10 : -6, top: isDragging ? -10 : -6, pointerEvents: 'auto' }} 
                        />
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ right: isDragging ? -10 : -6, top: isDragging ? -10 : -6, pointerEvents: 'auto' }} 
                        />
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ left: isDragging ? -10 : -6, bottom: isDragging ? -10 : -6, pointerEvents: 'auto' }} 
                        />
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ right: isDragging ? -10 : -6, bottom: isDragging ? -10 : -6, pointerEvents: 'auto' }} 
                        />
                        
                        {/* 四條邊的控制點（拖曳時放大變色） */}
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ 
                            left: '50%', 
                            top: isDragging ? -10 : -6, 
                            transform: isDragging ? 'translateX(-50%)' : 'translateX(-50%)', 
                            pointerEvents: 'auto' 
                          }} 
                        />
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ 
                            left: '50%', 
                            bottom: isDragging ? -10 : -6, 
                            transform: 'translateX(-50%)', 
                            pointerEvents: 'auto' 
                          }} 
                        />
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ 
                            left: isDragging ? -10 : -6, 
                            top: '50%', 
                            transform: 'translateY(-50%)', 
                            pointerEvents: 'auto' 
                          }} 
                        />
                        <div 
                          className={`absolute rounded-full transition-all ${
                            isDragging ? 'w-5 h-5 bg-blue-500 border-2 border-white' : 'w-3 h-3 bg-white border-2 border-blue-500'
                          }`} 
                          style={{ 
                            right: isDragging ? -10 : -6, 
                            top: '50%', 
                            transform: 'translateY(-50%)', 
                            pointerEvents: 'auto' 
                          }} 
                        />
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* 底部傳送按鈕 */}
            <div className="p-4 border-t flex items-center justify-center">
              <Button onClick={confirmScreenshot} variant="default" size="lg">
                確認並傳送給 AI
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
