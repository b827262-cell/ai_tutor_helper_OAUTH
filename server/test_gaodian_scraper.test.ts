import { describe, it, expect } from 'vitest';
import { fetchGaodianPublicExams, fetchGaodianGraduateExams } from './db';

describe('高點考古題爬蟲測試', () => {
  it('應該能夠爬取高點公職考古題（114年度）', async () => {
    const result = await fetchGaodianPublicExams({ year: 114, page: 1 });
    
    console.log('爬取結果：', JSON.stringify(result, null, 2));
    
    expect(result.success).toBe(true);
    expect(result.exams).toBeInstanceOf(Array);
    expect(result.total).toBeGreaterThan(0);
    
    if (result.exams.length > 0) {
      const firstExam = result.exams[0];
      expect(firstExam).toHaveProperty('examCategory');
      expect(firstExam).toHaveProperty('subjectName');
      expect(firstExam).toHaveProperty('year');
      expect(firstExam).toHaveProperty('pdfUrl');
      expect(firstExam.pdfUrl).toMatch(/^https?:\/\//);
    }
  }, 30000); // 30秒超時

  it('應該能夠爬取高點研究所考古題（114年度）', async () => {
    const result = await fetchGaodianGraduateExams({ year: 114, page: 1 });
    
    console.log('爬取結果：', JSON.stringify(result, null, 2));
    
    expect(result.success).toBe(true);
    expect(result.exams).toBeInstanceOf(Array);
    expect(result.total).toBeGreaterThan(0);
    
    if (result.exams.length > 0) {
      const firstExam = result.exams[0];
      expect(firstExam).toHaveProperty('schoolName');
      expect(firstExam).toHaveProperty('departmentName');
      expect(firstExam).toHaveProperty('subjectName');
      expect(firstExam).toHaveProperty('year');
      expect(firstExam).toHaveProperty('pdfUrl');
      expect(firstExam.pdfUrl).toMatch(/^https?:\/\//);
    }
  }, 30000); // 30秒超時

  it('應該使用快取機制（第二次調用應該更快）', async () => {
    // 第一次調用
    const start1 = Date.now();
    const result1 = await fetchGaodianPublicExams({ year: 114, page: 1 });
    const duration1 = Date.now() - start1;
    
    // 第二次調用（應該使用快取）
    const start2 = Date.now();
    const result2 = await fetchGaodianPublicExams({ year: 114, page: 1 });
    const duration2 = Date.now() - start2;
    
    console.log(`第一次調用耗時：${duration1}ms`);
    console.log(`第二次調用耗時：${duration2}ms`);
    
    expect(result1.success).toBe(true);
    expect(result2.success).toBe(true);
    expect(result1.total).toBe(result2.total);
    
    // 第二次調用應該明顯更快（至少快 50%）
    expect(duration2).toBeLessThan(duration1 * 0.5);
  }, 60000); // 60秒超時
});
