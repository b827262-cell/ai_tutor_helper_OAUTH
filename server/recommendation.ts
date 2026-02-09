import * as db from "./db";
import { invokeLLM } from "./_core/llm-providers";

/**
 * AI 智能推薦系統
 * 根據學員的學習記錄和考試成績，推薦相關課程和資源
 */

/**
 * 為單個學員生成推薦
 */
export async function generateRecommendationsForUser(userId: number) {
  // 1. 獲取學員資料
  const allUsers = await db.getAllUsers();
  const user = allUsers.find(u => u.id === userId);
  if (!user) {
    throw new Error("User not found");
  }

  // 2. 獲取學員的學習記錄
  const studySessions = await db.getStudySessionsByUserId(userId);

  // 3. 獲取學員的考試成績
  const questionStats = await db.getUserQuestionStats(userId);

  // 4. 分析學員的弱點科目
  const weakSubjects = analyzeWeakSubjects(questionStats);

  // 5. 獲取外部資源
  const allResources = await db.getExternalResources({
    limit: 100,
    offset: 0,
  });

  // 6. 使用 AI 進行智能匹配
  const recommendations = await matchResourcesWithAI(user, weakSubjects, allResources);

  // 7. 保存推薦記錄
  const savedRecommendations = [];
  for (const rec of recommendations) {
    const saved = await db.saveRecommendation({
      userId,
      resourceId: rec.resourceId,
      reason: rec.reason,
      score: rec.score,
      status: "pending",
    });
    savedRecommendations.push(saved);
  }

  return savedRecommendations;
}

/**
 * 分析學員的弱點科目
 */
function analyzeWeakSubjects(questionStats: any[]) {
  const subjectStats: Record<string, { correct: number; total: number }> = {};

  // 統計各科目的正確率
  questionStats.forEach((stat) => {
    const subject = stat.subject || "未分類";
    if (!subjectStats[subject]) {
      subjectStats[subject] = { correct: 0, total: 0 };
    }
    subjectStats[subject].correct += stat.correctCount || 0;
    subjectStats[subject].total += stat.totalAttempts || 0;
  });

  // 找出正確率低於 60% 的科目
  const weakSubjects = Object.entries(subjectStats)
    .filter(([_, stats]) => {
      const rate = stats.total > 0 ? stats.correct / stats.total : 0;
      return rate < 0.6;
    })
    .map(([subject, stats]) => ({
      subject,
      correctRate: stats.total > 0 ? stats.correct / stats.total : 0,
      totalAttempts: stats.total,
    }))
    .sort((a, b) => a.correctRate - b.correctRate); // 按正確率從低到高排序

  return weakSubjects;
}

/**
 * 使用 AI 進行智能匹配
 */
async function matchResourcesWithAI(
  user: any,
  weakSubjects: any[],
  resources: any[]
): Promise<Array<{ resourceId: number; reason: string; score: number }>> {
  // 構建提示詞
  const prompt = `
你是一個專業的學習顧問，請根據學員的學習狀況，從以下資源中推薦最適合的 3-5 個課程或教材。

**學員資訊：**
- 姓名：${user.name}
- 考試目標：${user.examTarget || "未設定"}
- 考試類型：${user.examType || "未設定"}

**學員弱點科目：**
${weakSubjects.map((s) => `- ${s.subject}：正確率 ${Math.round(s.correctRate * 100)}%`).join("\n")}

**可用資源：**
${resources
  .map(
    (r, idx) => `
${idx + 1}. ${r.title}
   - 來源：${r.source}
   - 類型：${r.type}
   - 分類：${r.category || "未分類"}
   - 連結：${r.link}
`
  )
  .join("\n")}

請以 JSON 格式返回推薦結果，格式如下：
[
  {
    "resourceIndex": 1,
    "reason": "推薦理由",
    "score": 85
  }
]

注意：
1. resourceIndex 是資源在上面列表中的編號（從 1 開始）
2. reason 是推薦理由，說明為什麼這個資源適合學員
3. score 是匹配分數（0-100），分數越高表示越適合
4. 只推薦 3-5 個最適合的資源
`;

  try {
    const response = await invokeLLM({
      messages: [
        {
          role: "system",
          content: "你是一個專業的學習顧問，擅長根據學員的學習狀況推薦合適的課程和教材。",
        },
        {
          role: "user",
          content: [{ type: "text" as const, text: prompt }],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "recommendations",
          strict: true,
          schema: {
            type: "object",
            properties: {
              recommendations: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    resourceIndex: { type: "integer" },
                    reason: { type: "string" },
                    score: { type: "integer" },
                  },
                  required: ["resourceIndex", "reason", "score"],
                  additionalProperties: false,
                },
              },
            },
            required: ["recommendations"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = response.choices[0].message.content;
    const contentStr = typeof content === "string" ? content : JSON.stringify(content);
    const result = JSON.parse(contentStr || "{}");
    const recommendations = result.recommendations || [];

    // 將 resourceIndex 轉換為 resourceId
    return recommendations.map((rec: any) => ({
      resourceId: resources[rec.resourceIndex - 1]?.id || 0,
      reason: rec.reason,
      score: rec.score,
    }));
  } catch (error: any) {
    console.error("AI matching failed:", error.message);
    // 如果 AI 失敗，使用簡單的規則匹配
    return simpleMatchResources(weakSubjects, resources);
  }
}

/**
 * 簡單的規則匹配（作為 AI 失敗的備選方案）
 */
function simpleMatchResources(
  weakSubjects: any[],
  resources: any[]
): Array<{ resourceId: number; reason: string; score: number }> {
  const recommendations: Array<{ resourceId: number; reason: string; score: number }> = [];

  // 為每個弱點科目找到相關資源
  weakSubjects.slice(0, 3).forEach((weak) => {
    const matchedResources = resources.filter((r) => {
      const category = r.category || "";
      const title = r.title || "";
      return category.includes(weak.subject) || title.includes(weak.subject);
    });

    if (matchedResources.length > 0) {
      const resource = matchedResources[0];
      recommendations.push({
        resourceId: resource.id,
        reason: `針對您在「${weak.subject}」的弱點，推薦此資源加強學習`,
        score: Math.round((1 - weak.correctRate) * 100), // 正確率越低，推薦分數越高
      });
    }
  });

  return recommendations.slice(0, 5); // 最多返回 5 個推薦
}

/**
 * 批量為所有學員生成推薦
 */
export async function generateRecommendationsForAllUsers() {
  const allUsers = await db.getAllUsers();
  const results = [];

  for (const user of allUsers) {
    try {
      const recommendations = await generateRecommendationsForUser(user.id);
      results.push({
        userId: user.id,
        success: true,
        recommendationCount: recommendations.length,
      });
    } catch (error: any) {
      console.error(`Failed to generate recommendations for user ${user.id}:`, error.message);
      results.push({
        userId: user.id,
        success: false,
        error: error.message,
      });
    }
  }

  return results;
}

/**
 * 自動發送推薦公告
 */
export async function sendRecommendationAnnouncements() {
  // 獲取所有待發送的推薦（status = "approved"）
  const pendingRecommendations = await db.getPendingRecommendations();

  const results = [];

  for (const rec of pendingRecommendations) {
    try {
      // 獲取資源詳情
      const resource = await db.getExternalResourceById(rec.resourceId);
      if (!resource) {
        continue;
      }

      // 創建公告
      const announcement = await db.createAnnouncement({
        type: "recommendation",
        title: `推薦課程：${resource.title}`,
        content: `${rec.reason}\n\n課程連結：${resource.link}`,
        targetAudience: "specific",
        targetUserIds: [rec.userId],
        source: "ai",
        expiresAt: null,
        createdBy: 1, // 系統管理員
      });

      // 更新推薦狀態為已發送
      await db.updateRecommendationStatus(rec.id, "sent");

      results.push({
        recommendationId: rec.id,
        success: true,
        announcementId: announcement.id,
      });
    } catch (error: any) {
      console.error(`Failed to send recommendation ${rec.id}:`, error.message);
      results.push({
        recommendationId: rec.id,
        success: false,
        error: error.message,
      });
    }
  }

  return results;
}
