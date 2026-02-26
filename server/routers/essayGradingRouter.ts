import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { invokeLLM } from "../_core/llm";
import { TRPCError } from "@trpc/server";
import { qaCache, essaySubmissions, essayGradings } from "../../drizzle/schema";
import { eq, desc, and, gte, lte, sql, inArray } from "drizzle-orm";
import {
  getEssayQuestions,
  getEssayYears,
  getEssaySubjects,
  getRandomEssayQuestion,
} from "../qaCacheService";

export const essayGradingRouter = router({
  // 獲取申論題列表（支援篩選）
  getEssayList: protectedProcedure
    .input(z.object({
      source: z.enum(['past_exam', 'featured', 'teacher']).optional(),
      year: z.string().optional(),
      subject: z.string().optional(),
      searchQuery: z.string().optional(),
      page: z.number().default(1),
      pageSize: z.number().default(20),
    }))
    .query(async ({ input }) => {
      try {
        const { page, pageSize, ...filters } = input;
        const offset = (page - 1) * pageSize;

        const { questions, total } = await getEssayQuestions({
          ...filters,
          limit: pageSize,
          offset,
        });

        return {
          data: questions.map(q => ({
            id: q.id,
            question: q.question,
            source: q.source,
            year: q.year,
            subject: q.subject,
            createdAt: q.created_at,
          })),
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.ceil(total / pageSize),
          },
        };
      } catch (error: any) {
        console.error("[getEssayList] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取申論題列表失敗",
        });
      }
    }),

  // 獲取年份列表
  getYears: protectedProcedure
    .query(async () => {
      try {
        const years = await getEssayYears();
        return { data: years };
      } catch (error: any) {
        console.error("[getYears] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取年份列表失敗",
        });
      }
    }),

  // 獲取考科列表
  getSubjects: protectedProcedure
    .query(async () => {
      try {
        const subjects = await getEssaySubjects();
        return { data: subjects };
      } catch (error: any) {
        console.error("[getSubjects] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取考科列表失敗",
        });
      }
    }),

  // 隨機獲取申論題（支援篩選）
  getRandomQuestionV2: protectedProcedure
    .input(z.object({
      source: z.enum(['past_exam', 'featured', 'teacher']).optional(),
      year: z.string().optional(),
      subject: z.string().optional(),
    }))
    .query(async ({ input }) => {
      try {
        const question = await getRandomEssayQuestion(input);

        if (!question) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "沒有找到符合條件的申論題",
          });
        }

        return {
          data: {
            id: question.id,
            question: question.question,
            standardAnswer: question.answer,
            source: question.source,
            year: question.year,
            subject: question.subject,
          },
        };
      } catch (error: any) {
        console.error("[getRandomQuestionV2] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取題目失敗",
        });
      }
    }),

  // 獲取指定申論題
  getQuestionById: protectedProcedure
    .input(z.object({
      id: z.number(),
    }))
    .query(async ({ input }) => {
      try {
        const db = await getDb();
        const [question] = await db
          .select()
          .from(qaCache)
          .where(and(
            eq(qaCache.id, input.id),
            eq(qaCache.category, 'exam')
          ));

        if (!question) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到該申論題",
          });
        }

        return {
          data: {
            id: question.id,
            question: question.question,
            standardAnswer: question.answer,
            source: question.source,
            year: question.year,
            subject: question.subject,
          },
        };
      } catch (error: any) {
        console.error("[getQuestionById] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取題目失敗",
        });
      }
    }),
  // 獲取隨機申論題
  getRandomQuestion: protectedProcedure
    .input(z.object({
      category: z.string().optional(),
    }))
    .query(async ({ input, ctx }) => {
      try {
        const db = await getDb();
        
        // 查詢所有申論題（category = 'exam'）
        const questions = await db
          .select()
          .from(qaCache)
          .where(eq(qaCache.category, 'exam'));
        
        if (questions.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "沒有找到申論題，請先在快取管理中新增申論題",
          });
        }
        
        // 隨機選擇一題
        const randomIndex = Math.floor(Math.random() * questions.length);
        const randomQuestion = questions[randomIndex];
        
        return {
          data: {
            id: randomQuestion.id,
            question: randomQuestion.question,
            standardAnswer: randomQuestion.answer,
            category: randomQuestion.category,
          },
        };
      } catch (error: any) {
        console.error("[getRandomQuestion] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取題目失敗",
        });
      }
    }),

  // 提交作答並批改
  submitAndGrade: protectedProcedure
    .input(z.object({
      cacheId: z.number(),
      question: z.string(),
      standardAnswer: z.string().min(1, "標準答案為必填欄位"),
      studentAnswer: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        // 1. 儲存作答記錄
        const db = await getDb();
        if (!db) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "資料庫連接失敗",
          });
        }
        
        const [submissionResult] = await db.insert(essaySubmissions).values({
          userId: ctx.user.id,
          cacheId: input.cacheId,
          question: input.question,
          standardAnswer: input.standardAnswer,
          studentAnswer: input.studentAnswer,
        });
        
        const submissionId = Number(submissionResult.insertId);
        
        // 2. 計算答案相似度（防作弊檢測）
        const calculateSimilarity = (str1: string, str2: string): number => {
          // 移除所有空白字符以提高檢測準確性
          const clean1 = str1.replace(/\s+/g, '');
          const clean2 = str2.replace(/\s+/g, '');
          
          // 計算 clean1 中有多少字符出現在 clean2 中（按順序）
          let matchCount = 0;
          let j = 0;
          
          for (let i = 0; i < clean1.length && j < clean2.length; i++) {
            if (clean1[i] === clean2[j]) {
              matchCount++;
              j++;
            }
          }
          
          // 相似度 = 匹配字符數 / 學生答案長度
          const similarity = Math.round((matchCount / clean1.length) * 100);
          return similarity;
        };
        
        const similarity = calculateSimilarity(input.studentAnswer, input.standardAnswer);
        const isCheating = similarity >= 80;
        
        // 3. 使用 LLM 批改
        const gradingPrompt = `你是一位專業的申論題批改老師。請根據以下資訊批改學生的答案：

【題目】
${input.question}

【標準答案】
${input.standardAnswer}

【學生答案】
${input.studentAnswer}

${isCheating ? '【重要提示】檢測到學生答案與標準答案高度相似（相似度 ' + similarity + '%），疑似直接抄襲標準答案。請在評分時考慮這一點，並在評語中明確指出。' : ''}

請按照國家考試標準，依照以下 5 大維度進行嚴格評分（總分 100 分）：
1. 理論正確性與完整性（25 分）：是否引用重要學者/理論，理論闡述是否正確完整
2. 與題幹連結度（25 分）：是否確實回應題目中的關鍵詞和核心問題
3. 例子具體性（20 分）：是否舉出真實政策案例或具體實例
4. 結構邏輯與文字表達（20 分）：是否使用小標、條理清晰、學術用語恰當
5. 政策實務洞見（10 分）：是否展現對實務的深入理解（加分項）

【批改要求】
1. 先將學生答案分段，逐段進行細緻分析
2. 對每個段落指出：
   - 優點（✓）：這個段落寫得好的地方（例如：理論引用正確、案例具體、結構完整等）
   - 不足（⚠）：這個段落缺少的內容或需要改進的地方（例如：缺少學者理論、未回應題幹、案例不具體等）
   - 建議（→）：具體的改進建議（例如：應引用 XX 學者的 XX 理論、應舉 XX 政策為例等）
3. 最後提供總體評語，依照 5 大評分維度給予專業總結

請以 JSON 格式回應，包含以下欄位：
{
  "contentScore": 理論正確性與完整性得分（0-25）,
  "correctnessScore": 與題幹連結度得分（0-25）,
  "logicScore": 例子具體性得分（0-20）,
  "expressionScore": 結構邏輯與文字表達得分（0-20）,
  "insightScore": 政策實務洞見得分（0-10）,
  "keyPointsCovered": ["已答到的關鍵要點1", "已答到的關鍵要點2", ...],
  "keyPointsMissed": ["未答到的關鍵要點1", "未答到的關鍵要點2", ...],
  "paragraphFeedback": [
    {
      "paragraph": "學生答案的第一個段落內容（原文）",
      "strengths": "這個段落的優點",
      "weaknesses": "這個段落的不足",
      "suggestions": "具體的改進建議"
    },
    ...
  ],
  "overallFeedback": "總體評語（150-200字，依照 5 大評分維度進行專業總結，指出整體優缺點和改進方向）"
}`;

        const llmResponse = await invokeLLM({
          messages: [
            { role: "system", content: "你是一位服務 15 年以上的考選部資深閱卷委員，專責批改公務員高考、地方特考、司法官、專技人員等國家考試的申論題。你批改標準極為嚴格、公正、專業，絕不手軟，也絕不放水。你擅長依照國考標準進行評分，並提供專業、建設性的批改意見。" },
            { role: "user", content: gradingPrompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "essay_grading",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  contentScore: { type: "integer", description: "理論正確性與完整性得分（0-25）" },
                  correctnessScore: { type: "integer", description: "與題幹連結度得分（0-25）" },
                  logicScore: { type: "integer", description: "例子具體性得分（0-20）" },
                  expressionScore: { type: "integer", description: "結構邏輯與文字表達得分（0-20）" },
                  insightScore: { type: "integer", description: "政策實務洞見得分（0-10）" },
                  keyPointsCovered: { type: "array", items: { type: "string" }, description: "已答到的關鍵要點" },
                  keyPointsMissed: { type: "array", items: { type: "string" }, description: "未答到的關鍵要點" },
                  paragraphFeedback: { 
                    type: "array", 
                    items: { 
                      type: "object",
                      properties: {
                        paragraph: { type: "string", description: "學生答案的段落內容" },
                        strengths: { type: "string", description: "這個段落的優點" },
                        weaknesses: { type: "string", description: "這個段落的不足" },
                        suggestions: { type: "string", description: "具體的改進建議" }
                      },
                      required: ["paragraph", "strengths", "weaknesses", "suggestions"],
                      additionalProperties: false
                    },
                    description: "逐段批改意見" 
                  },
                  overallFeedback: { type: "string", description: "總體評語" },
                },
                required: ["contentScore", "correctnessScore", "logicScore", "expressionScore", "insightScore", "keyPointsCovered", "keyPointsMissed", "paragraphFeedback", "overallFeedback"],
                additionalProperties: false,
              },
            },
          },
        });
        
        const gradingData = JSON.parse(llmResponse.choices[0].message.content || "{}");
        
        // 3. 計算總分和等級
        const totalScore = gradingData.contentScore + gradingData.correctnessScore + gradingData.logicScore + gradingData.expressionScore + (gradingData.insightScore || 0);
        let grade = "E";
        if (totalScore >= 90) grade = "A";
        else if (totalScore >= 80) grade = "B";
        else if (totalScore >= 70) grade = "C";
        else if (totalScore >= 60) grade = "D";
        
        // 4. 儲存批改結果
        await db.insert(essayGradings).values({
          submissionId,
          totalScore,
          grade: grade as 'A' | 'B' | 'C' | 'D' | 'E',
          contentScore: gradingData.contentScore,
          correctnessScore: gradingData.correctnessScore,
          logicScore: gradingData.logicScore,
          expressionScore: gradingData.expressionScore,
          insightScore: gradingData.insightScore || 0, // 政策實務洞見得分
          keyPointsCovered: gradingData.keyPointsCovered,
          keyPointsMissed: gradingData.keyPointsMissed,
          detailedFeedback: gradingData.overallFeedback, // 使用 overallFeedback 作為總體評語
          paragraphFeedback: gradingData.paragraphFeedback, // 新增段落式批改意見
        });
        
        // 5. 返回批改結果
        return {
          data: {
            submissionId,
            totalScore,
            grade,
            contentScore: gradingData.contentScore,
            correctnessScore: gradingData.correctnessScore,
            logicScore: gradingData.logicScore,
            expressionScore: gradingData.expressionScore,
            insightScore: gradingData.insightScore || 0, // 政策實務洞見得分
            keyPointsCovered: gradingData.keyPointsCovered,
            keyPointsMissed: gradingData.keyPointsMissed,
            detailedFeedback: gradingData.overallFeedback, // 總體評語
            paragraphFeedback: gradingData.paragraphFeedback, // 逐段批改意見
            similarity,
            isCheating,
          },
        };
      } catch (error: any) {
        console.error("[submitAndGrade] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "批改失敗，請稍後再試",
        });
      }
    }),

  // 獲取學生的作答記錄（支援篩選）
  getSubmissionHistory: protectedProcedure
    .input(z.object({
      page: z.number().default(1),
      pageSize: z.number().default(10),
      startDate: z.string().optional(), // YYYY-MM-DD
      endDate: z.string().optional(),   // YYYY-MM-DD
      minScore: z.number().optional(),  // 0-100
      maxScore: z.number().optional(),  // 0-100
    }))
    .query(async ({ input, ctx }) => {
      try {
        const offset = (input.page - 1) * input.pageSize;
        const db = await getDb();
        
        // 構建篩選條件
        const conditions = [eq(essaySubmissions.userId, ctx.user.id)];
        
        if (input.startDate) {
          conditions.push(gte(essaySubmissions.submittedAt, new Date(input.startDate)));
        }
        if (input.endDate) {
          const endDateTime = new Date(input.endDate);
          endDateTime.setHours(23, 59, 59, 999); // 設定為當天的最後一刻
          conditions.push(lte(essaySubmissions.submittedAt, endDateTime));
        }
        
        // 查詢作答記錄和批改結果
        let query = db
          .select({
            id: essaySubmissions.id,
            question: essaySubmissions.question,
            studentAnswer: essaySubmissions.studentAnswer,
            submittedAt: essaySubmissions.submittedAt,
            totalScore: essayGradings.totalScore,
            grade: essayGradings.grade,
          })
          .from(essaySubmissions)
          .leftJoin(essayGradings, eq(essaySubmissions.id, essayGradings.submissionId))
          .where(and(...conditions))
          .orderBy(desc(essaySubmissions.submittedAt))
          .limit(input.pageSize)
          .offset(offset);
        
        let submissions = await query;
        
        // 分數篩選（在內存中過濾）
        if (input.minScore !== undefined || input.maxScore !== undefined) {
          submissions = submissions.filter(s => {
            if (s.totalScore === null) return false;
            if (input.minScore !== undefined && s.totalScore < input.minScore) return false;
            if (input.maxScore !== undefined && s.totalScore > input.maxScore) return false;
            return true;
          });
        }
        
        // 查詢總數
        const [countResult] = await db
          .select({ count: sql<number>`count(*)` })
          .from(essaySubmissions)
          .where(and(...conditions));
        
        return {
          data: submissions,
          pagination: {
            page: input.page,
            pageSize: input.pageSize,
            total: countResult.count,
          },
        };
      } catch (error: any) {
        console.error("[getSubmissionHistory] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取作答記錄失敗",
        });
      }
    }),

  // 獲取單一批改詳情
  getGradingDetail: protectedProcedure
    .input(z.object({
      submissionId: z.number(),
    }))
    .query(async ({ input, ctx }) => {
      try {
        const db = await getDb();
        
        // 使用 Drizzle ORM 查詢
        const [submission] = await db
          .select({
            id: essaySubmissions.id,
            question: essaySubmissions.question,
            standardAnswer: essaySubmissions.standardAnswer,
            studentAnswer: essaySubmissions.studentAnswer,
            submittedAt: essaySubmissions.submittedAt,
            totalScore: essayGradings.totalScore,
            grade: essayGradings.grade,
            contentScore: essayGradings.contentScore,
            correctnessScore: essayGradings.correctnessScore,
            logicScore: essayGradings.logicScore,
            expressionScore: essayGradings.expressionScore,
            keyPointsCovered: essayGradings.keyPointsCovered,
            keyPointsMissed: essayGradings.keyPointsMissed,
            detailedFeedback: essayGradings.detailedFeedback,
            gradedAt: essayGradings.gradedAt,
          })
          .from(essaySubmissions)
          .leftJoin(essayGradings, eq(essaySubmissions.id, essayGradings.submissionId))
          .where(and(
            eq(essaySubmissions.id, input.submissionId),
            eq(essaySubmissions.userId, ctx.user.id)
          ));
        
        if (!submission) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到該作答記錄",
          });
        }
        
        return {
          data: {
            id: submission.id,
            question: submission.question,
            standardAnswer: submission.standardAnswer,
            studentAnswer: submission.studentAnswer,
            submittedAt: submission.submittedAt,
            totalScore: submission.totalScore,
            grade: submission.grade,
            contentScore: submission.contentScore,
            correctnessScore: submission.correctnessScore,
            logicScore: submission.logicScore,
            expressionScore: submission.expressionScore,
            keyPointsCovered: submission.keyPointsCovered ? (typeof submission.keyPointsCovered === 'string' ? (() => {
              try {
                return JSON.parse(submission.keyPointsCovered);
              } catch {
                return [];
              }
            })() : submission.keyPointsCovered) : [],
            keyPointsMissed: submission.keyPointsMissed ? (typeof submission.keyPointsMissed === 'string' ? (() => {
              try {
                return JSON.parse(submission.keyPointsMissed);
              } catch {
                return [];
              }
            })() : submission.keyPointsMissed) : [],
            detailedFeedback: submission.detailedFeedback,
            gradedAt: submission.gradedAt,
          },
        };
      } catch (error: any) {
        console.error("[getGradingDetail] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "獲取批改詳情失敗",
        });
      }
    }),

  // 批次刪除作答記錄
  deleteSubmissions: protectedProcedure
    .input(z.object({
      submissionIds: z.array(z.number()),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        const db = await getDb();
        
        // 驗證所有記錄都屬於當前用戶
        const submissions = await db
          .select({ id: essaySubmissions.id })
          .from(essaySubmissions)
          .where(
            and(
              inArray(essaySubmissions.id, input.submissionIds),
              eq(essaySubmissions.userId, ctx.user.id)
            )
          );
        
        if (submissions.length !== input.submissionIds.length) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "部分記錄不屬於您，無法刪除",
          });
        }
        
        // 刪除批改結果（外鍵約束）
        await db
          .delete(essayGradings)
          .where(inArray(essayGradings.submissionId, input.submissionIds));
        
        // 刪除作答記錄
        await db
          .delete(essaySubmissions)
          .where(
            and(
              inArray(essaySubmissions.id, input.submissionIds),
              eq(essaySubmissions.userId, ctx.user.id)
            )
          );
        
        return {
          success: true,
          deletedCount: input.submissionIds.length,
        };
      } catch (error: any) {
        console.error("[deleteSubmissions] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "刪除失敗，請稍後再試",
        });
      }
    }),
});
