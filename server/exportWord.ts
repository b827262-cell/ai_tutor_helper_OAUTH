import { Request, Response } from "express";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
} from "docx";

/**
 * 將 Markdown 文字解析為 docx 段落
 * 支援：標題(#/##/###)、粗體(**text**)、斜體(*text*)、清單(- / 1.)、程式碼區塊(```)、分隔線(---)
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
        // 結束程式碼區塊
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
              spacing: { before: 100, after: 100 },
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
      paragraphs.push(new Paragraph({ children: [] }));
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
          spacing: { before: 100, after: 100 },
        })
      );
      continue;
    }

    // 標題
    if (line.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: parseInlineMarkdown(line.slice(4)),
          spacing: { before: 200, after: 100 },
        })
      );
      continue;
    }
    if (line.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: parseInlineMarkdown(line.slice(3)),
          spacing: { before: 240, after: 120 },
        })
      );
      continue;
    }
    if (line.startsWith("# ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: parseInlineMarkdown(line.slice(2)),
          spacing: { before: 300, after: 150 },
        })
      );
      continue;
    }

    // 無序清單
    if (/^[-*+] /.test(line)) {
      paragraphs.push(
        new Paragraph({
          bullet: { level: 0 },
          children: parseInlineMarkdown(line.slice(2)),
          spacing: { before: 60, after: 60 },
        })
      );
      continue;
    }

    // 有序清單
    if (/^\d+\. /.test(line)) {
      const text = line.replace(/^\d+\. /, "");
      paragraphs.push(
        new Paragraph({
          numbering: { reference: "default-numbering", level: 0 },
          children: parseInlineMarkdown(text),
          spacing: { before: 60, after: 60 },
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

/**
 * 解析行內 Markdown（粗體、斜體、行內程式碼）
 */
function parseInlineMarkdown(text: string): TextRun[] {
  const runs: TextRun[] = [];
  // 匹配 **bold**, *italic*, `code`
  const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`)/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // 前面的普通文字
    if (match.index > lastIndex) {
      runs.push(new TextRun({ text: text.slice(lastIndex, match.index) }));
    }

    if (match[0].startsWith("**")) {
      runs.push(new TextRun({ text: match[2], bold: true }));
    } else if (match[0].startsWith("*")) {
      runs.push(new TextRun({ text: match[3], italics: true }));
    } else if (match[0].startsWith("`")) {
      runs.push(new TextRun({ text: match[4], font: "Courier New", size: 18 }));
    }

    lastIndex = match.index + match[0].length;
  }

  // 剩餘文字
  if (lastIndex < text.length) {
    runs.push(new TextRun({ text: text.slice(lastIndex) }));
  }

  if (runs.length === 0) {
    runs.push(new TextRun({ text }));
  }

  return runs;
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
              },
            ],
          },
        ],
      },
      sections: [
        {
          properties: {},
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
