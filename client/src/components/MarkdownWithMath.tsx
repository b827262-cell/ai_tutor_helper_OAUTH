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
  const codeBlockClass = isUserMessage
    ? "p-4 rounded-lg bg-white/20 overflow-x-auto my-3 max-w-full text-primary-foreground"
    : "p-4 rounded-lg bg-muted overflow-x-auto my-3 max-w-full text-foreground";

  const inlineCodeClass = isUserMessage
    ? "px-1.5 py-0.5 rounded bg-white/20 text-sm font-mono break-all text-primary-foreground"
    : "px-1.5 py-0.5 rounded bg-muted text-sm font-mono break-all text-foreground";

  const tableHeaderClass = isUserMessage
    ? "border border-white/30 px-4 py-2.5 bg-white/20 font-semibold text-left text-primary-foreground"
    : "border border-border px-4 py-2.5 bg-muted font-semibold text-left";

  const tableCellClass = isUserMessage
    ? "border border-white/30 px-4 py-2.5 text-primary-foreground"
    : "border border-border px-4 py-2.5";

  const tableClass = isUserMessage
    ? "w-full border-collapse border border-white/30"
    : "w-full border-collapse border border-border";

  return (
    <div className="overflow-x-auto max-w-full leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkMath, remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeKatex]}
        components={{
          // 段落：寬鬆行距，段落間有明顯空白
          p: ({ node, ...props }) => (
            <p
              className="break-words mb-3 last:mb-0 leading-7"
              style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}
              {...props}
            />
          ),
          // 標題：粗體突出，上下有空白
          h1: ({ node, ...props }) => (
            <h1 className="text-xl font-bold mt-5 mb-3 leading-snug" {...props} />
          ),
          h2: ({ node, ...props }) => (
            <h2 className="text-lg font-bold mt-4 mb-2.5 leading-snug" {...props} />
          ),
          h3: ({ node, ...props }) => (
            <h3 className="text-base font-bold mt-3.5 mb-2 leading-snug" {...props} />
          ),
          h4: ({ node, ...props }) => (
            <h4 className="text-base font-semibold mt-3 mb-1.5 leading-snug" {...props} />
          ),
          // 無序列表：縮排清晰，項目間有間距
          ul: ({ node, ...props }) => (
            <ul className="my-3 space-y-1.5 pl-5 list-disc" {...props} />
          ),
          // 有序列表
          ol: ({ node, ...props }) => (
            <ol className="my-3 space-y-1.5 pl-5 list-decimal" {...props} />
          ),
          // 列表項目：行距寬鬆
          li: ({ node, ...props }) => (
            <li className="leading-7 pl-1" {...props} />
          ),
          // 粗體：顏色稍深以突出
          strong: ({ node, ...props }) => (
            <strong className="font-semibold" {...props} />
          ),
          // 分隔線
          hr: ({ node, ...props }) => (
            <hr className="my-4 border-border" {...props} />
          ),
          // 引用區塊
          blockquote: ({ node, ...props }) => (
            <blockquote
              className="my-3 pl-4 border-l-4 border-primary/40 text-muted-foreground italic"
              {...props}
            />
          ),
          // 連結
          a: ({ node, ...props }) => (
            <SafeLink href={props.href as string} className="break-all">
              {props.children}
            </SafeLink>
          ),
          // 圖片
          img: ({ node, ...props }) => (
            <img
              {...props}
              className="max-w-full h-auto my-4 rounded-lg border border-border"
              loading="lazy"
            />
          ),
          // 程式碼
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
          // 表格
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
