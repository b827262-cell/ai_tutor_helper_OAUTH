/**
 * 智能題庫下載服務
 * 支援：Word/PDF 考卷格式、Excel/CSV 格式
 */
import { Request, Response } from "express";
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType,
  BorderStyle, Table, TableRow, TableCell, WidthType, ShadingType,
} from "docx";
import * as XLSX from "xlsx";
import { getDb } from "./db";
import { aiGeneratedExams, aiGeneratedQuestions } from "../drizzle/schema";
import { eq, asc } from "drizzle-orm";

interface ExamQuestion {
  id: number;
  question: string;
  questionType: string | null;
  options: string | Record<string, string> | null;
  correctAnswer: string | null;
  explanation: string | null;
  difficulty: string | null;
  sortOrder: number | null;
}

interface ExamData {
  id: number;
  title: string;
  description: string | null;
  category: string | null;
  questions: ExamQuestion[];
}

async function getExamWithQuestions(examId: number): Promise<ExamData | null> {
  const db = await getDb();
  if (!db) return null;
  const [exam] = await db.select().from(aiGeneratedExams).where(eq(aiGeneratedExams.id, examId)).limit(1);
  if (!exam) return null;
  const questions = await db.select().from(aiGeneratedQuestions)
    .where(eq(aiGeneratedQuestions.examId, examId))
    .orderBy(asc(aiGeneratedQuestions.sortOrder));
  return { ...exam, questions };
}

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

function parseOptions(optionsRaw: string | Record<string, string> | null): string[] {
  if (!optionsRaw) return [];
  // MySQL JSON 欄位會自動解析為物件，直接處理
  if (typeof optionsRaw === 'object' && !Array.isArray(optionsRaw)) {
    return OPTION_LABELS
      .filter(label => (optionsRaw as Record<string, string>)[label] !== undefined)
      .map(label => (optionsRaw as Record<string, string>)[label]);
  }
  if (Array.isArray(optionsRaw)) return optionsRaw as unknown as string[];
  // 字串格式：嘗試 JSON 解析
  try {
    const parsed = JSON.parse(optionsRaw as string);
    if (Array.isArray(parsed)) return parsed;
    if (typeof parsed === 'object' && parsed !== null) {
      return OPTION_LABELS
        .filter(label => parsed[label] !== undefined)
        .map(label => parsed[label]);
    }
    return [];
  } catch {
    return [];
  }
}

const DIFFICULTY_MAP: Record<string, string> = {
  easy: '簡單', medium: '中等', hard: '困難', mixed: '混合',
};

// ==================== Word 匯出 ====================
export async function handleExamExportWord(req: Request, res: Response) {
  try {
    const examId = parseInt(req.params.examId);
    if (isNaN(examId)) {
      res.status(400).json({ error: '無效的題庫 ID' });
      return;
    }
    const exam = await getExamWithQuestions(examId);
    if (!exam) {
      res.status(404).json({ error: '題庫不存在' });
      return;
    }

    const includeAnswers = req.query.includeAnswers === 'true';
    const questionType = req.query.questionType as string || 'all'; // 'all' | 'multiple_choice' | 'essay'

    const children: any[] = [];

    // 標題
    children.push(new Paragraph({
      text: exam.title,
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }));

    if (exam.description) {
      children.push(new Paragraph({
        children: [new TextRun({ text: `說明：${exam.description}`, italics: true, color: '666666' })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 },
      }));
    }

    if (exam.category) {
      children.push(new Paragraph({
        children: [new TextRun({ text: `科目：${exam.category}`, bold: true })],
        spacing: { after: 400 },
      }));
    }

    // 選擇題
    const mcQuestions = exam.questions.filter(q =>
      !q.questionType || q.questionType === 'multiple_choice' || q.questionType === 'single_choice'
    );
    const essayQuestions = exam.questions.filter(q => q.questionType === 'essay');

    if ((questionType === 'all' || questionType === 'multiple_choice') && mcQuestions.length > 0) {
      children.push(new Paragraph({
        text: '一、選擇題',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 400, after: 200 },
      }));

      mcQuestions.forEach((q, idx) => {
        const options = parseOptions(q.options);
        const difficulty = q.difficulty ? DIFFICULTY_MAP[q.difficulty] || q.difficulty : '';

        children.push(new Paragraph({
          children: [
            new TextRun({ text: `${idx + 1}. `, bold: true }),
            new TextRun({ text: q.question }),
            difficulty ? new TextRun({ text: `  【${difficulty}】`, color: '888888', size: 18 }) : new TextRun(''),
          ],
          spacing: { before: 200, after: 100 },
        }));

        options.forEach((opt, optIdx) => {
          children.push(new Paragraph({
            children: [new TextRun({ text: `　（${OPTION_LABELS[optIdx]}）${opt}` })],
            spacing: { after: 60 },
          }));
        });

        if (includeAnswers) {
          children.push(new Paragraph({
            children: [
              new TextRun({ text: `答案：${q.correctAnswer || ''}`, bold: true, color: '1a56db' }),
            ],
            spacing: { before: 100, after: 60 },
          }));
          if (q.explanation) {
            children.push(new Paragraph({
              children: [new TextRun({ text: `解析：${q.explanation}`, color: '555555', size: 18 })],
              spacing: { after: 200 },
            }));
          }
        }
        children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
      });
    }

    // 申論題
    if ((questionType === 'all' || questionType === 'essay') && essayQuestions.length > 0) {
      children.push(new Paragraph({
        text: '二、申論題',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 600, after: 200 },
      }));

      essayQuestions.forEach((q, idx) => {
        const difficulty = q.difficulty ? DIFFICULTY_MAP[q.difficulty] || q.difficulty : '';
        children.push(new Paragraph({
          children: [
            new TextRun({ text: `${idx + 1}. `, bold: true }),
            new TextRun({ text: q.question }),
            difficulty ? new TextRun({ text: `  【${difficulty}】`, color: '888888', size: 18 }) : new TextRun(''),
          ],
          spacing: { before: 200, after: 100 },
        }));

        // 作答空白
        if (!includeAnswers) {
          for (let i = 0; i < 6; i++) {
            children.push(new Paragraph({
              children: [new TextRun({ text: '　' })],
              border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: 'cccccc' } },
              spacing: { after: 60 },
            }));
          }
        } else if (q.correctAnswer || q.explanation) {
          children.push(new Paragraph({
            children: [new TextRun({ text: '參考答案：', bold: true, color: '1a56db' })],
            spacing: { before: 100, after: 60 },
          }));
          children.push(new Paragraph({
            children: [new TextRun({ text: q.correctAnswer || q.explanation || '', color: '333333' })],
            spacing: { after: 200 },
          }));
        }
        children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
      });
    }

    // 答案卷（不含解析的版本，附在最後）
    if (includeAnswers && mcQuestions.length > 0 && questionType !== 'essay') {
      children.push(new Paragraph({
        text: '--- 答案對照表 ---',
        heading: HeadingLevel.HEADING_2,
        alignment: AlignmentType.CENTER,
        spacing: { before: 800, after: 200 },
      }));
      const answerRows: string[] = [];
      mcQuestions.forEach((q, idx) => {
        answerRows.push(`${idx + 1}. ${q.correctAnswer || ''}`);
      });
      // 每行 5 題
      for (let i = 0; i < answerRows.length; i += 5) {
        children.push(new Paragraph({
          children: [new TextRun({ text: answerRows.slice(i, i + 5).join('　　') })],
          spacing: { after: 80 },
        }));
      }
    }

    const doc = new Document({
      sections: [{ properties: {}, children }],
    });

    const buffer = await Packer.toBuffer(doc);
    const safeTitle = exam.title.replace(/[^\w\u4e00-\u9fff]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeTitle)}.docx`);
    res.send(buffer);
  } catch (err) {
    console.error('[aiExamExporter] Word export error:', err);
    res.status(500).json({ error: '匯出失敗' });
  }
}

// ==================== Excel 匯出 ====================
export async function handleExamExportExcel(req: Request, res: Response) {
  try {
    const examId = parseInt(req.params.examId);
    if (isNaN(examId)) {
      res.status(400).json({ error: '無效的題庫 ID' });
      return;
    }
    const exam = await getExamWithQuestions(examId);
    if (!exam) {
      res.status(404).json({ error: '題庫不存在' });
      return;
    }

    const wb = XLSX.utils.book_new();

    // 選擇題工作表
    const mcQuestions = exam.questions.filter(q =>
      !q.questionType || q.questionType === 'multiple_choice' || q.questionType === 'single_choice'
    );
    if (mcQuestions.length > 0) {
      const mcData = mcQuestions.map((q, idx) => {
        const options = parseOptions(q.options);
        return {
          '題號': idx + 1,
          '題目': q.question,
          '選項A': options[0] || '',
          '選項B': options[1] || '',
          '選項C': options[2] || '',
          '選項D': options[3] || '',
          '正確答案': q.correctAnswer || '',
          '解析': q.explanation || '',
          '難度': q.difficulty ? (DIFFICULTY_MAP[q.difficulty] || q.difficulty) : '',
        };
      });
      const ws = XLSX.utils.json_to_sheet(mcData);
      ws['!cols'] = [
        { wch: 6 }, { wch: 60 }, { wch: 30 }, { wch: 30 }, { wch: 30 }, { wch: 30 },
        { wch: 10 }, { wch: 60 }, { wch: 8 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, '選擇題');
    }

    // 申論題工作表
    const essayQuestions = exam.questions.filter(q => q.questionType === 'essay');
    if (essayQuestions.length > 0) {
      const essayData = essayQuestions.map((q, idx) => ({
        '題號': idx + 1,
        '題目': q.question,
        '參考答案': q.correctAnswer || q.explanation || '',
        '難度': q.difficulty ? (DIFFICULTY_MAP[q.difficulty] || q.difficulty) : '',
      }));
      const ws2 = XLSX.utils.json_to_sheet(essayData);
      ws2['!cols'] = [{ wch: 6 }, { wch: 80 }, { wch: 100 }, { wch: 8 }];
      XLSX.utils.book_append_sheet(wb, ws2, '申論題');
    }

    // 題庫資訊工作表
    const infoData = [
      { '欄位': '題庫名稱', '內容': exam.title },
      { '欄位': '說明', '內容': exam.description || '' },
      { '欄位': '科目分類', '內容': exam.category || '' },
      { '欄位': '選擇題數', '內容': mcQuestions.length },
      { '欄位': '申論題數', '內容': essayQuestions.length },
    ];
    const wsInfo = XLSX.utils.json_to_sheet(infoData);
    wsInfo['!cols'] = [{ wch: 12 }, { wch: 60 }];
    XLSX.utils.book_append_sheet(wb, wsInfo, '題庫資訊');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const safeTitle = exam.title.replace(/[^\w\u4e00-\u9fff]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeTitle)}.xlsx`);
    res.send(buffer);
  } catch (err) {
    console.error('[aiExamExporter] Excel export error:', err);
    res.status(500).json({ error: '匯出失敗' });
  }
}

// ==================== 批次下載 ZIP ====================
import archiver from "archiver";
import { inArray } from "drizzle-orm";

export async function handleBatchExamDownload(req: Request, res: Response) {
  try {
    const { examIds, includeAnswers = true, format = 'word' } = req.body as {
      examIds: number[];
      includeAnswers?: boolean;
      format?: 'word' | 'excel';
    };

    if (!Array.isArray(examIds) || examIds.length === 0) {
      res.status(400).json({ error: '請提供題庫 ID 列表' });
      return;
    }

    if (examIds.length > 100) {
      res.status(400).json({ error: '一次最多下載 100 個題庫' });
      return;
    }

    const db = await getDb();
    if (!db) {
      res.status(500).json({ error: '資料庫連線失敗' });
      return;
    }

    // 批次查詢所有題庫
    const exams = await db.select().from(aiGeneratedExams)
      .where(inArray(aiGeneratedExams.id, examIds));

    if (exams.length === 0) {
      res.status(404).json({ error: '找不到指定題庫' });
      return;
    }

    // 批次查詢所有題目
    const allQuestions = await db.select().from(aiGeneratedQuestions)
      .where(inArray(aiGeneratedQuestions.examId, examIds))
      .orderBy(asc(aiGeneratedQuestions.sortOrder));

    // 建立 examId -> questions 的 Map
    const questionsByExam = new Map<number, ExamQuestion[]>();
    for (const q of allQuestions) {
      if (!questionsByExam.has(q.examId)) questionsByExam.set(q.examId, []);
      questionsByExam.get(q.examId)!.push(q as ExamQuestion);
    }

    const date = new Date().toLocaleDateString('zh-TW').replace(/\//g, '-');
    const zipName = `題庫批次下載_${date}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(zipName)}`);

    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('error', (err: Error) => {
      console.error('[batchDownload] archiver error:', err);
    });
    archive.pipe(res);

    for (const exam of exams) {
      const questions = questionsByExam.get(exam.id) || [];
      const examData: ExamData = { ...exam, questions };
      const safeTitle = exam.title.replace(/[^\w\u4e00-\u9fff]/g, '_').slice(0, 60);

      if (format === 'excel') {
        // Excel 格式
        const wb = XLSX.utils.book_new();
        const mcQuestions = questions.filter(q =>
          !q.questionType || q.questionType === 'multiple_choice' || q.questionType === 'single_choice'
        );
        const essayQs = questions.filter(q => q.questionType === 'essay');

        if (mcQuestions.length > 0) {
          const mcData = mcQuestions.map((q, idx) => {
            const options = parseOptions(q.options);
            return {
              '題號': idx + 1, '題目': q.question,
              '選項A': options[0] || '', '選項B': options[1] || '',
              '選項C': options[2] || '', '選項D': options[3] || '',
              '正確答案': q.correctAnswer || '', '解析': q.explanation || '',
              '難度': q.difficulty ? (DIFFICULTY_MAP[q.difficulty] || q.difficulty) : '',
            };
          });
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mcData), '選擇題');
        }
        if (essayQs.length > 0) {
          const essayData = essayQs.map((q, idx) => ({
            '題號': idx + 1, '題目': q.question,
            '參考答案': q.correctAnswer || q.explanation || '',
            '難度': q.difficulty ? (DIFFICULTY_MAP[q.difficulty] || q.difficulty) : '',
          }));
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(essayData), '申論題');
        }
        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        archive.append(buffer, { name: `${safeTitle}.xlsx` });
      } else {
        // Word 格式
        const children: any[] = [];
        children.push(new Paragraph({
          text: exam.title, heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER, spacing: { after: 200 },
        }));
        if (exam.category) {
          children.push(new Paragraph({
            children: [new TextRun({ text: `科目：${exam.category}`, bold: true })],
            spacing: { after: 400 },
          }));
        }

        const mcQuestions = questions.filter(q =>
          !q.questionType || q.questionType === 'multiple_choice' || q.questionType === 'single_choice'
        );
        const essayQs = questions.filter(q => q.questionType === 'essay');

        if (mcQuestions.length > 0) {
          children.push(new Paragraph({
            text: '一、選擇題', heading: HeadingLevel.HEADING_2,
            spacing: { before: 400, after: 200 },
          }));
          mcQuestions.forEach((q, idx) => {
            const options = parseOptions(q.options);
            children.push(new Paragraph({
              children: [
                new TextRun({ text: `${idx + 1}. `, bold: true }),
                new TextRun({ text: q.question }),
              ],
              spacing: { before: 200, after: 100 },
            }));
            options.forEach((opt, optIdx) => {
              children.push(new Paragraph({
                children: [new TextRun({ text: `　（${OPTION_LABELS[optIdx]}）${opt}` })],
                spacing: { after: 60 },
              }));
            });
            if (includeAnswers) {
              children.push(new Paragraph({
                children: [new TextRun({ text: `答案：${q.correctAnswer || ''}`, bold: true, color: '1a56db' })],
                spacing: { before: 100, after: 60 },
              }));
              if (q.explanation) {
                children.push(new Paragraph({
                  children: [new TextRun({ text: `解析：${q.explanation}`, color: '555555', size: 18 })],
                  spacing: { after: 200 },
                }));
              }
            }
          });
        }

        if (essayQs.length > 0) {
          children.push(new Paragraph({
            text: '二、申論題', heading: HeadingLevel.HEADING_2,
            spacing: { before: 600, after: 200 },
          }));
          essayQs.forEach((q, idx) => {
            children.push(new Paragraph({
              children: [
                new TextRun({ text: `${idx + 1}. `, bold: true }),
                new TextRun({ text: q.question }),
              ],
              spacing: { before: 200, after: 100 },
            }));
            if (includeAnswers && (q.correctAnswer || q.explanation)) {
              children.push(new Paragraph({
                children: [new TextRun({ text: `參考答案：${q.correctAnswer || q.explanation || ''}`, color: '555555' })],
                spacing: { after: 200 },
              }));
            }
          });
        }

        const doc = new Document({ sections: [{ properties: {}, children }] });
        const buffer = await Packer.toBuffer(doc);
        archive.append(buffer, { name: `${safeTitle}.docx` });
      }
    }

    await archive.finalize();
  } catch (err) {
    console.error('[batchDownload] error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: '批次下載失敗' });
    }
  }
}
