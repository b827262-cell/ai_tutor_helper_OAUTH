import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { practiceExams } from "./drizzle/schema.ts";
import { desc } from "drizzle-orm";

const connection = await mysql.createConnection(process.env.DATABASE_URL);
const db = drizzle(connection);

const exams = await db.select().from(practiceExams).orderBy(desc(practiceExams.id)).limit(10);

console.log('=== 考卷列表 ===');
exams.forEach(exam => {
  console.log(JSON.stringify({
    id: exam.id,
    title: exam.title,
    accessType: exam.accessType,
    requiredCredits: exam.requiredCredits
  }, null, 2));
});

await connection.end();
