/**
 * 題目版本控制模塊
 * 負責保存和管理題目的版本歷史
 */

import * as db from './db';

interface SaveHistoryParams {
  questionId: number;
  changeType: 'created' | 'updated' | 'deleted';
  changedBy: number;
  changedByName: string;
  questionData: any;
  changeDescription?: string;
}

/**
 * 保存題目版本歷史
 */
export async function saveQuestionHistory(params: SaveHistoryParams): Promise<void> {
  const { questionId, changeType, changedBy, changedByName, questionData, changeDescription } = params;

  // 獲取當前最大版本號
  const dbInstance = await db.getDb();
  const maxVersionResult = await dbInstance.execute(`
    SELECT MAX(version) as maxVersion
    FROM question_bank_history
    WHERE questionId = ?
  `, [questionId]);

  const maxVersion = (maxVersionResult[0] as any)?.maxVersion || 0;
  const newVersion = maxVersion + 1;

  // 插入版本歷史
  await dbInstance.execute(`
    INSERT INTO question_bank_history (
      questionId,
      version,
      changeType,
      changeDescription,
      question,
      type,
      options,
      correctAnswer,
      explanation,
      questionAnalysis,
      keyPoints,
      category,
      tags,
      difficulty,
      status,
      changedBy,
      changedByName
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    questionId,
    newVersion,
    changeType,
    changeDescription || null,
    questionData.question,
    questionData.type,
    questionData.options ? JSON.stringify(questionData.options) : null,
    questionData.correctAnswer || null,
    questionData.explanation || null,
    questionData.questionAnalysis || null,
    questionData.keyPoints || null,
    questionData.category || null,
    questionData.tags ? JSON.stringify(questionData.tags) : null,
    questionData.difficulty,
    questionData.status,
    changedBy,
    changedByName,
  ]);
}

/**
 * 獲取題目的版本歷史列表
 */
export async function getQuestionHistory(questionId: number): Promise<any[]> {
  const dbInstance = await db.getDb();
  const result = await dbInstance.execute(`
    SELECT *
    FROM question_bank_history
    WHERE questionId = ?
    ORDER BY version DESC
  `, [questionId]);

  return result as any[];
}

/**
 * 獲取特定版本的題目資料
 */
export async function getQuestionVersion(questionId: number, version: number): Promise<any | null> {
  const dbInstance = await db.getDb();
  const result = await dbInstance.execute(`
    SELECT *
    FROM question_bank_history
    WHERE questionId = ? AND version = ?
  `, [questionId, version]);

  return (result as any[])[0] || null;
}

/**
 * 還原題目到指定版本
 */
export async function restoreQuestionVersion(
  questionId: number,
  version: number,
  changedBy: number,
  changedByName: string
): Promise<void> {
  // 獲取指定版本的資料
  const versionData = await getQuestionVersion(questionId, version);
  if (!versionData) {
    throw new Error('版本不存在');
  }

  // 獲取當前題目資料（用於保存歷史）
  const currentQuestion = await db.getQuestionBankById(questionId);
  if (!currentQuestion) {
    throw new Error('題目不存在');
  }

  // 保存當前版本到歷史
  await saveQuestionHistory({
    questionId,
    changeType: 'updated',
    changedBy,
    changedByName,
    questionData: currentQuestion,
    changeDescription: `還原到版本 ${version}`,
  });

  // 還原題目
  await db.updateQuestionBank(questionId, {
    question: versionData.question,
    type: versionData.type,
    options: versionData.options ? JSON.parse(versionData.options) : null,
    correctAnswer: versionData.correctAnswer,
    explanation: versionData.explanation,
    questionAnalysis: versionData.questionAnalysis,
    keyPoints: versionData.keyPoints,
    category: versionData.category,
    tags: versionData.tags ? JSON.parse(versionData.tags) : null,
    difficulty: versionData.difficulty,
    status: versionData.status,
  });
}
