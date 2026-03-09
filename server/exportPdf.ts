import { Request, Response } from "express";
import { exec } from "child_process";
import { promisify } from "util";
import { writeFile, readFile, unlink } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { marked } from "marked";

const execAsync = promisify(exec);

/**
 * 將 Markdown 轉換為 HTML，加上中文字體與排版樣式
 */
function markdownToHtml(markdown: string): string {
  const body = marked.parse(markdown) as string;
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="UTF-8">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;700&display=swap');
  
  body {
    font-family: 'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', sans-serif;
    font-size: 13pt;
    line-height: 1.8;
    color: #1a1a1a;
    margin: 2.5cm 3cm;
    max-width: none;
  }
  
  h1 { font-size: 20pt; font-weight: 700; margin: 1.2em 0 0.5em; color: #1a3a6b; border-bottom: 2px solid #1a3a6b; padding-bottom: 0.2em; }
  h2 { font-size: 16pt; font-weight: 700; margin: 1em 0 0.4em; color: #1a3a6b; }
  h3 { font-size: 14pt; font-weight: 700; margin: 0.8em 0 0.3em; color: #2c5282; }
  
  p { margin: 0.5em 0; }
  
  ul, ol { margin: 0.5em 0 0.5em 1.5em; padding: 0; }
  li { margin: 0.3em 0; }
  
  strong { font-weight: 700; color: #1a1a1a; }
  em { font-style: italic; }
  
  code {
    font-family: 'Courier New', monospace;
    font-size: 11pt;
    background: #f4f4f4;
    padding: 0.1em 0.3em;
    border-radius: 3px;
    color: #c7254e;
  }
  
  pre {
    background: #f4f4f4;
    padding: 1em;
    border-radius: 5px;
    border-left: 4px solid #4a90d9;
    overflow: auto;
    margin: 0.8em 0;
  }
  
  pre code {
    background: none;
    padding: 0;
    color: #333;
    font-size: 10pt;
  }
  
  blockquote {
    border-left: 4px solid #4a90d9;
    margin: 0.8em 0;
    padding: 0.5em 1em;
    color: #555;
    background: #f8f9ff;
  }
  
  hr {
    border: none;
    border-top: 1px solid #ccc;
    margin: 1em 0;
  }
  
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 0.8em 0;
  }
  
  th, td {
    border: 1px solid #ccc;
    padding: 0.4em 0.8em;
    text-align: left;
  }
  
  th {
    background: #e8edf5;
    font-weight: 700;
  }
  
  .footer {
    margin-top: 2em;
    padding-top: 0.5em;
    border-top: 1px solid #ccc;
    font-size: 10pt;
    color: #888;
    text-align: right;
  }
</style>
</head>
<body>
${body}
<div class="footer">由 iBrain 智匯 AI 助教生成 · ${new Date().toLocaleDateString('zh-TW')}</div>
</body>
</html>`;
}

export async function handleExportPdf(req: Request, res: Response) {
  const tmpHtml = join(tmpdir(), `ibrain_export_${Date.now()}.html`);
  const tmpPdf = join(tmpdir(), `ibrain_export_${Date.now()}.pdf`);

  try {
    const { markdown } = req.body as { markdown?: string };
    if (!markdown || typeof markdown !== "string") {
      res.status(400).json({ error: "缺少 markdown 內容" });
      return;
    }

    const html = markdownToHtml(markdown);
    await writeFile(tmpHtml, html, "utf-8");

    // 使用 weasyprint 將 HTML 轉換為 PDF
    await execAsync(`weasyprint "${tmpHtml}" "${tmpPdf}" 2>&1`, { timeout: 30000 });

    const pdfBuffer = await readFile(tmpPdf);
    const date = new Date().toLocaleDateString("zh-TW").replace(/\//g, "-");

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''AI%E5%9B%9E%E7%AD%94_${date}.pdf`);
    res.send(pdfBuffer);
  } catch (e: any) {
    console.error("[exportPdf] Error:", e);
    res.status(500).json({ error: "PDF 匯出失敗：" + e.message });
  } finally {
    // 清理暫存檔
    try { await unlink(tmpHtml); } catch {}
    try { await unlink(tmpPdf); } catch {}
  }
}
