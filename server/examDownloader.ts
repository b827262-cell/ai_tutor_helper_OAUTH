import { z } from 'zod';
import { publicProcedure, protectedProcedure, router } from './_core/trpc';
import { TRPCError } from '@trpc/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { storagePut } from './storage';
import https from 'https';

const execAsync = promisify(exec);

// 文件下載狀態
interface FileDownloadStatus {
  id: string; // 文件唯一 ID
  url: string; // 下載 URL
  fileName: string; // 文件名
  examName: string; // 考試名稱
  categoryName: string; // 類科名稱
  subjectName: string; // 科目名稱
  type: 'question' | 'answer'; // 類型（試題或答案）
  status: 'pending' | 'downloading' | 'completed' | 'failed'; // 狀態
  progress: number; // 下載進度（0-100）
  error?: string; // 錯誤信息
  startTime?: number; // 開始時間
  endTime?: number; // 結束時間
}

// 下載任務狀態
interface DownloadTask {
  id: string;
  year: number;
  examCode: string;
  categories?: string[]; // 選擇的類科代碼列表（舊版）
  subjects?: Array<{ categoryCode: string; subjectCode: string }>; // 選擇的科目列表（新版）
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  totalFiles: number;
  downloadedFiles: number;
  failedFiles: number;
  pendingFiles: number; // 等待中的文件數
  downloadingFiles: number; // 下載中的文件數
  files: FileDownloadStatus[]; // 文件列表
  startTime: number;
  endTime?: number;
  error?: string;
  autoUpload: boolean; // 是否自動上傳
}

// 並發控制：最多同時下載 2 個文件（降低並發避免限速）
const MAX_CONCURRENT_DOWNLOADS = 2;

// 內存中的任務佇列（生產環境應該使用 Redis 或數據庫）
const downloadTasks = new Map<string, DownloadTask>();

// 正在下載的文件追蹤（用於並發控制）
const activeDownloads = new Map<string, Promise<void>>();

export const examDownloaderRouter = router({
  /**
   * 列出可下載的考試
   */
  listAvailableExams: publicProcedure
    .input(z.object({
      year: z.number().optional(),
    }))
    .query(async ({ input }) => {
      try {
        const { year } = input;
        
        // 如果指定年度，讀取該年度的 JSON 文件
        if (year) {
          const jsonPath = path.join(process.cwd(), `data/exam_structure_${year}.json`);
          
          try {
            const content = await fs.readFile(jsonPath, 'utf-8');
            const data = JSON.parse(content);
            return [data];
          } catch (error) {
            // 文件不存在，返回空數組
            console.log(`JSON 文件不存在: ${jsonPath}`);
            return [];
          }
        }
        
        // 未指定年度，列出所有已解析的年度
        const dataDir = path.join(process.cwd(), 'data');
        
        try {
          const files = await fs.readdir(dataDir);
          const examFiles = files.filter(f => f.startsWith('exam_structure_') && f.endsWith('.json'));
          
          const results = [];
          for (const file of examFiles) {
            const content = await fs.readFile(path.join(dataDir, file), 'utf-8');
            const data = JSON.parse(content);
            results.push(data);
          }
          
          return results.sort((a, b) => b.year - a.year);
        } catch (error) {
          console.error('讀取 data 目錄失敗:', error);
          return [];
        }
      } catch (error) {
        console.error('列出可下載考試失敗:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: '列出可下載考試失敗',
        });
      }
    }),

  /**
   * 觸發下載任務
   */
  startDownload: protectedProcedure
    .input(z.object({
      year: z.number(),
      examCode: z.string(),
      categories: z.array(z.string()).optional(), // 選擇的類科代碼列表（舊版）
      subjects: z.array(z.object({
        categoryCode: z.string(),
        subjectCode: z.string(),
      })).optional(), // 選擇的科目列表（新版）
      autoUpload: z.boolean().default(false),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        const { year, examCode, categories, subjects, autoUpload } = input;
        
        // 檢查權限（只有管理員和教務可以下載）
        if (ctx.user.role !== 'admin' && ctx.user.role !== 'academic_affairs') {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: '您沒有權限執行此操作',
          });
        }
        
        // 生成任務 ID
        const taskId = `${year}_${examCode}_${Date.now()}`;
        
        // 創建任務
        const task: DownloadTask = {
          id: taskId,
          year,
          examCode,
          categories,
          subjects,
          status: 'pending',
          progress: 0,
          totalFiles: 0,
          downloadedFiles: 0,
          failedFiles: 0,
          pendingFiles: 0,
          downloadingFiles: 0,
          files: [],
          startTime: Date.now(),
          autoUpload,
        };
        
        downloadTasks.set(taskId, task);
        
        // 異步執行下載
        executeDownload(taskId, year, examCode, categories, subjects, autoUpload).catch(error => {
          console.error('下載失敗:', error);
          const task = downloadTasks.get(taskId);
          if (task) {
            task.status = 'failed';
            task.error = error.message;
            task.endTime = Date.now();
          }
        });
        
        return { taskId, message: '下載任務已啟動' };
      } catch (error) {
        console.error('啟動下載任務失敗:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error instanceof Error ? error.message : '啟動下載任務失敗',
        });
      }
    }),

  /**
   * 查詢下載進度
   */
  getDownloadStatus: protectedProcedure
    .input(z.object({
      taskId: z.string(),
    }))
    .query(async ({ input }) => {
      const task = downloadTasks.get(input.taskId);
      
      if (!task) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: '找不到該下載任務',
        });
      }
      
      return task;
    }),

  /**
   * 列出所有下載任務
   */
  listDownloadTasks: protectedProcedure
    .query(async () => {
      return Array.from(downloadTasks.values()).sort((a, b) => b.startTime - a.startTime);
    }),

  /**
   * 刪除下載任務
   */
  deleteDownloadTask: protectedProcedure
    .input(z.object({
      taskId: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      // 檢查權限
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'academic_affairs') {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: '您沒有權限執行此操作',
        });
      }
      
      const task = downloadTasks.get(input.taskId);
      
      if (!task) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: '找不到該下載任務',
        });
      }
      
      // 只能刪除已完成或失敗的任務
      if (task.status === 'running') {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: '無法刪除正在運行的任務',
        });
      }
      
      downloadTasks.delete(input.taskId);
      
      return { success: true };
    }),

  /**
   * 添加考試（手動添加考試資料）
   */
  addExam: protectedProcedure
    .input(z.object({
      year: z.number(),
      examCode: z.string(),
      examName: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        // 檢查權限
        if (ctx.user.role !== 'admin' && ctx.user.role !== 'academic_affairs') {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: '您沒有權限執行此操作',
          });
        }

        const { year, examCode, examName } = input;
        const jsonPath = path.join(process.cwd(), `data/exam_structure_${year}.json`);
        
        // 讀取或創建 JSON 檔案
        let examData: any;
        try {
          const content = await fs.readFile(jsonPath, 'utf-8');
          examData = JSON.parse(content);
        } catch (error) {
          // 檔案不存在，創建新的
          examData = {
            year,
            exams: [],
          };
        }

        // 檢查考試是否已存在
        const existingExam = examData.exams.find((e: any) => e.exam_code === examCode);
        if (existingExam) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: '該考試代碼已存在',
          });
        }

        // 添加新考試
        examData.exams.push({
          exam_code: examCode,
          exam_name: examName,
          categories: [], // 空的類科列表，後續可以手動添加
        });

        // 確保 data 目錄存在
        const dataDir = path.join(process.cwd(), 'data');
        try {
          await fs.access(dataDir);
        } catch {
          await fs.mkdir(dataDir, { recursive: true });
        }

        // 儲存 JSON 檔案
        await fs.writeFile(jsonPath, JSON.stringify(examData, null, 2), 'utf-8');

        return { success: true, message: '考試添加成功' };
      } catch (error) {
        console.error('添加考試失敗:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error instanceof Error ? error.message : '添加考試失敗',
        });
      }
    }),

  /**
   * 抓取考選部考試資料（使用 Puppeteer 爬蟲）
   */
  fetchExamData: protectedProcedure
    .input(z.object({
      year: z.number(),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        // 檢查權限
        if (ctx.user.role !== 'admin' && ctx.user.role !== 'academic_affairs') {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: '您沒有權限執行此操作',
          });
        }

        const { year } = input;
        
        // 動態引入 moexCrawler
        const { fetchMoexExamData } = await import('./moexCrawler');
        
        // 爬取考選部資料
        const examData = await fetchMoexExamData(year);
        
        // 儲存到 JSON 檔案
        const jsonPath = path.join(process.cwd(), `data/exam_structure_${year}.json`);
        
        // 確保 data 目錄存在
        const dataDir = path.join(process.cwd(), 'data');
        try {
          await fs.access(dataDir);
        } catch {
          await fs.mkdir(dataDir, { recursive: true });
        }

        // 儲存 JSON 檔案
        await fs.writeFile(jsonPath, JSON.stringify(examData, null, 2), 'utf-8');

        return { 
          success: true, 
          message: `成功抓取 ${examData.exams.length} 個考試資料`,
          examCount: examData.exams.length,
        };
      } catch (error) {
        console.error('抓取考試資料失敗:', error);
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error instanceof Error ? error.message : '抓取考試資料失敗',
        });
      }
    }),
});

/**
 * 執行下載任務（帶並發控制和自動遞補）
 */
async function executeDownload(
  taskId: string, 
  year: number, 
  examCode: string, 
  categories: string[] | undefined,
  subjects: Array<{ categoryCode: string; subjectCode: string }> | undefined,
  autoUpload: boolean
) {
  const task = downloadTasks.get(taskId);
  if (!task) return;
  
  try {
    task.status = 'running';
    
    // 讀取考試結構 JSON
    const jsonPath = path.join(process.cwd(), `data/exam_structure_${year}.json`);
    const content = await fs.readFile(jsonPath, 'utf-8');
    const examData = JSON.parse(content);
    
    // 找到對應的考試
    const exam = examData.exams.find((e: any) => e.exam_code === examCode);
    if (!exam) {
      throw new Error(`找不到考試代碼 ${examCode}`);
    }
    
    // 構建下載列表
    const downloadList: Array<{
      url: string;
      examName: string;
      categoryName: string;
      subjectName: string;
      type: 'question' | 'answer';
    }> = [];
    
    // 優先使用 subjects 參數（新版）
    if (subjects && subjects.length > 0) {
      // 按科目下載
      for (const subjectRef of subjects) {
        const category = exam.categories.find((c: any) => c.category_code === subjectRef.categoryCode);
        if (!category) continue;
        
        const subject = category.subjects.find((s: any) => s.subject_code === subjectRef.subjectCode);
        if (!subject) continue;
        
        // 試題 URL
        const questionUrl = `https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=Q&code=${examCode}&c=${category.category_code}&s=${subject.subject_code}&q=1`;
        downloadList.push({
          url: questionUrl,
          examName: exam.exam_name,
          categoryName: category.category_name,
          subjectName: subject.subject_name,
          type: 'question',
        });
        
        // 答案 URL
        const answerUrl = `https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=S&code=${examCode}&c=${category.category_code}&s=${subject.subject_code}&q=1`;
        downloadList.push({
          url: answerUrl,
          examName: exam.exam_name,
          categoryName: category.category_name,
          subjectName: subject.subject_name,
          type: 'answer',
        });
      }
    } else if (categories && categories.length > 0) {
      // 按類科下載（舊版）
      const targetCategories = exam.categories.filter((c: any) => categories.includes(c.category_code));
      
      for (const category of targetCategories) {
        for (const subject of category.subjects) {
          // 試題 URL
          const questionUrl = `https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=Q&code=${examCode}&c=${category.category_code}&s=${subject.subject_code}&q=1`;
          downloadList.push({
            url: questionUrl,
            examName: exam.exam_name,
            categoryName: category.category_name,
            subjectName: subject.subject_name,
            type: 'question',
          });
          
          // 答案 URL
          const answerUrl = `https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=S&code=${examCode}&c=${category.category_code}&s=${subject.subject_code}&q=1`;
          downloadList.push({
            url: answerUrl,
            examName: exam.exam_name,
            categoryName: category.category_name,
            subjectName: subject.subject_name,
            type: 'answer',
          });
        }
      }
    } else {
      // 下載所有科目
      for (const category of exam.categories) {
        for (const subject of category.subjects) {
          // 試題 URL
          const questionUrl = `https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=Q&code=${examCode}&c=${category.category_code}&s=${subject.subject_code}&q=1`;
          downloadList.push({
            url: questionUrl,
            examName: exam.exam_name,
            categoryName: category.category_name,
            subjectName: subject.subject_name,
            type: 'question',
          });
          
          // 答案 URL
          const answerUrl = `https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=S&code=${examCode}&c=${category.category_code}&s=${subject.subject_code}&q=1`;
          downloadList.push({
            url: answerUrl,
            examName: exam.exam_name,
            categoryName: category.category_name,
            subjectName: subject.subject_name,
            type: 'answer',
          });
        }
      }
    }
    
    // 初始化文件列表
    task.files = downloadList.map((item, index) => {
      const typeName = item.type === 'question' ? '試題' : '答案';
      return {
        id: `${taskId}_${index}`,
        url: item.url,
        fileName: `${item.subjectName}_${typeName}.pdf`,
        examName: item.examName,
        categoryName: item.categoryName,
        subjectName: item.subjectName,
        type: item.type,
        status: 'pending' as const,
        progress: 0,
      };
    });
    
    task.totalFiles = task.files.length;
    task.downloadedFiles = 0;
    task.failedFiles = 0;
    task.pendingFiles = task.files.length;
    task.downloadingFiles = 0;
    
    console.log(`準備下載 ${task.files.length} 個文件，並發數: ${MAX_CONCURRENT_DOWNLOADS}`);
    
    // 創建下載目錄
    const outputDir = path.join(process.cwd(), 'downloads', `${year}_${examCode}`);
    await fs.mkdir(outputDir, { recursive: true });
    
    // 使用並發控制下載文件
    await downloadFilesWithConcurrency(task, outputDir, autoUpload);
    
    // 更新任務狀態
    task.status = task.failedFiles > 0 ? 'failed' : 'completed';
    task.endTime = Date.now();
    task.progress = 100;
    
    console.log(`下載任務完成: ${task.downloadedFiles} 成功, ${task.failedFiles} 失敗`)
    
  } catch (error) {
    console.error('下載執行失敗:', error);
    task.status = 'failed';
    task.error = error instanceof Error ? error.message : '下載失敗';
    task.endTime = Date.now();
  }
}

/**
 * 使用並發控制下載文件
 */
async function downloadFilesWithConcurrency(
  task: DownloadTask,
  outputDir: string,
  autoUpload: boolean
) {
  const queue = [...task.files];
  const activeDownloads: Array<{ file: FileDownloadStatus; promise: Promise<void> }> = [];
  
  while (queue.length > 0 || activeDownloads.length > 0) {
    // 啟動新的下載任務（直到達到並發限制）
    while (activeDownloads.length < MAX_CONCURRENT_DOWNLOADS && queue.length > 0) {
      const file = queue.shift()!;
      
      // 更新狀態為下載中
      file.status = 'downloading';
      file.startTime = Date.now();
      task.pendingFiles--;
      task.downloadingFiles++;
      
      // 啟動下載（加入請求間隔延遲，避免觸發限速）
      const downloadPromise = new Promise<void>(resolveDelay => setTimeout(resolveDelay, REQUEST_DELAY_MS))
        .then(() => downloadSingleFile(task, file, outputDir, autoUpload))
        .then(() => {
          // 下載成功
          file.status = 'completed';
          file.progress = 100;
          file.endTime = Date.now();
          task.downloadedFiles++;
          task.downloadingFiles--;
          
          // 更新整體進度
          task.progress = Math.round((task.downloadedFiles + task.failedFiles) / task.totalFiles * 100);
          
          console.log(`已下載 (${task.downloadedFiles}/${task.totalFiles}): ${file.fileName}`);
        })
        .catch((error) => {
          // 下載失敗
          file.status = 'failed';
          file.error = error instanceof Error ? error.message : String(error);
          file.endTime = Date.now();
          task.failedFiles++;
          task.downloadingFiles--;
          
          // 更新整體進度
          task.progress = Math.round((task.downloadedFiles + task.failedFiles) / task.totalFiles * 100);
          
          console.error(`下載失敗: ${file.fileName}`, error);
        });
      
      activeDownloads.push({ file, promise: downloadPromise });
    }
    
    // 等待任意一個下載完成
    if (activeDownloads.length > 0) {
      await Promise.race(activeDownloads.map(d => d.promise));
      
      // 移除已完成的下載
      for (let i = activeDownloads.length - 1; i >= 0; i--) {
        const { file } = activeDownloads[i];
        if (file.status === 'completed' || file.status === 'failed') {
          activeDownloads.splice(i, 1);
        }
      }
    }
  }
}

/**
 * 下載單個文件
 */
async function downloadSingleFile(
  task: DownloadTask,
  file: FileDownloadStatus,
  outputDir: string,
  autoUpload: boolean
): Promise<void> {
  // 創建子目錄
  const categoryDir = path.join(outputDir, file.examName, file.categoryName);
  await fs.mkdir(categoryDir, { recursive: true });
  
  // 生成文件路徑
  const filePath = path.join(categoryDir, file.fileName);
  
  // 下載文件
  await downloadFile(file.url, filePath);
  
  // 如果啟用自動上傳，上傳到知識庫
  if (autoUpload) {
    try {
      await uploadSingleFileToKnowledgeBase(filePath, {
        year: task.year,
        examCode: task.examCode,
        examName: file.examName,
        categoryName: file.categoryName,
        subjectName: file.subjectName,
        type: file.type,
        fileName: file.fileName,
      });
      console.log(`已上傳到知識庫: ${file.fileName}`);
    } catch (error) {
      console.error(`上傳到知識庫失敗: ${file.fileName}`, error);
      // 上傳失敗不影響下載狀態
    }
  }
}

// 請求間隔延遲（避免觸發限速）
const REQUEST_DELAY_MS = 1500; // 每次請求間险4秒

// User-Agent 輪換清單
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
];
let uaIndex = 0;

/**
 * 使用 Node.js 下載文件（帶重試機制與指數退避）
 */
function downloadFile(url: string, outputPath: string, attempt = 1): Promise<void> {
  const maxRetries = 4;
  const ua = USER_AGENTS[uaIndex % USER_AGENTS.length];
  uaIndex++;

  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        'User-Agent': ua,
        'Accept': 'application/pdf,*/*',
        'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
        'Connection': 'keep-alive',
      },
      // 跳過 SSL 驗證（考選部網站證書可能有問題）
      rejectUnauthorized: false,
    }, (response) => {
      // 處理重定向
      if (response.statusCode === 301 || response.statusCode === 302) {
        const redirectUrl = response.headers.location;
        if (redirectUrl) {
          downloadFile(redirectUrl, outputPath, attempt).then(resolve).catch(reject);
          return;
        }
      }

      // 429 限速：指數退避重試
      if (response.statusCode === 429) {
        // 消耗响應防止 socket hang
        response.resume();
        if (attempt <= maxRetries) {
          const waitMs = Math.pow(2.5, attempt) * 1000; // 2.5s, 6.25s, 15.6s, 39s
          console.warn(`[downloadFile] 429 限速，第 ${attempt} 次重試，等待 ${Math.round(waitMs / 1000)}秒... URL: ${url}`);
          setTimeout(() => {
            downloadFile(url, outputPath, attempt + 1).then(resolve).catch(reject);
          }, waitMs);
          return;
        }
        reject(new Error(`HTTP 429 限速（已重試 ${maxRetries} 次）: ${url}`));
        return;
      }

      // 5xx 伺服器錯誤：短暫重試
      if (response.statusCode && response.statusCode >= 500 && attempt <= maxRetries) {
        response.resume();
        const waitMs = attempt * 2000;
        console.warn(`[downloadFile] HTTP ${response.statusCode}，第 ${attempt} 次重試，等待 ${waitMs / 1000}秒...`);
        setTimeout(() => {
          downloadFile(url, outputPath, attempt + 1).then(resolve).catch(reject);
        }, waitMs);
        return;
      }
      
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`HTTP ${response.statusCode}: ${url}`));
        return;
      }
      
      const fileStream = require('fs').createWriteStream(outputPath);
      response.pipe(fileStream);
      
      fileStream.on('finish', () => {
        fileStream.close();
        resolve();
      });
      
      fileStream.on('error', (error: Error) => {
        require('fs').unlink(outputPath, () => {});
        reject(error);
      });
    }).on('error', (error) => {
      if (attempt <= maxRetries) {
        const waitMs = attempt * 2000;
        console.warn(`[downloadFile] 網路錯誤，第 ${attempt} 次重試，等待 ${waitMs / 1000}秒...`, error.message);
        setTimeout(() => {
          downloadFile(url, outputPath, attempt + 1).then(resolve).catch(reject);
        }, waitMs);
        return;
      }
      reject(error);
    });
  });
}

/**
 * 上傳單個文件到知識庫
 */
async function uploadSingleFileToKnowledgeBase(
  filePath: string,
  metadata: {
    year: number;
    examCode: string;
    examName: string;
    categoryName: string;
    subjectName: string;
    type: 'question' | 'answer';
    fileName: string;
  }
): Promise<void> {
  // 讀取文件
  const fileBuffer = await fs.readFile(filePath);
  
  // 生成 S3 文件名
  const s3Key = `exam-pdfs/${metadata.year}/${metadata.examCode}/${metadata.fileName}`;
  
  // 上傳到 S3
  const { url: fileUrl } = await storagePut(s3Key, fileBuffer, 'application/pdf');
  
  // 創建知識庫記錄
  const title = `${metadata.examName} - ${metadata.categoryName} - ${metadata.subjectName} (${metadata.type === 'question' ? '試題' : '答案'})`;
  
  // 動態導入 db 模塊
  const db = await import('./db');
  
  // 檢查是否已存在（根據 fileKey 去重）
  const existingPdfs = await db.getKnowledgeBasePdfs({ type: 'exam' });
  const exists = existingPdfs.some(pdf => pdf.fileKey === s3Key);
  
  if (exists) {
    console.log(`PDF 已存在，跳過: ${title}`);
    return;
  }
  
  // 創建知識庫記錄
  const pdfId = await db.createKnowledgeBasePdf({
    title,
    fileName: metadata.fileName,
    fileUrl,
    fileKey: s3Key,
    type: 'exam',
    category: metadata.examName,
    source: 'exam_gov_crawler',
    status: 'pending',
    uploadedBy: 1, // 系統自動上傳
  });
  
  console.log(`已創建知識庫記錄: ${title} (ID: ${pdfId})`);
  
  // 異步觸發文字提取和題目拆解（不阻塞下載流程）
  (async () => {
    try {
      console.log(`[自動拆解] 開始處理 PDF: ${title}`);
      
      // 1. 提取 PDF 文字內容
      const { parsePdf } = await import('./pdfParser');
      const parseResult = await parsePdf(fileBuffer);
      
      console.log(`[自動拆解] 文字提取完成: ${parseResult.pageCount} 頁, ${parseResult.extractedContent.length} 字元`);
      
      // 2. 更新知識庫記錄
      await db.updateKnowledgeBasePdf(Number(pdfId), {
        pageCount: parseResult.pageCount,
        extractedContent: parseResult.extractedContent,
        status: 'completed',
      });
      
      console.log(`[自動文字提取] 已更新 extractedContent 字段，文字提取完成`);
      console.log(`[自動文字提取] PDF 已準備好，可以在知識庫頁面手動觸發拆解`);
      
      // 注意：自動拆解功能需要 subjectId 和 year 等字段，
      // 由於當前下載流程中沒有這些信息，
      // 所以只做文字提取，不自動拆解題目。
      // 用戶可以在知識庫頁面手動點擊「拆解題目」按鈕。
      
    } catch (error) {
      console.error(`[自動拆解] 錯誤:`, error);
      // 不拋出錯誤，避免影響下載流程
    }
  })();
}

/**
 * 上傳到知識庫（舊版，批量上傳）
 */
async function uploadToKnowledgeBase(downloadDir: string, year: number, examCode: string) {
  try {
    console.log(`開始上傳 ${downloadDir} 到知識庫...`);
    
    // 遞迴讀取所有 PDF 文件
    const pdfFiles = await findPdfFiles(downloadDir);
    
    console.log(`找到 ${pdfFiles.length} 個 PDF 文件`);
    
    // 動態導入 db 模塊
    const db = await import('./db');
    
    for (const pdfPath of pdfFiles) {
      try {
        // 讀取 PDF 文件
        const pdfBuffer = await fs.readFile(pdfPath);
        
        // 生成文件名（保留目錄結構）
        const relativePath = path.relative(downloadDir, pdfPath);
        const fileName = relativePath.replace(/\//g, '_');
        
        // 提取文件信息（從路徑中提取）
        // 路徑格式：考試名稱/類科名稱/科目名稱_試題.pdf
        const pathParts = relativePath.split(path.sep);
        const examName = pathParts[0] || `${year}年考試`;
        const categoryName = pathParts[1] || '未分類';
        const fileNamePart = pathParts[pathParts.length - 1];
        const subjectName = fileNamePart.replace(/_(試題|答案)\.pdf$/, '');
        
        // 生成標題
        const title = `${examName} - ${categoryName} - ${subjectName}`;
        
        // 上傳到 S3
        const fileKey = `exam-pdfs/${year}/${examCode}/${fileName}`;
        const { url } = await storagePut(
          fileKey,
          pdfBuffer,
          'application/pdf'
        );
        
        console.log(`已上傳: ${fileName} -> ${url}`);
        
        // 檢查是否已存在（根據 fileKey 去重）
        const existingPdfs = await db.getKnowledgeBasePdfs({ type: 'exam' });
        const exists = existingPdfs.some(pdf => pdf.fileKey === fileKey);
        
        if (exists) {
          console.log(`PDF 已存在，跳過: ${title}`);
          continue;
        }
        
        // 創建知識庫記錄
        const pdfId = await db.createKnowledgeBasePdf({
          title,
          fileName,
          fileUrl: url,
          fileKey,
          type: 'exam',
          category: examName,
          source: 'exam_gov_crawler',
          status: 'pending',
          uploadedBy: 1, // 系統自動上傳
        });
        
        console.log(`已創建知識庫記錄: ${title} (ID: ${pdfId})`);
        
        // TODO: 觸發自動拆解
        // 這部分需要調用 extractQuestions API
        // 由於是後台任務，可以異步執行
        
      } catch (error) {
        console.error(`上傳 ${pdfPath} 失敗:`, error);
      }
    }
    
  } catch (error) {
    console.error('上傳到知識庫失敗:', error);
  }
}

/**
 * 遞歸查找所有 PDF 文件
 */
async function findPdfFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  
  const entries = await fs.readdir(dir, { withFileTypes: true });
  
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    
    if (entry.isDirectory()) {
      const subResults = await findPdfFiles(fullPath);
      results.push(...subResults);
    } else if (entry.isFile() && entry.name.endsWith('.pdf')) {
      results.push(fullPath);
    }
  }
  
  return results;
}
