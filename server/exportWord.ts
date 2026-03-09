import { Request, Response } from "express";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  UnderlineType,
} from "docx";

/**
 * 將 LaTeX 數學公式轉換為可讀文字
 * 例如: \frac{0.07}{0.45} → 0.07/0.45
 *       P(女性|滿意) = \frac{...}{...} → P(女性|滿意) = .../...
 */
function convertLatexToText(text: string): string {
  let result = text;

  // 移除 $...$ 和 $$...$$ 包裹，保留內容
  result = result.replace(/\$\$(.+?)\$\$/gs, (_, inner) => convertLatexInner(inner));
  result = result.replace(/\$(.+?)\$/g, (_, inner) => convertLatexInner(inner));

  return result;
}

function convertLatexInner(latex: string): string {
  let text = latex.trim();

  // \frac{a}{b} → a/b
  text = text.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1)/($2)");

  // \approx → ≈
  text = text.replace(/\\approx/g, "≈");

  // \times → ×
  text = text.replace(/\\times/g, "×");

  // \cdot → ·
  text = text.replace(/\\cdot/g, "·");

  // \cap → ∩
  text = text.replace(/\\cap/g, "∩");

  // \cup → ∪
  text = text.replace(/\\cup/g, "∪");

  // \geq → ≥
  text = text.replace(/\\geq/g, "≥");

  // \leq → ≤
  text = text.replace(/\\leq/g, "≤");

  // \neq → ≠
  text = text.replace(/\\neq/g, "≠");

  // \sqrt{x} → √(x)
  text = text.replace(/\\sqrt\{([^}]+)\}/g, "√($1)");

  // \sum → Σ
  text = text.replace(/\\sum/g, "Σ");

  // \alpha, \beta, etc.
  text = text.replace(/\\alpha/g, "α");
  text = text.replace(/\\beta/g, "β");
  text = text.replace(/\\gamma/g, "γ");
  text = text.replace(/\\delta/g, "δ");
  text = text.replace(/\\mu/g, "μ");
  text = text.replace(/\\sigma/g, "σ");
  text = text.replace(/\\pi/g, "π");

  // 移除剩餘的 \ 命令（如 \text{...} → 內容）
  text = text.replace(/\\text\{([^}]+)\}/g, "$1");
  text = text.replace(/\\[a-zA-Z]+/g, "");

  // 移除多餘的 {}
  text = text.replace(/\{([^}]*)\}/g, "$1");

  return text;
}

/**
 * 解析行內 Markdown（粗體、斜體、行內程式碼）並套用中文字體
 */
function parseInlineMarkdown(text: string): TextRun[] {
  // 先轉換 LaTeX
  const converted = convertLatexToText(text);

  const runs: TextRun[] = [];
  // 匹配 **bold**, *italic*, `code`
  const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`)/g;
  let lastIndex = 0;
  let match;

  const makeTextRun = (t: string, opts: { bold?: boolean; italics?: boolean; code?: boolean } = {}) => {
    return new TextRun({
      text: t,
      bold: opts.bold,
      italics: opts.italics,
      font: opts.code ? "Courier New" : { name: "微軟正黑體", hint: "eastAsia" },
      size: opts.code ? 18 : 22, // 11pt for normal, 9pt for code
    });
  };

  while ((match = regex.exec(converted)) !== null) {
    if (match.index > lastIndex) {
      runs.push(makeTextRun(converted.slice(lastIndex, match.index)));
    }

    if (match[0].startsWith("**")) {
      runs.push(makeTextRun(match[2], { bold: true }));
    } else if (match[0].startsWith("*")) {
      runs.push(makeTextRun(match[3], { italics: true }));
    } else if (match[0].startsWith("`")) {
      runs.push(makeTextRun(match[4], { code: true }));
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < converted.length) {
    runs.push(makeTextRun(converted.slice(lastIndex)));
  }

  if (runs.length === 0) {
    runs.push(makeTextRun(converted));
  }

  return runs;
}

/**
 * 將 Markdown 文字解析為 docx 段落
 * 支援：標題(#/##/###)、粗體(**text**)、斜體(*text*)、清單(- / 1.)、程式碼區塊(```)、分隔線(---)、數學公式($...$)
 */
function parseMarkdownToDocx(markdown: string): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const lines = markdown.split("\n");
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // 程式碼區塊
    if (line.startsWith("```")) {
      if (inCodeBlock) {
        inCodeBlock = false;
        if (codeLines.length > 0) {
          paragraphs.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: codeLines.join("\n"),
                  font: "Courier New",
                  size: 18,
                }),
              ],
              spacing: { before: 120, after: 120 },
              border: {
                top: { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD" },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD" },
                left: { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD" },
                right: { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD" },
              },
            })
          );
          codeLines = [];
        }
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    // 空行
    if (line.trim() === "") {
      paragraphs.push(new Paragraph({ children: [], spacing: { before: 60, after: 60 } }));
      continue;
    }

    // 分隔線
    if (/^[-*_]{3,}$/.test(line.trim())) {
      paragraphs.push(
        new Paragraph({
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: "AAAAAA" },
          },
          children: [],
          spacing: { before: 120, after: 120 },
        })
      );
      continue;
    }

    // 標題 ###
    if (line.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: parseInlineMarkdown(line.slice(4)),
          spacing: { before: 240, after: 120 },
        })
      );
      continue;
    }
    // 標題 ##
    if (line.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: parseInlineMarkdown(line.slice(3)),
          spacing: { before: 280, after: 140 },
        })
      );
      continue;
    }
    // 標題 #
    if (line.startsWith("# ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: parseInlineMarkdown(line.slice(2)),
          spacing: { before: 320, after: 160 },
        })
      );
      continue;
    }

    // 無序清單（支援縮排）
    const bulletMatch = line.match(/^(\s*)[-*+] (.*)/);
    if (bulletMatch) {
      const indent = Math.floor(bulletMatch[1].length / 2);
      paragraphs.push(
        new Paragraph({
          bullet: { level: Math.min(indent, 8) },
          children: parseInlineMarkdown(bulletMatch[2]),
          spacing: { before: 60, after: 60 },
        })
      );
      continue;
    }

    // 有序清單
    const numberedMatch = line.match(/^(\s*)\d+\. (.*)/);
    if (numberedMatch) {
      const indent = Math.floor(numberedMatch[1].length / 2);
      paragraphs.push(
        new Paragraph({
          numbering: { reference: "default-numbering", level: Math.min(indent, 8) },
          children: parseInlineMarkdown(numberedMatch[2]),
          spacing: { before: 60, after: 60 },
        })
      );
      continue;
    }

    // 引用區塊 (>)
    if (line.startsWith("> ")) {
      paragraphs.push(
        new Paragraph({
          children: parseInlineMarkdown(line.slice(2)),
          indent: { left: 720 },
          border: {
            left: { style: BorderStyle.THICK, size: 12, color: "AAAAAA" },
          },
          spacing: { before: 80, after: 80 },
        })
      );
      continue;
    }

    // 一般段落
    paragraphs.push(
      new Paragraph({
        children: parseInlineMarkdown(line),
        spacing: { before: 80, after: 80 },
      })
    );
  }

  return paragraphs;
}

export async function handleExportWord(req: Request, res: Response) {
  try {
    const { markdown } = req.body as { markdown?: string };
    if (!markdown || typeof markdown !== "string") {
      res.status(400).json({ error: "缺少 markdown 內容" });
      return;
    }

    const paragraphs = parseMarkdownToDocx(markdown);

    const doc = new Document({
      numbering: {
        config: [
          {
            reference: "default-numbering",
            levels: [
              {
                level: 0,
                format: "decimal",
                text: "%1.",
                alignment: AlignmentType.LEFT,
                style: {
                  paragraph: {
                    indent: { left: 720, hanging: 360 },
                  },
                },
              },
              {
                level: 1,
                format: "lowerLetter",
                text: "%2.",
                alignment: AlignmentType.LEFT,
                style: {
                  paragraph: {
                    indent: { left: 1440, hanging: 360 },
                  },
                },
              },
            ],
          },
        ],
      },
      styles: {
        default: {
          document: {
            run: {
              font: { name: "微軟正黑體", hint: "eastAsia" },
              size: 22, // 11pt
            },
            paragraph: {
              spacing: { line: 360, lineRule: "auto" as any }, // 1.5 行距
            },
          },
        },
        paragraphStyles: [
          {
            id: "Heading1",
            name: "Heading 1",
            basedOn: "Normal",
            next: "Normal",
            run: {
              bold: true,
              size: 32, // 16pt
              font: { name: "微軟正黑體", hint: "eastAsia" },
              color: "1F3864",
            },
            paragraph: {
              spacing: { before: 320, after: 160 },
            },
          },
          {
            id: "Heading2",
            name: "Heading 2",
            basedOn: "Normal",
            next: "Normal",
            run: {
              bold: true,
              size: 28, // 14pt
              font: { name: "微軟正黑體", hint: "eastAsia" },
              color: "2E4057",
            },
            paragraph: {
              spacing: { before: 280, after: 140 },
            },
          },
          {
            id: "Heading3",
            name: "Heading 3",
            basedOn: "Normal",
            next: "Normal",
            run: {
              bold: true,
              size: 24, // 12pt
              font: { name: "微軟正黑體", hint: "eastAsia" },
              color: "374151",
            },
            paragraph: {
              spacing: { before: 240, after: 120 },
            },
          },
        ],
      },
      sections: [
        {
          properties: {
            page: {
              margin: {
                top: 1440,    // 2.54cm
                bottom: 1440,
                left: 1800,   // 3.17cm
                right: 1800,
              },
            },
          },
          children: paragraphs,
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);

    const date = new Date().toLocaleDateString("zh-TW").replace(/\//g, "-");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''AI%E5%9B%9E%E7%AD%94_${date}.docx`);
    res.send(buffer);
  } catch (e: any) {
    console.error("[exportWord] Error:", e);
    res.status(500).json({ error: "匯出失敗：" + e.message });
  }
}
