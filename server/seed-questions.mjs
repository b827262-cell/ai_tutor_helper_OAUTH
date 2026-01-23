import mysql from "mysql2/promise";

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const connection = await mysql.createConnection(DATABASE_URL);

console.log("Connected to database");

// 測試考題資料
const testQuestions = [
  {
    question: "下列何者為質數？",
    type: "multiple_choice",
    options: JSON.stringify(["A. 4", "B. 6", "C. 7", "D. 9"]),
    correctAnswer: "C",
    explanation: "質數是指只能被 1 和自己整除的正整數。7 只能被 1 和 7 整除，所以是質數。",
    category: "數學",
    difficulty: "easy",
    tags: JSON.stringify(["質數", "基礎數學"]),
    reviewStatus: "approved",
    hasImages: false,
    needsImageUpload: false,
  },
  {
    question: "請說明三角形內角和為 180 度的原理。",
    type: "short_answer",
    correctAnswer: "利用平行線的性質，可以證明三角形的三個內角和等於一個平角，即 180 度。",
    explanation: "這是幾何學的基本定理，可以透過輔助線（平行線）來證明。",
    category: "數學",
    difficulty: "medium",
    tags: JSON.stringify(["三角形", "幾何"]),
    reviewStatus: "approved",
    hasImages: false,
    needsImageUpload: false,
  },
  {
    question: "如圖所示，求角 ABC 的度數。（此題需要上傳圖片）",
    type: "multiple_choice",
    options: JSON.stringify(["A. 30°", "B. 45°", "C. 60°", "D. 90°"]),
    correctAnswer: "C",
    explanation: "根據圖中的幾何關係，角 ABC 為 60 度。",
    category: "數學",
    difficulty: "medium",
    tags: JSON.stringify(["角度", "幾何", "圖形"]),
    reviewStatus: "pending",
    hasImages: true,
    needsImageUpload: true,
  },
  {
    question: "請解釋「民法」中「契約自由原則」的含義及其限制。",
    type: "essay",
    correctAnswer: "契約自由原則是指當事人可以自由決定是否訂立契約、與誰訂立契約、契約的內容等。但此原則並非絕對，受到法律強制規定、公序良俗、誠信原則等限制。",
    explanation: "這是民法的基本原則之一，但需要注意其限制，以保護弱勢方和維護社會秩序。",
    category: "法律",
    difficulty: "hard",
    tags: JSON.stringify(["民法", "契約", "法律原則"]),
    reviewStatus: "approved",
    hasImages: false,
    needsImageUpload: false,
  },
  {
    question: "下列何者不是「供給與需求」理論的基本假設？",
    type: "multiple_choice",
    options: JSON.stringify([
      "A. 消費者追求效用最大化",
      "B. 生產者追求利潤最大化",
      "C. 市場是完全競爭的",
      "D. 政府必須干預市場",
    ]),
    correctAnswer: "D",
    explanation: "供給與需求理論假設市場是自由競爭的，政府干預並非基本假設。",
    category: "經濟學",
    difficulty: "medium",
    tags: JSON.stringify(["供給與需求", "經濟學基礎"]),
    reviewStatus: "approved",
    hasImages: false,
    needsImageUpload: false,
  },
];

// 插入測試考題
for (const question of testQuestions) {
  const [result] = await connection.execute(
    `INSERT INTO questionBank (
      question, type, options, correctAnswer, explanation, 
      category, difficulty, tags, reviewStatus, hasImages, needsImageUpload,
      createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      question.question,
      question.type,
      question.options || null,
      question.correctAnswer,
      question.explanation,
      question.category,
      question.difficulty,
      question.tags,
      question.reviewStatus,
      question.hasImages,
      question.needsImageUpload,
    ]
  );
  console.log(`Inserted question: ${question.question.substring(0, 30)}... (ID: ${result.insertId})`);
}

console.log(`\n✅ Successfully inserted ${testQuestions.length} test questions`);

await connection.end();
