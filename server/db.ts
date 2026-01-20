import { eq, desc, and, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { 
  InsertUser, 
  users, 
  questions, 
  solutions, 
  tags, 
  questionTags,
  InsertQuestion,
  InsertSolution,
  InsertTag,
  InsertQuestionTag
} from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// Question operations
export async function createQuestion(question: InsertQuestion) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.insert(questions).values(question);
  return result[0].insertId;
}

export async function getQuestionById(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(questions).where(eq(questions.id, id)).limit(1);
  return result[0];
}

export async function getQuestionsByUserId(userId: number, limit: number = 50) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select().from(questions).where(eq(questions.userId, userId)).orderBy(desc(questions.createdAt)).limit(limit);
}

export async function updateQuestion(id: number, updates: Partial<InsertQuestion>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(questions).set(updates).where(eq(questions.id, id));
}

// Solution operations
export async function createSolution(solution: InsertSolution) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.insert(solutions).values(solution);
  return result[0].insertId;
}

export async function getSolutionsByQuestionId(questionId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select().from(solutions).where(eq(solutions.questionId, questionId)).orderBy(desc(solutions.createdAt));
}

export async function getSolutionById(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(solutions).where(eq(solutions.id, id)).limit(1);
  return result[0];
}

// Tag operations
export async function createTag(tag: InsertTag) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.insert(tags).values(tag);
  return result[0].insertId;
}

export async function getAllTags() {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select().from(tags).orderBy(tags.name);
}

export async function getTagById(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(tags).where(eq(tags.id, id)).limit(1);
  return result[0];
}

export async function getTagByName(name: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(tags).where(eq(tags.name, name)).limit(1);
  return result[0];
}

// Question-Tag relationship operations
export async function addTagToQuestion(questionId: number, tagId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.insert(questionTags).values({ questionId, tagId });
}

export async function getTagsByQuestionId(questionId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db
    .select({ tag: tags })
    .from(questionTags)
    .innerJoin(tags, eq(questionTags.tagId, tags.id))
    .where(eq(questionTags.questionId, questionId));

  return result.map(r => r.tag);
}

export async function getQuestionsByTagId(tagId: number, userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db
    .select({ question: questions })
    .from(questionTags)
    .innerJoin(questions, eq(questionTags.questionId, questions.id))
    .where(and(eq(questionTags.tagId, tagId), eq(questions.userId, userId)))
    .orderBy(desc(questions.createdAt));

  return result.map(r => r.question);
}
