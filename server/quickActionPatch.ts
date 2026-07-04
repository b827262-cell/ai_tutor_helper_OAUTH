// This file contains the quick action detection logic to be inserted into the chat mutation
// Insert this BEFORE the stopWords section in lectureMaterialsRouter.ts

/*
      const materialIds = materials.map(m => m.id);

      // ====== 快捷指令檢測：如果是「來個小測驗」、「舉個實例」等功能性指令，直接取教材內容出題 ======
      const quickActions = [
        { pattern: /來個小測驗/, type: 'quiz' },
        { pattern: /舉個實例/, type: 'example' },
        { pattern: /深入解釋/, type: 'explain' },
        { pattern: /相關概念/, type: 'related' },
      ];
      const matchedAction = quickActions.find(a => a.pattern.test(input.message));

      if (matchedAction) {
        // 快捷指令：隨機取教材中的內容來出題／舉例／解釋／相關概念
        const allContentsForAction = await db
          .select()
          .from(materialContents)
          .where(inArray(materialContents.materialId, materialIds));

        if (allContentsForAction.length === 0) {
          return {
            answer: `抱歉，${teacher.name} 老師的教材尚未上傳內容，無法執行此操作。`,
            sources: [],
          };
        }

        // 隨機選取最多 5 個章節作為上下文
        const shuffled = [...allContentsForAction].sort(() => Math.random() - 0.5);
        const sampledContents = shuffled.slice(0, 5);

        const actionContext = sampledContents.map((content, index) => {
          const material = materials.find(m => m.id === content.materialId);
          return `【來源 ${index + 1}】
教材：${material?.title || '未知'}
章節：${content.chapterTitle || '未命名章節'}
內容：
${content.content}
`;
        }).join('\n---\n\n');

        const actionPromptMap: Record<string, string> = {
          quiz: `請根據上面的講義內容，出 3 道選擇題（每題附上正確答案與解析）。題目要測驗對講義內容的理解，不要出超出講義範圍的題目。`,
          example: `請根據上面的講義內容，舉出一個具體的實際案例說明其中的重要概念。案例要生動、容易理解，並說明與講義內容的關聯。`,
          explain: `請根據上面的講義內容，詳細解釋其中最重要的概念、原則或知識點的內涵與重要性。用引導式教學，鼓勵學生思考。`,
          related: `請根據上面的講義內容，列出其中相互關聯的重要概念，並說明它們之間的關聯性與區別。`,
        };

        const actionUserPrompt = actionPromptMap[matchedAction.type];

        const { invokeLLM } = await import('../_core/llm');
        const actionMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
          {
            role: 'system',
            content: `你是 ${teacher.name} 老師的 AI 助教，專門幫助學生學習老師的教材內容。
重要規則：
- 只能使用以下講義內容來回答
- 不要使用 Markdown 格式符號，使用純文字回答

講義內容：

${actionContext}`,
          },
          { role: 'user', content: actionUserPrompt },
        ];

        const actionResponse = await invokeLLM({ messages: actionMessages });
        const actionAnswer = actionResponse.choices[0]?.message?.content || '抱歉，發生錯誤。';

        const actionSources = sampledContents.map(content => {
          const material = materials.find(m => m.id === content.materialId);
          return {
            materialTitle: material?.title || '未知',
            chapterTitle: content.chapterTitle || '未命名章節',
            content: content.content.substring(0, 200) + '...',
          };
        });

        // 儲存對話紀錄
        try {
          await db.insert(materialConversations).values({
            userId: ctx.user.id,
            lectureTeacherId: input.teacherId,
            materialIds: input.materialIds ? JSON.stringify(input.materialIds) : null,
            question: input.message,
            answer: actionAnswer,
            sources: JSON.stringify(actionSources),
            conversationContext: null,
            isAddedToCache: 0,
          });
        } catch (e) {
          console.error('儲存對話紀錄失敗:', e);
        }

        return { answer: actionAnswer, sources: actionSources };
      }

      // ====== 一般問題：繼續關鍵字搜尋 ======
*/
