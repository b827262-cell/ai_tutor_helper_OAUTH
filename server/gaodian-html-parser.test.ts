import { describe, it, expect } from 'vitest';
import { parseGaodianPublicHtml, parseGaodianGraduateHtml, generateIdmTxt } from './gaodian-html-parser';
import { readFileSync } from 'fs';

describe('高點考古題 HTML 解析器測試', () => {
  it('應該能夠解析包含 PDF 連結的 HTML', () => {
    // 測試用的簡單 HTML
    const html = `
      <html>
        <body>
          <table>
            <tr>
              <td>1</td>
              <td>地方特考</td>
              <td>土木施工學概要</td>
              <td>114</td>
              <td><a href="https://dklf1axgzp6at.cloudfront.net/Paper/KP/114/128595.pdf">下載</a></td>
            </tr>
            <tr>
              <td>2</td>
              <td>高普考</td>
              <td>行政法</td>
              <td>113</td>
              <td><a href="https://example.com/test.pdf">下載</a></td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const result = parseGaodianPublicHtml(html);
    
    expect(result).toBeInstanceOf(Array);
    expect(result.length).toBeGreaterThan(0);
    
    // 檢查第一個結果
    const firstExam = result[0];
    expect(firstExam).toHaveProperty('pdfUrl');
    expect(firstExam.pdfUrl).toMatch(/\.pdf$/);
  });

  it('應該能夠生成 IDM 格式的 TXT', () => {
    const exams = [
      {
        title: '測試考題1',
        pdfUrl: 'https://example.com/test1.pdf',
        examCategory: '地方特考',
        subjectName: '土木施工學',
        year: 114,
      },
      {
        title: '測試考題2',
        pdfUrl: 'https://example.com/test2.pdf',
        examCategory: '高普考',
        subjectName: '行政法',
        year: 113,
      },
    ];

    const txtContent = generateIdmTxt(exams);
    
    expect(txtContent).toContain('https://example.com/test1.pdf');
    expect(txtContent).toContain('https://example.com/test2.pdf');
    
    // 檢查格式：每行一個 URL
    const lines = txtContent.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[0]).toBe('https://example.com/test1.pdf');
    expect(lines[1]).toBe('https://example.com/test2.pdf');
  });

  it('應該能夠處理相對路徑的 PDF 連結', () => {
    const html = `
      <html>
        <body>
          <a href="/Paper/KP/114/128595.pdf">下載</a>
          <a href="./test.pdf">下載</a>
        </body>
      </html>
    `;

    const result = parseGaodianPublicHtml(html);
    
    expect(result.length).toBeGreaterThan(0);
    
    // 所有 URL 應該都是絕對路徑
    result.forEach(exam => {
      expect(exam.pdfUrl).toMatch(/^https?:\/\//);
    });
  });

  it('應該能夠去除重複的 PDF 連結', () => {
    const html = `
      <html>
        <body>
          <a href="https://example.com/test.pdf">下載1</a>
          <a href="https://example.com/test.pdf">下載2</a>
          <a href="https://example.com/test.pdf">下載3</a>
        </body>
      </html>
    `;

    const result = parseGaodianPublicHtml(html);
    
    // 應該只有一個結果（去重）
    expect(result.length).toBe(1);
    expect(result[0].pdfUrl).toBe('https://example.com/test.pdf');
  });

  it('應該能夠解析研究所考古題 HTML', () => {
    const html = `
      <html>
        <body>
          <table>
            <tr>
              <td>1</td>
              <td>私立長庚大學-資訊管理學系碩士班</td>
              <td>資料結構</td>
              <td>114</td>
              <td><a href="https://example.com/graduate.pdf">下載</a></td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const result = parseGaodianGraduateHtml(html);
    
    expect(result).toBeInstanceOf(Array);
    expect(result.length).toBeGreaterThan(0);
    
    const firstExam = result[0];
    expect(firstExam).toHaveProperty('schoolName');
    expect(firstExam).toHaveProperty('departmentName');
    expect(firstExam).toHaveProperty('subjectName');
  });
});
