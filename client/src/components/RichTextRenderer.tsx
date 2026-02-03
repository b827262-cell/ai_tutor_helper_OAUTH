import React from 'react';
import 'katex/dist/katex.min.css';
import { InlineMath, BlockMath } from 'react-katex';

interface RichTextRendererProps {
  content: string;
  className?: string;
}

/**
 * 渲染富文本內容，支援：
 * 1. HTML 標籤（<p>, <img>, <strong> 等）
 * 2. LaTeX 數學公式（$...$ 和 $$...$$）
 * 3. 純文字
 */
export const RichTextRenderer: React.FC<RichTextRendererProps> = ({ content, className = '' }) => {
  if (!content) return null;

  // 解析內容，提取 LaTeX 公式和 HTML
  const renderContent = () => {
    try {
      // 先處理 LaTeX 公式
      const parts: React.ReactNode[] = [];
      let lastIndex = 0;
      
      // 匹配 $$ ... $$ (塊級公式) 和 $ ... $ (行內公式)
      const latexRegex = /(\$\$[\s\S]+?\$\$|\$[^\$]+?\$)/g;
      let match;
      
      while ((match = latexRegex.exec(content)) !== null) {
        // 添加公式前的內容
        if (match.index > lastIndex) {
          const beforeText = content.substring(lastIndex, match.index);
          parts.push(
            <span key={`text-${lastIndex}`} dangerouslySetInnerHTML={{ __html: beforeText }} />
          );
        }
        
        // 添加 LaTeX 公式
        const latex = match[0];
        if (latex.startsWith('$$') && latex.endsWith('$$')) {
          // 塊級公式
          const formula = latex.slice(2, -2).trim();
          parts.push(
            <div key={`block-${match.index}`} className="my-4">
              <BlockMath math={formula} />
            </div>
          );
        } else if (latex.startsWith('$') && latex.endsWith('$')) {
          // 行內公式
          const formula = latex.slice(1, -1).trim();
          parts.push(
            <span key={`inline-${match.index}`}>
              <InlineMath math={formula} />
            </span>
          );
        }
        
        lastIndex = match.index + match[0].length;
      }
      
      // 添加剩餘的內容
      if (lastIndex < content.length) {
        const remainingText = content.substring(lastIndex);
        parts.push(
          <span key={`text-${lastIndex}`} dangerouslySetInnerHTML={{ __html: remainingText }} />
        );
      }
      
      return parts.length > 0 ? parts : <span dangerouslySetInnerHTML={{ __html: content }} />;
    } catch (error) {
      console.error('RichTextRenderer 渲染錯誤:', error);
      // 降級處理：直接渲染 HTML
      return <span dangerouslySetInnerHTML={{ __html: content }} />;
    }
  };

  return (
    <div className={`rich-text-content ${className}`}>
      {renderContent()}
    </div>
  );
};
