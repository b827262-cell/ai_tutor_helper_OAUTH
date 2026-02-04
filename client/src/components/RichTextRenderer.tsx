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
      // 預處理：自動識別並包裹 LaTeX 語法
      let processedContent = content;
      
      // 匹配常見的 LaTeX 命令（未被 $ 包裹的）
      // 匹配像 \hat{Y}, \hat(Y), \frac{a}{b}, \sqrt{x}, \alpha, \beta 等
      // 支援花括號 {} 和圓括號 () 兩種格式
      const latexCommandRegex = /(?<!\$)\\(?:hat|bar|tilde|vec|dot|ddot|frac|sqrt|sum|int|prod|alpha|beta|gamma|delta|epsilon|theta|lambda|mu|sigma|omega|pi|tau|phi|psi|chi|rho|nu|xi|zeta|eta|kappa|le|ge|ne|approx|equiv|pm|times|div|cdot|infty|partial|nabla|forall|exists|in|subset|subseteq|cup|cap|emptyset|mathbb|mathcal|text|left|right|big|Big)[\{\(][^\}\)]+[\}\)]|(?<!\$)\\(?:alpha|beta|gamma|delta|epsilon|theta|lambda|mu|sigma|omega|pi|tau|phi|psi|chi|rho|nu|xi|zeta|eta|kappa|le|ge|ne|approx|equiv|pm|times|div|cdot|infty|partial|nabla|forall|exists)(?![a-zA-Z])/g;
      
      // 自動包裹 LaTeX 命令，並將圓括號轉換為花括號
      processedContent = processedContent.replace(latexCommandRegex, (match) => {
        // 如果已經在 $ 內，不處理
        // 將圓括號 () 轉換為花括號 {}
        const normalized = match.replace(/\(/g, '{').replace(/\)/g, '}');
        return `$${normalized}$`;
      });
      
      // 先處理 LaTeX 公式
      const parts: React.ReactNode[] = [];
      let lastIndex = 0;
      
      // 匹配 $$ ... $$ (塊級公式) 和 $ ... $ (行內公式)
      const latexRegex = /(\$\$[\s\S]+?\$\$|\$[^\$]+?\$)/g;
      let match;
      
      while ((match = latexRegex.exec(processedContent)) !== null) {
        // 添加公式前的內容
        if (match.index > lastIndex) {
          const beforeText = processedContent.substring(lastIndex, match.index);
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
      if (lastIndex < processedContent.length) {
        const remainingText = processedContent.substring(lastIndex);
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
