import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Mathematics from "@tiptap/extension-mathematics";
import { Table, TableRow, TableHeader, TableCell } from "@tiptap/extension-table";
import { Button } from "@/components/ui/button";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Code,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Undo,
  Redo,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Image as ImageIcon,
  Link as LinkIcon,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Calculator,
  FileText,
  ScanText,
} from "lucide-react";
import React, { useCallback, useEffect, useRef, useState, Suspense } from "react";
import { trpc } from "@/lib/trpc";
const PdfExtractDialog = React.lazy(() => import("./PdfExtractDialog"));
import OcrImageDialog from "./OcrImageDialog";
import { LatexSymbolPicker } from "./LatexSymbolPicker";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import "katex/dist/katex.min.css";

// 偵測內容是否為混合文字+HTML，若是則包裝成可解析的 HTML
function parseHtmlContent(text: string): string {
  if (!text) return text;
  // 如果已經是純 HTML 格式（以 <p> <div> <table> 等開頭），直接返回
  const startsWithHtmlTag = /^\s*<(p|div|table|ul|ol|h[1-6]|blockquote|pre)[\s>]/i.test(text);
  if (startsWithHtmlTag) return text;
  // 偵測是否包含 HTML 標籤（混合內容）
  const htmlTagPattern = /<(table|tr|td|th|thead|tbody|div|ul|ol|li|h[1-6])[\s>]/i;
  if (!htmlTagPattern.test(text)) return text;

  // 找到第一個 HTML 標籤的位置
  const firstTagMatch = text.match(/<(table|div|ul|ol)[\s>]/i);
  if (!firstTagMatch || firstTagMatch.index === undefined) return text;

  const beforeHtml = text.slice(0, firstTagMatch.index).trim();
  const htmlPart = text.slice(firstTagMatch.index);

  // 找到最後一個關閉標籤後的文字
  const lastCloseTagMatch = htmlPart.match(/.*(<\/(?:table|div|ul|ol)>)(.*)/si);
  let innerHtml = htmlPart;
  let afterHtml = '';
  if (lastCloseTagMatch) {
    const closeIdx = htmlPart.lastIndexOf(lastCloseTagMatch[1]) + lastCloseTagMatch[1].length;
    innerHtml = htmlPart.slice(0, closeIdx);
    afterHtml = htmlPart.slice(closeIdx).trim();
  }

  // 將前後純文字包裝成 <p>，中間保留 HTML
  const parts: string[] = [];
  if (beforeHtml) {
    beforeHtml.split('\n').filter(l => l.trim()).forEach(l => parts.push(`<p>${l}</p>`));
  }
  parts.push(innerHtml);
  if (afterHtml) {
    afterHtml.split('\n').filter(l => l.trim()).forEach(l => parts.push(`<p>${l}</p>`));
  }
  return parts.join('') || text;
}

interface RichTextEditorProps {
  content: string;
  onChange: (content: string) => void;
  placeholder?: string;
  className?: string;
  insertImageUrl?: string | null; // 外部插入圖片 URL
  onImageInserted?: () => void; // 圖片插入完成回調
  onFocus?: () => void; // 焦點事件回調
  insertHtmlRef?: React.MutableRefObject<((html: string) => void) | null>; // 外部直接插入 HTML
}

export default function RichTextEditor({
  content,
  onChange,
  onFocus,
  placeholder = "輸入內容...",
  className = "",
  insertImageUrl,
  onImageInserted,
  insertHtmlRef,
}: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Image.configure({
        inline: true,
        allowBase64: true,
      }),
      Link.configure({
        openOnClick: false,
      }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Underline,
      TextStyle,
      Subscript,
      Superscript,
      Mathematics,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: parseHtmlContent(content),
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none focus:outline-none min-h-[200px] p-4",
      },
    },
  });

  // 同步外部內容變化
  useEffect(() => {
    if (editor) {
      const parsedContent = parseHtmlContent(content);
      if (parsedContent !== editor.getHTML()) {
        editor.commands.setContent(parsedContent);
      }
    }
  }, [content, editor]);

  // 智慧貼上：偵測純文字中的 HTML 標籤，自動轉為 HTML 渲染
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom as HTMLElement;
    const handlePaste = (e: ClipboardEvent) => {
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;
      // 如果剪貼簿已有 HTML 格式，讓 TipTap 自行處理
      const htmlData = clipboardData.getData('text/html');
      if (htmlData && htmlData.trim()) return;
      // 取得純文字內容
      const text = clipboardData.getData('text/plain');
      if (!text) return;
      // 偵測是否包含 HTML 標籤（如 <table>、<tr>、<td>、<p> 等）
      const htmlTagPattern = /<(table|tr|td|th|thead|tbody|p|div|span|br|ul|ol|li|h[1-6]|strong|em|b|i)[\s>/]/i;
      if (htmlTagPattern.test(text)) {
        e.preventDefault();
        e.stopPropagation();
        // 以 HTML 方式插入內容
        editor.chain().focus().insertContent(text, { parseOptions: { preserveWhitespace: false } }).run();
      }
    };
    dom.addEventListener('paste', handlePaste);
    return () => dom.removeEventListener('paste', handlePaste);
  }, [editor]);
  
  // 外部插入圖片 URL
  useEffect(() => {
    if (editor && insertImageUrl) {
      editor.chain().focus().setImage({ src: insertImageUrl }).run();
      onImageInserted?.();
    }
  }, [insertImageUrl, editor, onImageInserted]);

  // 暴露 insertHtml 函數給父元件（用於 OCR 直接插入 HTML）
  useEffect(() => {
    if (insertHtmlRef) {
      insertHtmlRef.current = (html: string) => {
        if (editor) {
          editor.chain().focus().insertContent(html, { parseOptions: { preserveWhitespace: false } }).run();
        }
      };
    }
    return () => {
      if (insertHtmlRef) insertHtmlRef.current = null;
    };
  }, [editor, insertHtmlRef]);

  const uploadImageMutation = trpc.storage.uploadImage.useMutation();
  const [isPdfDialogOpen, setIsPdfDialogOpen] = useState(false);
  const [isOcrDialogOpen, setIsOcrDialogOpen] = useState(false);
  const [isCircleNumOpen, setIsCircleNumOpen] = useState(false);

  // 圈圈數字字符列表 ①-⑳ 及其他常用符號
  const circleNumbers = [
    '①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩',
    '⑪','⑫','⑬','⑭','⑮','⑯','⑰','⑱','⑲','⑳',
    '㉑','㉒','㉓','㉔','㉕','㉖','㉗','㉘','㉙','㉚',
    '❶','❷','❸','❹','❺','❻','❼','❽','❾','❿',
  ];

  const insertCircleNumber = useCallback((char: string) => {
    if (!editor) return;
    editor.chain().focus().insertContent(char).run();
    setIsCircleNumOpen(false);
  }, [editor]);

  const addImage = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file || !editor) return;

      try {
        // 將文件轉換為 base64
        const reader = new FileReader();
        reader.onload = async (event) => {
          const base64WithPrefix = event.target?.result as string;
          // 移除 data:image/xxx;base64, 前綴
          const base64Data = base64WithPrefix.split(',')[1];
          
          // 上傳到 S3
          const result = await uploadImageMutation.mutateAsync({
            filename: file.name,
            contentType: file.type,
            base64Data,
          });

          // 插入圖片
          if (result.url) {
            editor.chain().focus().setImage({ src: result.url }).run();
          }
        };
        reader.readAsDataURL(file);
      } catch (error) {
        console.error('圖片上傳失敗:', error);
        alert('圖片上傳失敗，請稍後再試');
      }
    };
    input.click();
  }, [editor, uploadImageMutation]);

  const addLink = useCallback(() => {
    const url = window.prompt("輸入連結 URL:");
    if (url && editor) {
      editor.chain().focus().setLink({ href: url }).run();
    }
  }, [editor]);

  const addMath = useCallback(() => {
    const latex = window.prompt("輸入 LaTeX 數學公式（例如：x^2 + y^2 = r^2）:");
    if (latex && editor) {
      editor.chain().focus().insertContent(`<span data-type="mathematics">${latex}</span>`).run();
    }
  }, [editor]);

  const handleLatexInsert = useCallback((latex: string, cursorOffset?: number) => {
    if (!editor) return;
    editor.chain().focus().insertContent(latex).run();
  }, [editor]);

  const handlePdfExtract = useCallback(() => {
    setIsPdfDialogOpen(true);
  }, []);

  const handleOcrInsert = useCallback((text: string) => {
    if (!editor) return;
    // 將 OCR 文字插入編輯器（保留換行結構）
    const lines = text.split('\n');
    const htmlLines = lines.map(line => {
      if (line.trim() === '') return '<p></p>';
      return `<p>${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;
    }).join('');
    editor.chain().focus().insertContent(htmlLines, { parseOptions: { preserveWhitespace: false } }).run();
  }, [editor]);

  const handleImageSelected = useCallback(async (imageDataUrl: string) => {
    if (!editor) return;

    try {
      // 將 Data URL 轉換為 Blob
      const response = await fetch(imageDataUrl);
      const blob = await response.blob();
      
      // 轉換為 base64
      const reader = new FileReader();
      reader.onload = async (event) => {
        const base64WithPrefix = event.target?.result as string;
        const base64Data = base64WithPrefix.split(',')[1];
        
        // 上傳到 S3
        const result = await uploadImageMutation.mutateAsync({
          filename: `pdf-extract-${Date.now()}.png`,
          contentType: 'image/png',
          base64Data,
        });

        // 插入圖片
        if (result.url) {
          editor.chain().focus().setImage({ src: result.url }).run();
        }
      };
      reader.readAsDataURL(blob);
    } catch (error) {
      console.error('圖片上傳失敗:', error);
      alert('圖片上傳失敗，請稍後再試');
    }
  }, [editor, uploadImageMutation]);

  if (!editor) {
    return null;
  }

  return (
    <div className={`border rounded-lg ${className}`}>
      {/* 工具列 */}
      <div className="flex gap-1 p-1.5 border-b bg-gray-50 overflow-x-auto scrollbar-none">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={editor.isActive("bold") ? "bg-gray-200" : ""}
        >
          <Bold className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={editor.isActive("italic") ? "bg-gray-200" : ""}
        >
          <Italic className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={editor.isActive("underline") ? "bg-gray-200" : ""}
          title="底線"
        >
          <UnderlineIcon className="w-4 h-4" />
        </Button>
        {/* 雙底線按鈕：用 toggleMark('textStyle') + style 模擬 */}
        <Button
          size="sm"
          variant="ghost"
          title="雙底線"
          onClick={() => {
            const isActive = editor.isActive('textStyle', { style: 'border-bottom: 3px double currentColor;' });
            if (isActive) {
              editor.chain().focus().unsetMark('textStyle').run();
            } else {
              editor.chain().focus().setMark('textStyle', { style: 'border-bottom: 3px double currentColor;' }).run();
            }
          }}
          className={editor.isActive('textStyle', { style: 'border-bottom: 3px double currentColor;' }) ? "bg-gray-200" : ""}
        >
          <span className="text-xs font-bold" style={{ borderBottom: '3px double currentColor', paddingBottom: '1px', lineHeight: 1 }}>U</span>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={editor.isActive("strike") ? "bg-gray-200" : ""}
        >
          <Strikethrough className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleCode().run()}
          className={editor.isActive("code") ? "bg-gray-200" : ""}
        >
          <Code className="w-4 h-4" />
        </Button>

        <div className="w-px h-6 bg-gray-300 mx-1" />

        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          className={editor.isActive("heading", { level: 1 }) ? "bg-gray-200" : ""}
        >
          <Heading1 className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={editor.isActive("heading", { level: 2 }) ? "bg-gray-200" : ""}
        >
          <Heading2 className="w-4 h-4" />
        </Button>

        <div className="w-px h-6 bg-gray-300 mx-1" />

        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={editor.isActive("bulletList") ? "bg-gray-200" : ""}
        >
          <List className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={editor.isActive("orderedList") ? "bg-gray-200" : ""}
        >
          <ListOrdered className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={editor.isActive("blockquote") ? "bg-gray-200" : ""}
        >
          <Quote className="w-4 h-4" />
        </Button>

        <div className="w-px h-6 bg-gray-300 mx-1" />

        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().setTextAlign("left").run()}
          className={editor.isActive({ textAlign: "left" }) ? "bg-gray-200" : ""}
        >
          <AlignLeft className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().setTextAlign("center").run()}
          className={editor.isActive({ textAlign: "center" }) ? "bg-gray-200" : ""}
        >
          <AlignCenter className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().setTextAlign("right").run()}
          className={editor.isActive({ textAlign: "right" }) ? "bg-gray-200" : ""}
        >
          <AlignRight className="w-4 h-4" />
        </Button>

        <div className="w-px h-6 bg-gray-300 mx-1" />

        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleSubscript().run()}
          className={editor.isActive("subscript") ? "bg-gray-200" : ""}
          title="下標"
        >
          <SubscriptIcon className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
          className={editor.isActive("superscript") ? "bg-gray-200" : ""}
          title="上標"
        >
          <SuperscriptIcon className="w-4 h-4" />
        </Button>

        <div className="w-px h-6 bg-gray-300 mx-1" />

        <Button size="sm" variant="ghost" onClick={addMath} title="插入數學公式">
          <Calculator className="w-4 h-4" />
        </Button>
        <LatexSymbolPicker onInsert={handleLatexInsert} />
        {/* 圈圈數字選擇器 - 使用 Radix Popover 避免被 overflow 裁切 */}
        <Popover open={isCircleNumOpen} onOpenChange={setIsCircleNumOpen}>
          <PopoverTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              title="插入圈圈數字"
              className={isCircleNumOpen ? 'bg-gray-200' : ''}
            >
              <span className="text-base font-bold leading-none">①</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2" align="start">
            <div className="text-xs text-gray-500 mb-1 px-1">空心圈圈數字</div>
            <div className="grid grid-cols-10 gap-0.5 mb-2">
              {circleNumbers.slice(0, 20).map((char) => (
                <button
                  key={char}
                  onClick={() => { insertCircleNumber(char); setIsCircleNumOpen(false); }}
                  className="w-7 h-7 text-sm hover:bg-blue-100 rounded flex items-center justify-center cursor-pointer"
                  title={char}
                >
                  {char}
                </button>
              ))}
            </div>
            <div className="text-xs text-gray-500 mb-1 px-1">延伸（㉑-㉚）</div>
            <div className="grid grid-cols-10 gap-0.5 mb-2">
              {circleNumbers.slice(20, 30).map((char) => (
                <button
                  key={char}
                  onClick={() => { insertCircleNumber(char); setIsCircleNumOpen(false); }}
                  className="w-7 h-7 text-sm hover:bg-blue-100 rounded flex items-center justify-center cursor-pointer"
                  title={char}
                >
                  {char}
                </button>
              ))}
            </div>
            <div className="text-xs text-gray-500 mb-1 px-1">實心圈圈數字</div>
            <div className="grid grid-cols-10 gap-0.5">
              {circleNumbers.slice(30, 40).map((char) => (
                <button
                  key={char}
                  onClick={() => { insertCircleNumber(char); setIsCircleNumOpen(false); }}
                  className="w-7 h-7 text-sm hover:bg-blue-100 rounded flex items-center justify-center cursor-pointer"
                  title={char}
                >
                  {char}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <Button size="sm" variant="ghost" onClick={addImage} title="插入圖片">
          <ImageIcon className="w-4 h-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={handlePdfExtract} title="PDF拆圖">
          <FileText className="w-4 h-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setIsOcrDialogOpen(true)} title="貼圖 OCR 辨識">
          <ScanText className="w-4 h-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={addLink} title="插入連結">
          <LinkIcon className="w-4 h-4" />
        </Button>

        <div className="w-px h-6 bg-gray-300 mx-1" />

        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
        >
          <Undo className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
        >
          <Redo className="w-4 h-4" />
        </Button>
      </div>

      {/* 編輯區域 */}
      <div onFocus={onFocus}>
        <EditorContent editor={editor} className="rich-text-editor" />
      </div>
      
      {/* PDF 拆圖對話框 */}
      <Suspense fallback={null}>
        <PdfExtractDialog
          open={isPdfDialogOpen}
          onOpenChange={setIsPdfDialogOpen}
          onImageSelected={handleImageSelected}
        />
      </Suspense>
      {/* OCR 辨識對話框 */}
      <OcrImageDialog
        open={isOcrDialogOpen}
        onOpenChange={setIsOcrDialogOpen}
        onInsert={handleOcrInsert}
      />
    </div>
  );
}
