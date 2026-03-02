import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { SafeLink } from "@/components/SafeLink";

interface MarkdownWithMathProps {
  children: string;
}

export function MarkdownWithMath({ children }: MarkdownWithMathProps) {
  return (
    <div className="overflow-x-auto max-w-full">
    <ReactMarkdown
      remarkPlugins={[remarkMath, remarkGfm]}
      rehypePlugins={[rehypeKatex]}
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
              <code className="px-1 py-0.5 rounded bg-muted text-sm font-mono break-all" {...props}>
                {children}
              </code>
            );
          }
          return (
            <pre className="p-4 rounded-lg bg-muted overflow-x-auto my-4 max-w-full">
              <code className={`${className || ''} break-words`} {...props}>
                {children}
              </code>
            </pre>
          );
        },
        // 自定義表格樣式
        table: ({ node, ...props }) => (
          <div className="my-4 overflow-x-auto max-w-full">
            <table className="w-full border-collapse border border-border" {...props} />
          </div>
        ),
        th: ({ node, ...props }) => (
          <th className="border border-border px-4 py-2 bg-muted font-semibold text-left" {...props} />
        ),
        td: ({ node, ...props }) => (
          <td className="border border-border px-4 py-2" {...props} />
        ),
      }}
    >
      {children}
    </ReactMarkdown>
    </div>
  );
}
