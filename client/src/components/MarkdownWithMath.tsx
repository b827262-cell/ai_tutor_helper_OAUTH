import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import "katex/dist/katex.min.css";
import { SafeLink } from "@/components/SafeLink";

interface MarkdownWithMathProps {
  children: string;
  /** 當在使用者訊息（藍色背景）中使用時設為 true，確保 code block 等元素的文字顏色正確 */
  isUserMessage?: boolean;
}

export function MarkdownWithMath({ children, isUserMessage = false }: MarkdownWithMathProps) {
  // 使用者訊息中，code block 背景用半透明白色，文字用深色確保可讀性
  const codeBlockClass = isUserMessage
    ? "p-4 rounded-lg bg-white/20 overflow-x-auto my-4 max-w-full text-primary-foreground"
    : "p-4 rounded-lg bg-muted overflow-x-auto my-4 max-w-full text-foreground";

  const inlineCodeClass = isUserMessage
    ? "px-1 py-0.5 rounded bg-white/20 text-sm font-mono break-all text-primary-foreground"
    : "px-1 py-0.5 rounded bg-muted text-sm font-mono break-all text-foreground";

  const tableHeaderClass = isUserMessage
    ? "border border-white/30 px-4 py-2 bg-white/20 font-semibold text-left text-primary-foreground"
    : "border border-border px-4 py-2 bg-muted font-semibold text-left";

  const tableCellClass = isUserMessage
    ? "border border-white/30 px-4 py-2 text-primary-foreground"
    : "border border-border px-4 py-2";

  const tableClass = isUserMessage
    ? "w-full border-collapse border border-white/30"
    : "w-full border-collapse border border-border";

  return (
    <div className="overflow-x-auto max-w-full">
    <ReactMarkdown
      remarkPlugins={[remarkMath, remarkGfm]}
      rehypePlugins={[rehypeRaw, rehypeKatex]}
      components={{
        // 自定義連結渲染，使用 SafeLink 組件提供安全防護
        a: ({ node, ...props }) => (
          <SafeLink href={props.href as string} className="break-all">
            {props.children}
          </SafeLink>
        ),
        // 自定義圖片渲染，支援題目中的圖片
        img: ({ node, ...props }) => (
          <img
            {...props}
            className="max-w-full h-auto my-4 rounded-lg border border-border"
            loading="lazy"
          />
        ),
        // 自定義段落，加強換行
        p: ({ node, ...props }) => (
          <p className="break-words overflow-wrap-anywhere" style={{overflowWrap: 'anywhere', wordBreak: 'break-word'}} {...props} />
        ),
        // 自定義程式碼區塊
        code: ({ node, inline, className, children, ...props }: any) => {
          if (inline) {
            return (
              <code className={inlineCodeClass} {...props}>
                {children}
              </code>
            );
          }
          return (
            <pre className={codeBlockClass}>
              <code className={`${className || ''} break-words`} {...props}>
                {children}
              </code>
            </pre>
          );
        },
        // 自定義表格樣式
        table: ({ node, ...props }) => (
          <div className="my-4 overflow-x-auto max-w-full">
            <table className={tableClass} {...props} />
          </div>
        ),
        th: ({ node, ...props }) => (
          <th className={tableHeaderClass} {...props} />
        ),
        td: ({ node, ...props }) => (
          <td className={tableCellClass} {...props} />
        ),
      }}
    >
      {children}
    </ReactMarkdown>
    </div>
  );
}
