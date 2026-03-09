/**
 * Markdown 渲染組件（支援 LaTeX）
 * 
 * 功能：
 * - 渲染 Markdown 內容
 * - 支援 LaTeX 數學公式（行內公式 $...$ 和區塊公式 $$...$$）
 * - 支援程式碼高亮
 * - 支援表格、列表等 Markdown 語法
 */

import React, { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import 'katex/dist/katex.min.css';

interface MarkdownRendererProps {
  children: string;
  className?: string;
}

export function MarkdownRenderer({ children, className = '' }: MarkdownRendererProps) {
  return (
    <div className={`markdown-content ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkMath, remarkGfm]}
        rehypePlugins={[rehypeKatex]}
        components={{
          // 自定義程式碼區塊樣式
          code({ node, inline, className, children, ...props }: any) {
            return inline ? (
              <code className="inline-code bg-muted px-1.5 py-0.5 rounded text-sm font-mono" {...props}>
                {children}
              </code>
            ) : (
              <pre className="bg-muted p-4 rounded-lg overflow-x-auto my-4">
                <code className={`${className} font-mono text-sm`} {...props}>
                  {children}
                </code>
              </pre>
            );
          },
          // 自定義表格樣式
          table({ children }: any) {
            return (
              <div className="overflow-x-auto my-4">
                <table className="min-w-full border border-border">{children}</table>
              </div>
            );
          },
          thead({ children }: any) {
            return <thead className="bg-muted">{children}</thead>;
          },
          th({ children }: any) {
            return (
              <th className="border border-border px-4 py-2 text-left font-semibold">
                {children}
              </th>
            );
          },
          td({ children }: any) {
            return <td className="border border-border px-4 py-2">{children}</td>;
          },
          // 自定義連結樣式
          a({ href, children }: any) {
            return (
              <a
                href={href}
                className="text-primary hover:underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                {children}
              </a>
            );
          },
          // 自定義標題樣式
          h1({ children }: any) {
            return <h1 className="text-3xl font-bold mt-6 mb-4">{children}</h1>;
          },
          h2({ children }: any) {
            return <h2 className="text-2xl font-bold mt-5 mb-3">{children}</h2>;
          },
          h3({ children }: any) {
            return <h3 className="text-xl font-bold mt-4 mb-2">{children}</h3>;
          },
          // 自定義列表樣式
          ul({ children }: any) {
            return <ul className="list-disc pl-5 my-3 space-y-1.5">{children}</ul>;
          },
          ol({ children }: any) {
            return <ol className="list-decimal pl-5 my-3 space-y-1.5">{children}</ol>;
          },
          li({ children }: any) {
            return <li className="leading-7 pl-1">{children}</li>;
          },
          // 自定義引用樣式
          blockquote({ children }: any) {
            return (
              <blockquote className="border-l-4 border-primary pl-4 my-4 italic text-muted-foreground">
                {children}
              </blockquote>
            );
          },
          // 自定義段落樣式（修復 <p> 內不能包含 <pre> 的問題）
          p({ children }: any) {
            return <div className="my-3 leading-7">{children}</div>;
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

/**
 * 流式 Markdown 渲染組件（支援 LaTeX）
 * 用於流式回應的場景
 */
export function StreamingMarkdownRenderer({ children, className = '' }: MarkdownRendererProps) {
  const contentRef = useRef<string>('');
  
  useEffect(() => {
    contentRef.current = children;
  }, [children]);

  return <MarkdownRenderer className={className}>{children}</MarkdownRenderer>;
}
