/**
 * 複習題庫 Word 匯出
 * 將某本書某章節的複習題庫（含答案）匯出為 .docx 格式
 */
import { Request, Response } from "express";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
} from "docx";
import { getDb } from "./db";
import { smartBookReviewQuestions, smartBookChapters, smartBooks } from "../drizzle/schema";
import { eq, and } from "drizzle-orm";

export async function handleExportReviewQuestionsWord(
  req: Request,
  res: Response,
  _user: any
) {
  const bookId = Number(req.query.bookId);
  const chapterId = Number(req.query.chapterId);

  if (!bookId || !chapterId) {
    res.status(400).json({ error: "缺少 bookId 或 chapterId 參數" });
    return;
  }

  const db = await getDb();
  if (!db) {
    res.status(500).json({ error: "資料庫連線失敗" });
    return;
  }

  // 取得書名和章節名
  const [book] = await db
    .select({ title: smartBooks.title })
    .from(smartBooks)
    .where(eq(smartBooks.id, bookId))
    .limit(1);
  const [chapter] = await db
    .select({ title: smartBookChapters.title })
    .from(smartBookChapters)
    .where(eq(smartBookChapters.id, chapterId))
    .limit(1);

  const bookTitle = book?.title || `書本 ${bookId}`;
  const chapterTitle = chapter?.title || `章節 ${chapterId}`;

  // 取得所有題目
  const questions = await db
    .select()
    .from(smartBookReviewQuestions)
    .where(
      and(
        eq(smartBookReviewQuestions.bookId, bookId),
        eq(smartBookReviewQuestions.chapterId, chapterId)
      )
    )
    .orderBy(smartBookReviewQuestions.createdAt);

  if (questions.length === 0) {
    res.status(404).json({ error: "該章節尚無題庫題目" });
    return;
  }

  // 建立 Word 文件
  const optionLabels = ["A", "B", "C", "D", "E", "F"];

  const paragraphs: Paragraph[] = [
    // 標題
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [
        new TextRun({
          text: `${bookTitle}`,
          bold: true,
          font: { name: "微軟正黑體", hint: "eastAsia" },
          size: 36,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      children: [
        new TextRun({
          text: `${chapterTitle} — 複習題庫`,
          font: { name: "微軟正黑體", hint: "eastAsia" },
          size: 28,
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `共 ${questions.length} 題　匯出日期：${new Date().toLocaleDateString("zh-TW")}`,
          font: { name: "微軟正黑體", hint: "eastAsia" },
          size: 20,
          color: "666666",
        }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
    }),
    // 分隔線
    new Paragraph({
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: "AAAAAA" },
      },
      children: [],
      spacing: { before: 0, after: 400 },
    }),
  ];

  // 題目區
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const options = q.options as string[];
    const correctIndex = q.correctIndex;

    // 題目
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `${i + 1}. ${q.question}`,
            bold: true,
            font: { name: "微軟正黑體", hint: "eastAsia" },
            size: 22,
          }),
        ],
        spacing: { before: 300, after: 120 },
      })
    );

    // 選項
    for (let j = 0; j < options.length; j++) {
      const isCorrect = j === correctIndex;
      paragraphs.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `　${optionLabels[j] || j + 1}. ${options[j]}${isCorrect ? "  ✓" : ""}`,
              font: { name: "微軟正黑體", hint: "eastAsia" },
              size: 22,
              bold: isCorrect,
              color: isCorrect ? "1E7E34" : "333333",
            }),
          ],
          spacing: { before: 60, after: 60 },
          indent: { left: 360 },
        })
      );
    }

    // 答案與解析
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `【答案】${optionLabels[correctIndex] || correctIndex + 1}`,
            bold: true,
            font: { name: "微軟正黑體", hint: "eastAsia" },
            size: 20,
            color: "1E7E34",
          }),
        ],
        spacing: { before: 120, after: 60 },
        indent: { left: 360 },
      })
    );

    if (q.hint) {
      paragraphs.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `【解析】${q.hint}`,
              font: { name: "微軟正黑體", hint: "eastAsia" },
              size: 20,
              color: "555555",
              italics: true,
            }),
          ],
          spacing: { before: 60, after: 200 },
          indent: { left: 360 },
        })
      );
    }

    // 每題之間加分隔
    if (i < questions.length - 1) {
      paragraphs.push(
        new Paragraph({
          border: {
            bottom: { style: BorderStyle.DOTTED, size: 3, color: "DDDDDD" },
          },
          children: [],
          spacing: { before: 100, after: 100 },
        })
      );
    }
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: { name: "微軟正黑體", hint: "eastAsia" },
            size: 22,
          },
          paragraph: {
            spacing: { line: 360, lineRule: "auto" as any },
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
            size: 36,
            font: { name: "微軟正黑體", hint: "eastAsia" },
            color: "1F3864",
          },
        },
        {
          id: "Heading2",
          name: "Heading 2",
          basedOn: "Normal",
          next: "Normal",
          run: {
            bold: true,
            size: 28,
            font: { name: "微軟正黑體", hint: "eastAsia" },
            color: "2E4057",
          },
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440,
              bottom: 1440,
              left: 1800,
              right: 1800,
            },
          },
        },
        children: paragraphs,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const safeChapterTitle = encodeURIComponent(chapterTitle);
  const date = new Date().toLocaleDateString("zh-TW").replace(/\//g, "-");

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename*=UTF-8''${safeChapterTitle}_\u8907\u7fd2\u984c\u5eab_${date}.docx`
  );
  res.send(buffer);
}
