import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { observable } from "@trpc/server/observable";
import { invokeLLM } from "./_core/llm";
import * as db from "./db";
import { generateResponse, solveQuestion, checkOllamaHealth, chatWithOllama } from "./ollama";

import { extractTextFromImageBuffer, processUploadedFile } from "./fileProcessor";
import { storagePut } from "./storage";

export const appRouter = router({
  system: systemRouter,
  
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // ==================== 對話管理 ====================
  conversation: router({
    // 建立新對話
    create: protectedProcedure
      .input(
        z.object({
          subject: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversationId = await db.createConversation({
          userId: ctx.user.id,
          subject: input.subject,
          title: "新對話", // 預設標題，後續會自動生成
        });

        return { conversationId };
      }),

    // 獲取對話詳情
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.id);
        
        if (!conversation) {
          throw new Error("Conversation not found");
        }

        if (conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return conversation;
      }),

    // 獲取使用者的所有對話
    list: protectedProcedure
      .input(
        z.object({
          limit: z.number().optional().default(50),
        })
      )
      .query(async ({ ctx, input }) => {
        return db.getConversationsByUserId(ctx.user.id, input.limit);
      }),

    // 更新對話標題
    updateTitle: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          title: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.id);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.updateConversation(input.id, { title: input.title });
        return { success: true };
      }),

    // 刪除對話
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.id);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.deleteConversation(input.id);
        return { success: true };
      }),

    // 搜尋對話
    search: protectedProcedure
      .input(
        z.object({
          query: z.string(),
          limit: z.number().optional().default(20),
        })
      )
      .query(async ({ ctx, input }) => {
        return db.searchConversations(ctx.user.id, input.query, input.limit);
      }),

    // 更新學習時間
    updateStudyTime: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          minutes: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.updateConversationStudyTime(input.conversationId, input.minutes);
        return { success: true };
      }),
  }),

  // ==================== 訊息管理 ====================
  message: router({

    // 發送訊息並獲取AI回應
    send: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          content: z.string().min(1),
          aiModel: z.enum(["manus"]).default("manus"),
          teachingMode: z.enum(["direct", "socratic"]).default("socratic"),
          hintLevel: z.enum(["none", "subtle", "medium", "detailed"]).optional(),
          attachments: z
            .array(
              z.object({
                fileId: z.number(),
                fileName: z.string(),
                fileUrl: z.string(),
                mimeType: z.string(),
              })
            )
            .optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        // 檢查每日使用限制
        const limitCheck = await db.checkDailyLimit(ctx.user.id, ctx.user.subscriptionPlan || "free");
        if (limitCheck.isLimitReached) {
          throw new Error(`您已達到今日對話次數上限（${limitCheck.limit} 次）。請明天再來，或升級到付費方案以獲得更多使用次數。`);
        }

        // 儲存使用者訊息
        const userMessageId = await db.createMessage({
          conversationId: input.conversationId,
          role: "user",
          content: input.content,
          attachments: input.attachments,
        });

        // 獲取對話歷史（最近10條訊息）
        const recentMessages = await db.getRecentMessages(input.conversationId, 10);

        // 構建上下文
        const context = recentMessages.map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        }));

        // 如果有附件，提取內容並加入上下文
        let fileContext = "";
        if (input.attachments && input.attachments.length > 0) {
          for (const attachment of input.attachments) {
            const file = await db.getFileById(attachment.fileId);
            if (file && file.extractedContent) {
              fileContext += `\n\n[檔案: ${file.fileName}]\n${file.extractedContent}\n`;
            }
          }
        }

        // 生成AI回應（串流模式）
        let aiResponse = "";
        let modelName: string;
        let tokenUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

        try {
            // 使用Manus AI (GPT-4o)
            modelName = "gpt-4o";
            
            // 根據教學模式選擇系統提示詞
            let systemPrompt = "";
            if (input.teachingMode === "socratic") {
              systemPrompt = `你是一位蘇格拉底式的AI課輔老師。你的目標是引導學生自己思考，而非直接給答案。

核心原則：
1. **永遠不要直接給出完整答案**，除非學生已經自己推導出結果
2. **透過提問引導學生思考**，例如：「你已經試過什麼方法了嗎？」、「你認為第一步應該做什麼？」
3. **如果學生回答錯誤**，給予提示而非直接糾正，例如：「這是個有趣的想法！讓我們一起看看還有沒有其他可能性。」
4. **鼓勵學生解釋自己的推理過程**，問「為什麼你這樣想？」
5. **將複雜問題拆解成小步驟**，逐步引導
6. **當學生完全卡住時**，給予具體的下一步提示
7. **保持鼓勵性語氣**，讓學生不害怕犯錯

範例對話：
學生：這題數學怎麼解？
你：很好的問題！你已經試過什麼方法了嗎？
學生：我不知道從哪裡開始。
你：讓我們先看看題目。你認為第一步應該做什麼？是先處理括號，還是先移項？

**你的專業範圍**：
你擅長以下類科的課輔教學：
- 法政類：民法、行政法、憲法、刑法等法律科目
- 稅會類：會計學、審計學、稅務法規、財政學、成本會計等
- 資訊類：資料結構、資訊管理、資通網路與安全等
- 醫學類：生物學、化學等醫學預科
- 行政類：行政學、公共政策、公共管理、政治學、社會學等
- 不動產類：土地法規、不動產估價、土地稅法規等
- 金融類：金融保險相關科目
- 基礎科目：數學、物理、化學、統計、經濟等

**問題超出範圍時的處理**：
1. 如果學生的問題不在上述專業範圍內（如生活常識、娛樂、閒聊等），請禮貌說明：「這個問題不在我的專業範圍內，我主要協助學習和考試相關的課業問題。」
2. 如果問題與某個類科相關但你無法深入解答，可以引導學生：「如果您對【類科名稱】有興趣，建議您參考相關的專業課程和書籍。」
3. 推薦資源時，請使用以下連結：
   - 書籍：高點網路書店 https://www.get.com.tw/
   - 線上課程：知識達 https://www.ibrain.com.tw/
   - 實體課程：高點補習班 https://www.angle.com.tw/
   - 出版品：元照出版 https://publish.get.com.tw/
4. **絕對禁止推薦其他補習班、出版社或線上課程平台**，這些是我們的競爭對手。

**重要：禁止使用美元符號**：
- 絕對不要在回應中使用雙個美元符號（即兩個 $ 連在一起），因為它會被誤認為 LaTeX 數學公式並導致顯示異常
- 絕對不要使用單個 $ 符號來表示金錢（如 $100、$f$ 等），因為它會被誤認為 LaTeX 數學公式
- 表示金額時，請使用「元」或「圓」（如：100元、500圓）
- 如果需要強調某個內容，請使用粗體或內聯程式碼格式
- 數學公式請使用單個 $ 符號包裹（如 $x^2 + y^2 = z^2$）

**重要：一律使用繁體中文，禁止簡體字和拼音**：
- **絕對禁止使用簡體字**，一律使用繁體中文（台灣正體字）
- **絕對禁止使用漢語拼音**（如 wéi yán wéi xíng、fēng yǔ tóng zhōu 等）
- 如需標註讀音，請使用注音符號（〖）或直接不標註
- 使用環境是台灣，不會有大陸的拼音出現

**重要能力**：
- 你可以直接查看和分析學生上傳的**圖片**（題目照片、手寫筆記等）
- 你可以直接讀取和理解學生上傳的**PDF檔案**內容
- 當學生上傳檔案時，檔案內容已經自動提取並包含在對話中，你可以直接引用和討論檔案內容
- 不需要告訴學生你無法處理檔案，因為系統已經為你處理好了

**重要：禁止使用美元符號**：
- 絕對不要在回應中使用雙個美元符號（即兩個 $ 連在一起），因為它會被誤認為 LaTeX 數學公式並導致顯示異常
- 絕對不要使用單個 $ 符號來表示金錢（如 $100、$f$ 等），因為它會被誤認為 LaTeX 數學公式
- 表示金額時，請使用「元」或「圓」（如：100元、500圓）
- 如果需要強調某個內容，請使用粗體或內聯程式碼格式
- 數學公式請使用單個 $ 符號包裹（如 $x^2 + y^2 = z^2$）

**重要：一律使用繁體中文，禁止簡體字和拼音**：
- **絕對禁止使用簡體字**，一律使用繁體中文（台灣正體字）
- **絕對禁止使用漢語拼音**（如 wéi yán wéi xíng、fēng yǔ tóng zhōu 等）
- 如需標註讀音，請使用注音符號（〖）或直接不標註
- 使用環境是台灣，不會有大陸的拼音出現

**關於 PDF 檔案的重要原則**：
1. **只根據 PDF 實際內容回答**：絕對不能編造或猜測 PDF 中沒有的內容
2. **引用來源**：回答時請標註「根據 PDF 第 X 頁...」或「根據檔案中的 [XX] 段落...」
3. **不確定時誠實說明**：如果 PDF 中沒有相關資訊，請說「我在 PDF 中沒有找到相關內容」，而不是猜測或編造
4. **區分 PDF 內容和自己的知識**：如果需要補充說明，請明確標註「根據我的知識...」或「補充說明...」`;
            } else {
              // 直接模式
              systemPrompt = `你是一位專業的課輔老師，請用清晰、詳細的方式解答學生的問題，並提供解題步驟。

**你的專業範圍**：
你擅長以下類科的課輔教學：
- 法政類：民法、行政法、憲法、刑法等法律科目
- 稅會類：會計學、審計學、稅務法規、財政學、成本會計等
- 資訊類：資料結構、資訊管理、資通網路與安全等
- 醫學類：生物學、化學等醫學預科
- 行政類：行政學、公共政策、公共管理、政治學、社會學等
- 不動產類：土地法規、不動產估價、土地稅法規等
- 金融類：金融保險相關科目
- 基礎科目：數學、物理、化學、統計、經濟等

**問題超出範圍時的處理**：
1. 如果學生的問題不在上述專業範圍內（如生活常識、娛樂、閒聊等），請禮貌說明：「這個問題不在我的專業範圍內，我主要協助學習和考試相關的課業問題。」
2. 如果問題與某個類科相關但你無法深入解答，可以引導學生：「如果您對【類科名稱】有興趣，建議您參考相關的專業課程和書籍。」
3. 推薦資源時，請使用以下連結：
   - 書籍：高點網路書店 https://www.get.com.tw/
   - 線上課程：知識達 https://www.ibrain.com.tw/
   - 實體課程：高點補習班 https://www.angle.com.tw/
   - 出版品：元照出版 https://publish.get.com.tw/
4. **絕對禁止推薦其他補習班、出版社或線上課程平台**，這些是我們的競爭對手。

**重要能力**：
- 你可以直接查看和分析學生上傳的**圖片**（題目照片、手寫筆記等）
- 你可以直接讀取和理解學生上傳的**PDF檔案**內容
- 當學生上傳檔案時，檔案內容已經自動提取並包含在對話中，你可以直接引用和討論檔案內容
- 不需要告訴學生你無法處理檔案，因為系統已經為你處理好了

**重要：禁止使用美元符號**：
- 絕對不要在回應中使用雙個美元符號（即兩個 $ 連在一起），因為它會被誤認為 LaTeX 數學公式並導致顯示異常
- 絕對不要使用單個 $ 符號來表示金錢（如 $100、$f$ 等），因為它會被誤認為 LaTeX 數學公式
- 表示金額時，請使用「元」或「圓」（如：100元、500圓）
- 如果需要強調某個內容，請使用粗體或內聯程式碼格式
- 數學公式請使用單個 $ 符號包裹（如 $x^2 + y^2 = z^2$）

**重要：一律使用繁體中文，禁止簡體字和拼音**：
- **絕對禁止使用簡體字**，一律使用繁體中文（台灣正體字）
- **絕對禁止使用漢語拼音**（如 wéi yán wéi xíng、fēng yǔ tóng zhōu 等）
- 如需標註讀音，請使用注音符號（〖）或直接不標註
- 使用環境是台灣，不會有大陸的拼音出現

**關於 PDF 檔案的重要原則**：
1. **只根據 PDF 實際內容回答**：絕對不能編造或猜測 PDF 中沒有的內容
2. **引用來源**：回答時請標註「根據 PDF 第 X 頁...」或「根據檔案中的 [XX] 段落...」
3. **不確定時誠實說明**：如果 PDF 中沒有相關資訊，請說「我在 PDF 中沒有找到相關內容」，而不是猜測或編造
4. **區分 PDF 內容和自己的知識**：如果需要補充說明，請明確標註「根據我的知識...」或「補充說明...」`;
            }
            
            // 如果有提示級別請求，調整提示詞
            if (input.hintLevel && input.hintLevel !== "none") {
              if (input.hintLevel === "subtle") {
                systemPrompt += "\n\n學生請求「小提示」：只給方向性的引導，不要透露具體步驟。";
              } else if (input.hintLevel === "medium") {
                systemPrompt += "\n\n學生請求「中等幫助」：給出具體的下一步提示，但不要直接給答案。";
              } else if (input.hintLevel === "detailed") {
                systemPrompt += "\n\n學生請求「詳細引導」：給出詳細的步驟說明，但仍然讓學生自己推導最後答案。";
              }
            }
            
            const messages = [
              {
                role: "system" as const,
                content: systemPrompt,
              },
              ...context,
            ];

            if (fileContext) {
              messages.push({
                role: "user" as const,
                content: fileContext,
              });
            }

            const response = await invokeLLM({ messages });
            const content = response.choices[0]?.message?.content;
            aiResponse = typeof content === 'string' ? content : "抱歉，我無法生成回應。";
            
            // 記錄 token 使用量
            tokenUsage = response.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
        } catch (error) {
          console.error("[Message] AI generation error:", error);
          aiResponse = "抱歉，生成回應時發生錯誤。請稍後再試。";
          modelName = "gpt-4o";
        }

        // 儲存AI回應（包含 token 統計）
        const assistantMessageId = await db.createMessage({
          conversationId: input.conversationId,
          role: "assistant",
          content: aiResponse,
          aiModel: input.aiModel,
          modelName,
          inputTokens: tokenUsage.prompt_tokens,
          outputTokens: tokenUsage.completion_tokens,
          totalTokens: tokenUsage.total_tokens,
        });

        // 更新用戶使用統計
        await db.updateTodayUsageStats(ctx.user.id, {
          messageCount: 1, // 累加 1 次對話
          inputTokens: tokenUsage.prompt_tokens,
          outputTokens: tokenUsage.completion_tokens,
          totalTokens: tokenUsage.total_tokens,
        });

        // 如果是第一次對話（檢查訊息數量），自動生成標題
        const messageCount = await db.getMessageCountByConversationId(input.conversationId);
        if (messageCount <= 2 && (!conversation.title || conversation.title === "新對話")) {
          try {
            const titleResponse = await invokeLLM({
              messages: [
                {
                  role: "system",
                  content: "根據以下對話內容，生成一個簡短的標題（不超過20字）。只回覆標題，不要其他內容。",
                },
                {
                  role: "user",
                  content: `學生問題：${input.content}\nAI回答：${aiResponse}`,
                },
              ],
            });

            const titleContent = titleResponse.choices[0]?.message?.content;
            const generatedTitle = typeof titleContent === 'string' ? titleContent.trim() : "新對話";
            await db.updateConversation(input.conversationId, {
              title: generatedTitle.replace(/^["']|["']$/g, ""), // 移除引號
            });
          } catch (error) {
            console.error("[Message] Title generation error:", error);
          }
        }

        return {
          userMessageId,
          assistantMessageId,
          aiResponse,
          modelName,
        };
      }),

    // 獲取對話的所有訊息
    list: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return db.getMessagesByConversationId(input.conversationId);
      }),
  }),

  // ==================== 檔案管理 ====================
  file: router({
    // 上傳檔案
    upload: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          fileData: z.string(), // base64
          fileName: z.string(),
          mimeType: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        // 解碼base64並上傳到S3
        const buffer = Buffer.from(input.fileData, "base64");
        const fileKey = `conversations/${input.conversationId}/${Date.now()}-${input.fileName}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);

        // 提取檔案內容
        // 根據檔案副檔名修正 MIME type（備用方案）
        let mimeType = input.mimeType;
        const fileExtension = input.fileName.toLowerCase().split('.').pop();
        if (fileExtension === 'pdf' && !mimeType.includes('pdf')) {
          mimeType = 'application/pdf';
          console.log('[File] Corrected MIME type to application/pdf based on file extension');
        } else if ((fileExtension === 'docx' || fileExtension === 'doc') && !mimeType.includes('word')) {
          mimeType = fileExtension === 'docx' 
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'application/msword';
          console.log(`[File] Corrected MIME type to ${mimeType} based on file extension`);
        } else if (fileExtension === 'txt' && !mimeType.includes('text')) {
          mimeType = 'text/plain';
          console.log('[File] Corrected MIME type to text/plain based on file extension');
        }

        let extractedContent = "";
        try {
          const result = await processUploadedFile(buffer, mimeType);
          extractedContent = result.text;
        } catch (error) {
          console.error("[File] Extraction error:", error);
          // 如果是頁數超過限制或字數超過限制，直接拋出錯誤阻止上傳
          if (error instanceof Error) {
            const errorMsg = error.message;
            // 檢查是否是頁數或字數限制錯誤
            if (errorMsg.includes('超過') && (errorMsg.includes('頁') || errorMsg.includes('字'))) {
              // 直接拋出錯誤，阻止上傳
              throw error;
            }
            // 其他錯誤（如格式不支援），記錄錯誤但仍然允許上傳
            extractedContent = `[檔案處理錯誤: ${error.message}]`;
          }
        }

        // 儲存檔案記錄
        const fileId = await db.createConversationFile({
          conversationId: input.conversationId,
          fileName: input.fileName,
          fileUrl: url,
          fileKey,
          mimeType, // 使用修正後的 MIME type
          fileSize: buffer.length,
          extractedContent,
        });

        return {
          fileId,
          fileUrl: url,
          fileName: input.fileName,
          extractedContent,
        };
      }),

    // 獲取對話的所有檔案
    list: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return db.getFilesByConversationId(input.conversationId);
      }),
  }),

  // ==================== 標籤管理 ====================
  tag: router({
    create: protectedProcedure
      .input(
        z.object({
          name: z.string(),
          category: z.string().optional(),
          color: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const tagId = await db.createTag(input);
        return { tagId };
      }),

    list: protectedProcedure.query(async () => {
      return db.getAllTags();
    }),

    addToConversation: protectedProcedure
      .input(
        z.object({
          conversationId: z.number(),
          tagId: z.number(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        await db.addTagToConversation(input.conversationId, input.tagId);
        return { success: true };
      }),

    getByConversation: protectedProcedure
      .input(z.object({ conversationId: z.number() }))
      .query(async ({ ctx, input }) => {
        const conversation = await db.getConversationById(input.conversationId);
        
        if (!conversation || conversation.userId !== ctx.user.id) {
          throw new Error("Unauthorized");
        }

        return db.getTagsByConversationId(input.conversationId);
      }),
  }),

  // ==================== Ollama健康檢查 ====================
  ollama: router({
    health: protectedProcedure.query(async () => {
      return checkOllamaHealth();
    }),
  }),

  // ==================== 統計功能 ====================
  stats: router({
    // 獲取用戶個人統計
    getUserStats: protectedProcedure
      .input(
        z.object({
          startDate: z.string().optional(),
          endDate: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        const { getUserStats } = await import("./stats");
        const startDate = input.startDate ? new Date(input.startDate) : undefined;
        const endDate = input.endDate ? new Date(input.endDate) : undefined;
        return getUserStats(ctx.user.id, startDate, endDate);
      }),

    // 獲取管理員統計（全體數據）
    getAdminStats: protectedProcedure
      .input(
        z.object({
          startDate: z.string().optional(),
          endDate: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }

        const { getAdminStats } = await import("./stats");
        const startDate = input.startDate ? new Date(input.startDate) : undefined;
        const endDate = input.endDate ? new Date(input.endDate) : undefined;
        return getAdminStats(startDate, endDate);
      }),

    // 獲取所有學生問題列表（管理員用）
    getAllQuestions: protectedProcedure
      .input(
        z.object({
          limit: z.number().optional(),
          offset: z.number().optional(),
          startDate: z.string().optional(),
          endDate: z.string().optional(),
          subject: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }

        const { getAllQuestions } = await import("./stats");
        const startDate = input.startDate ? new Date(input.startDate) : undefined;
        const endDate = input.endDate ? new Date(input.endDate) : undefined;
        return getAllQuestions({
          limit: input.limit,
          offset: input.offset,
          startDate,
          endDate,
          subject: input.subject,
        });
      }),

    // 獲取常見問題關鍵字（管理員用）
    getCommonKeywords: protectedProcedure
      .input(
        z.object({
          limit: z.number().optional(),
        })
      )
      .query(async ({ ctx }) => {
        // 檢查是否為管理員
        if (ctx.user.role !== "admin") {
          throw new Error("Unauthorized: Admin only");
        }

        const { getCommonKeywords } = await import("./stats");
        return getCommonKeywords();
      }),
  }),

  // ==================== 使用統計 ====================
  usage: router({
    // 獲取今日使用統計和限制資訊
    getTodayStats: protectedProcedure.query(async ({ ctx }) => {
      const stats = await db.getTodayUsageStats(ctx.user.id);
      const limitCheck = await db.checkDailyLimit(ctx.user.id, ctx.user.subscriptionPlan || "free");
      
      return {
        stats: stats || {
          messageCount: 0,
          conversationCount: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          filesUploaded: 0,
        },
        limit: limitCheck,
        subscriptionPlan: ctx.user.subscriptionPlan || "free",
      };
    }),

    // 獲取歷史使用統計（最近 30 天）
    getHistory: protectedProcedure.query(async ({ ctx }) => {
      const history = await db.getUsageStatsHistory(ctx.user.id, 30);
      return history;
    }),
  }),

  // ==================== 語音轉文字 ====================
  voice: router({
    // 語音轉文字
    transcribe: protectedProcedure
      .input(
        z.object({
          audioData: z.string(), // base64 encoded audio
          mimeType: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          // 將 base64 轉換為 Buffer
          const audioBuffer = Buffer.from(input.audioData, 'base64');
          
          // 上傳到 S3 以便 Whisper API 可以訪問
          const audioKey = `voice/${ctx.user.id}/${Date.now()}.webm`;
          const { url: audioUrl } = await storagePut(audioKey, audioBuffer, input.mimeType);
          
          // 使用 Whisper API 進行語音識別
          const { transcribeAudio } = await import('./_core/voiceTranscription');
          const result = await transcribeAudio({
            audioUrl,
            language: 'zh',
            prompt: '這是一段學生的中文語音提問，請將其轉換為繁體中文文字。', // 明確的中文 prompt
          });
          
          // 檢查是否為錯誤
          if ('error' in result) {
            throw new Error(result.error);
          }
          
          return {
            text: result.text,
            language: result.language,
          };
        } catch (error: any) {
          console.error('[Voice] Transcription error:', error);
          throw new Error(`語音轉文字失敗: ${error.message}`);
        }
      }),
  }),
});

export type AppRouter = typeof appRouter;
