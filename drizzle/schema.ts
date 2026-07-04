import { mysqlTable, mysqlSchema, AnyMySqlColumn, index, uniqueIndex, unique, int, timestamp, mysqlEnum, varchar, text, json, longtext, tinyint, bigint, mediumtext } from "drizzle-orm/mysql-core"
import { sql } from "drizzle-orm"

export const announcementReads = mysqlTable("announcement_reads", {
	id: int().autoincrement().notNull(),
	announcementId: int().notNull(),
	userId: int().notNull(),
	readAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("announcementId_idx").on(table.announcementId),
	index("userId_idx").on(table.userId),
	]);

export const standardAnswers = mysqlTable("standard_answers", {
	id: int().autoincrement().notNull(),
	questionId: int().notNull(), // 關聯到 student_questions 表
	pdfId: int(), // 關聯到 knowledge_base_pdfs 表
	answerText: text().notNull(), // 標準答案文字
	analysis: text(), // 試題評析（如果有）
	examPointReference: text(), // 考點命中（如果有）
	sourceType: mysqlEnum(['pdf_extract', 'manual_input', 'ai_generated']).default('pdf_extract').notNull(),
	confidenceScore: int().default(100), // 答案可信度（1-100）
	isVerified: tinyint().default(0).notNull(), // 是否已驗證
	verifiedBy: int(), // 驗證者 ID
	verifiedAt: timestamp({ mode: 'string' }), // 驗證時間
	createdBy: int(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("questionId_idx").on(table.questionId),
	index("pdfId_idx").on(table.pdfId),
	index("isVerified_idx").on(table.isVerified),
	index("sourceType_idx").on(table.sourceType),
]);

export const qaRecords = mysqlTable("qa_records", {
	id: int().autoincrement().notNull(),
	userId: int("user_id").notNull(), // 提問的學生
	questionText: text("question_text").notNull(), // 學生問題
	questionEmbedding: json("question_embedding"), // 問題向量（用於相似度匹配）
	contextType: varchar("context_type", { length: 50 }), // 上下文類型（'question_id', 'pdf_id', 'chapter_id'）
	contextId: varchar("context_id", { length: 255 }), // 上下文 ID
	standardAnswerId: int("standard_answer_id"), // 關聯的標準答案 ID
	aiAnswer: text("ai_answer").notNull(), // AI 生成的答案
	answerSource: mysqlEnum("answer_source", ['standard_answer', 'ai_generated', 'hybrid']).default('ai_generated').notNull(),
	isAccurate: tinyint("is_accurate"), // 管理員驗證的準確度（0=不準確, 1=準確, null=未驗證）
	verifiedBy: int("verified_by"), // 驗證者 ID
	verifiedAt: timestamp("verified_at", { mode: 'string' }), // 驗證時間
	adminNotes: text("admin_notes"), // 管理員備註
	tokenUsed: int("token_used"), // 使用的 token 數
	responseTime: int("response_time"), // 回應時間（毫秒）
	createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("contextType_idx").on(table.contextType),
	index("contextId_idx").on(table.contextId),
	index("standardAnswerId_idx").on(table.standardAnswerId),
	index("answerSource_idx").on(table.answerSource),
	index("isAccurate_idx").on(table.isAccurate),
	index("createdAt_idx").on(table.createdAt),
]);

export const examPurchases = mysqlTable("exam_purchases", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	practiceExamId: int().notNull(),
	pointsSpent: int().notNull(),
	purchasedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("practiceExamId_idx").on(table.practiceExamId),
	index("user_exam_idx").on(table.userId, table.practiceExamId),
]);
	
export const announcements = mysqlTable("announcements", {
	id: int().autoincrement().notNull(),
	type: mysqlEnum(['edm','exam_info','reminder','recommendation']).notNull(),
	title: varchar({ length: 255 }).notNull(),
	content: text().notNull(),
	link: text(),
	imageUrl: text(),
	priority: mysqlEnum(['low','medium','high','urgent']).default('medium').notNull(),
	targetAudience: mysqlEnum(['all','specific']).default('all').notNull(),
	targetUserIds: json(),
	source: mysqlEnum(['manual','ai','crawler']).default('manual').notNull(),
	resourceId: int(),
	publishedAt: timestamp({ mode: 'string' }),
	expiresAt: timestamp({ mode: 'string' }),
	createdBy: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	isPinned: tinyint().default(0).notNull(),
},
(table) => [
	index("type_idx").on(table.type),
	index("publishedAt_idx").on(table.publishedAt),
]);

export const banners = mysqlTable("banners", {
	id: int().autoincrement().notNull(),
	title: varchar({ length: 255 }).notNull(),
	description: text(),
	imageUrl: text(),
	imageKey: text(),
	linkUrl: text(),
	displayOrder: int().default(0).notNull(),
	isActive: tinyint().default(1).notNull(),
	targetAudience: mysqlEnum(['all','student','admin']).default('all').notNull(),
	createdBy: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("displayOrder_idx").on(table.displayOrder),
	index("isActive_idx").on(table.isActive),
]);

export const batchExtractLogs = mysqlTable("batch_extract_logs", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	totalPdfs: int().notNull(),
	successCount: int().default(0).notNull(),
	failureCount: int().default(0).notNull(),
	totalQuestionsExtracted: int().default(0).notNull(),
	totalQuestionsSaved: int().default(0).notNull(),
	results: json(),
	status: mysqlEnum(['success','partial','failed']).default('success').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	executionTime: int(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("createdAt_idx").on(table.createdAt),
	index("status_idx").on(table.status),
]);

export const books = mysqlTable("books", {
	id: varchar({ length: 64 }).notNull(),
	title: varchar({ length: 500 }).notNull(),
	author: varchar({ length: 200 }),
	category: varchar({ length: 100 }),
	examType: varchar({ length: 200 }),
	description: text(),
	tableOfContents: text(),
	coverImage: varchar({ length: 500 }),
	productUrl: varchar({ length: 500 }),
	sourceWebsite: varchar({ length: 100 }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("title_idx").on(table.title),
	index("category_idx").on(table.category),
	index("examType_idx").on(table.examType),
]);

export const cloudKnowledgeBaseConfig = mysqlTable("cloud_knowledge_base_config", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	apiKey: varchar({ length: 64 }).notNull(),
	isActive: tinyint().default(1).notNull(),
	totalUploads: int().default(0),
	totalChunks: int().default(0),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	lastUsedAt: timestamp({ mode: 'string' }),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("apiKey_idx").on(table.apiKey),
	index("apiKey").on(table.apiKey),
]);

export const conversationFiles = mysqlTable("conversation_files", {
	id: int().autoincrement().notNull(),
	conversationId: int().notNull(),
	messageId: int(),
	fileName: varchar({ length: 255 }).notNull(),
	fileUrl: text().notNull(),
	fileKey: text(),
	mimeType: varchar({ length: 100 }).notNull(),
	fileSize: int(),
	extractedContent: longtext(),
	uploadedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("conversationId_idx").on(table.conversationId),
	index("messageId_idx").on(table.messageId),
]);

export const conversationTags = mysqlTable("conversation_tags", {
	id: int().autoincrement().notNull(),
	conversationId: int().notNull(),
	tagId: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("conversationId_idx").on(table.conversationId),
	index("tagId_idx").on(table.tagId),
]);

export const conversations = mysqlTable("conversations", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	title: varchar({ length: 255 }),
	subject: varchar({ length: 50 }),
	summary: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	lastMessageAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	messageCount: int().default(0).notNull(),
	studyMinutes: int().default(0).notNull(),
	chatStyle: varchar({ length: 50 }).default('brother_kind'),
	isTrialHidden: tinyint("is_trial_hidden").default(0).notNull(), // 試玩訪客每日重置時標記為隱藏（前台不顯示，後台可查）
},
(table) => [
	index("userId_idx").on(table.userId),
	index("lastMessageAt_idx").on(table.lastMessageAt),
]);

export const courses = mysqlTable("courses", {
	id: varchar({ length: 64 }).notNull(),
	title: varchar({ length: 500 }).notNull(),
	instructor: varchar({ length: 200 }),
	courseType: mysqlEnum(['video','audio','live','recording']),
	category: varchar({ length: 100 }),
	examType: varchar({ length: 200 }),
	targetAudience: varchar({ length: 200 }),
	syllabus: text(),
	duration: varchar({ length: 100 }),
	previewUrl: varchar({ length: 500 }),
	productUrl: varchar({ length: 500 }),
	sourceWebsite: varchar({ length: 100 }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("title_idx").on(table.title),
	index("category_idx").on(table.category),
	index("examType_idx").on(table.examType),
	index("courseType_idx").on(table.courseType),
]);

export const creditTransactions = mysqlTable("credit_transactions", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	amount: int().notNull(),
	type: mysqlEnum(['initial_grant','admin_add','image_upload','ai_analysis','learning_screenshot','classroom_upload','purchase','daily_grant','points_purchase','chat_message','web_search','regenerate_outline','regenerate_quiz','chapter_image_upload','extra_service','new_conversation','quiz_reward','qa_view','chapter_quiz_deduct','mock_exam_deduct','tutor_chat_detail','tutor_chat_classroom','tutor_chat_book','tutor_chat_lecture','tutor_chat_practice','tutor_chat_notes','tutor_chat_exam','book_voucher_redeem','exam_screenshot']).notNull(),
	description: varchar({ length: 500 }),
	balanceBefore: int().notNull(),
	balanceAfter: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("type_idx").on(table.type),
	index("createdAt_idx").on(table.createdAt),
]);

export const examCategories = mysqlTable("exam_categories", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 100 }).notNull(),
	description: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
});

export const examDownloadHistory = mysqlTable("exam_download_history", {
	id: int().autoincrement().notNull(),
	year: int().notNull(),
	yearRoc: int("year_roc").notNull(),
	examCode: varchar("exam_code", { length: 50 }).notNull(),
	examTitle: text("exam_title").notNull(),
	categoryCode: varchar("category_code", { length: 50 }).notNull(),
	categoryTitle: text("category_title").notNull(),
	subjectCode: varchar("subject_code", { length: 50 }).notNull(),
	subjectTitle: text("subject_title").notNull(),
	fileCount: int("file_count").notNull(),
	successCount: int("success_count").notNull(),
	failedCount: int("failed_count").notNull(),
	pdfId: int("pdf_id"),
	taskId: varchar("task_id", { length: 100 }).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("year_idx").on(table.year),
	index("exam_code_idx").on(table.examCode),
	index("category_code_idx").on(table.categoryCode),
	index("subject_code_idx").on(table.subjectCode),
	index("task_id_idx").on(table.taskId),
]);

export const examQuestions = mysqlTable("exam_questions", {
	id: int().autoincrement().notNull(),
	subjectId: int().notNull(),
	year: int().notNull(),
	questionType: mysqlEnum(['multiple_choice','essay']).notNull(),
	difficulty: mysqlEnum(['easy','medium','hard']).notNull(),
	questionText: text().notNull(),
	optionA: text(),
	optionB: text(),
	optionC: text(),
	optionD: text(),
	correctAnswer: varchar({ length: 10 }),
	explanation: text(),
	questionAnalysis: text(),
	sourceUrl: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	groupId: int(),
	subQuestionNumber: int(),
	questionNumberInPdf: varchar({ length: 20 }),
	status: mysqlEnum(['pending','approved','rejected']).default('pending').notNull(),
	reviewedBy: int(),
	reviewedAt: timestamp({ mode: 'string' }),
	reviewNote: text(),
	detailedAnswer: text(),
	examPointReference: text(),
	pdfId: int(),
	source: mysqlEnum(['public','private']).default('public').notNull(),
	gaodianExamId: int(),
	sourceHash: varchar({ length: 64 }),
	accessControl: varchar({ length: 20 }).default('public'),
	accessType: mysqlEnum(['free','paid','class_only']).default('free').notNull(),
	requiredCredits: int().default(0).notNull(),
},
(table) => [
	index("subjectId_idx").on(table.subjectId),
	index("year_idx").on(table.year),
	index("difficulty_idx").on(table.difficulty),
]);

export const examSubjects = mysqlTable("exam_subjects", {
	id: int().autoincrement().notNull(),
	categoryId: int().notNull(),
	name: varchar({ length: 100 }).notNull(),
	description: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("categoryId_idx").on(table.categoryId),
]);

export const externalResources = mysqlTable("external_resources", {
	id: int().autoincrement().notNull(),
	source: mysqlEnum(['ibrain','gaodian','yuanzhao','betamedia']).notNull(),
	type: mysqlEnum(['course','book','article','event']).notNull(),
	title: varchar({ length: 255 }).notNull(),
	description: text(),
	link: text().notNull(),
	imageUrl: text(),
	category: varchar({ length: 100 }),
	tags: json(),
	targetExamTypes: json(),
	targetExamTargets: json(),
	crawledAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("source_idx").on(table.source),
	index("type_idx").on(table.type),
	index("category_idx").on(table.category),
]);

export const externalSearchButtons = mysqlTable("external_search_buttons", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 50 }).notNull(),
	icon: varchar({ length: 50 }).notNull(),
	urlTemplate: varchar({ length: 500 }).notNull(),
	order: int().default(0).notNull(),
	isActive: mysqlEnum(['true','false']).default('true').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	encoding: mysqlEnum(['big5','utf8']).default('utf8').notNull(),
});

export const extractionLogs = mysqlTable("extraction_logs", {
	id: int().autoincrement().notNull(),
	pdfId: int().notNull(),
	pdfTitle: varchar({ length: 500 }),
	llmRawOutput: text(),
	questionsExtracted: int().default(0),
	status: mysqlEnum(['success','partial','failed']).default('success').notNull(),
	errorMessage: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	executionTime: int(),
},
(table) => [
	index("pdfId_idx").on(table.pdfId),
	index("createdAt_idx").on(table.createdAt),
]);

export const faqFeedback = mysqlTable("faq_feedback", {
	id: int().autoincrement().notNull(),
	faqId: int().notNull(),
	userId: int().notNull(),
	isHelpful: tinyint().notNull(),
	comment: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("faqId_idx").on(table.faqId),
	index("userId_idx").on(table.userId),
]);

export const faqs = mysqlTable("faqs", {
	id: int().autoincrement().notNull(),
	question: text().notNull(),
	answer: text().notNull(),
	category: varchar({ length: 100 }).notNull(),
	topic: varchar({ length: 200 }),
	tags: text(),
	createdBy: int().notNull(),
	status: mysqlEnum(['draft','published','archived']).default('draft').notNull(),
	viewCount: int().default(0).notNull(),
	helpfulCount: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("category_idx").on(table.category),
	index("status_idx").on(table.status),
	index("createdAt_idx").on(table.createdAt),
]);

export const feedback = mysqlTable("feedback", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	type: mysqlEnum(['bug','feature_request','ui_ux','other']).notNull(),
	title: varchar({ length: 255 }).notNull(),
	description: text().notNull(),
	screenshotUrl: text(),
	screenshotKey: text(),
	pageUrl: text(),
	browserInfo: text(),
	status: mysqlEnum(['pending','in_progress','completed','ignored']).default('pending').notNull(),
	adminReply: text(),
	repliedBy: int(),
	repliedAt: timestamp({ mode: 'string' }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});

export const gaodianExams = mysqlTable("gaodian_exams", {
	id: int().autoincrement().notNull(),
	examType: mysqlEnum(['public_service','graduate_school']).notNull(),
	year: int().notNull(),
	examCategory: varchar({ length: 100 }),
	schoolName: varchar({ length: 100 }),
	departmentName: varchar({ length: 100 }),
	subjectName: varchar({ length: 100 }).notNull(),
	pdfUrl: text().notNull(),
	fileKey: text(),
	fileUrl: text(),
	parseStatus: mysqlEnum(['not_started','in_progress','completed','failed']).default('not_started').notNull(),
	parsedAt: timestamp({ mode: 'string' }),
	parseError: text(),
	questionCount: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("examType_idx").on(table.examType),
	index("year_idx").on(table.year),
	index("examCategory_idx").on(table.examCategory),
	index("schoolName_idx").on(table.schoolName),
	index("subjectName_idx").on(table.subjectName),
]);

export const gaodianPdfLinksCache = mysqlTable("gaodian_pdf_links_cache", {
	id: int().autoincrement().notNull(),
	cacheKey: varchar({ length: 255 }).notNull(),
	examType: mysqlEnum(['public_service','graduate_school']).notNull(),
	year: int(),
	page: int(),
	keyword: varchar({ length: 100 }),
	links: json().notNull(),
	total: int().notNull(),
	success: tinyint().notNull(),
	error: text(),
	crawledAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	expiresAt: timestamp({ mode: 'string' }).notNull(),
},
(table) => [
	index("examType_idx").on(table.examType),
	index("year_idx").on(table.year),
	index("expiresAt_idx").on(table.expiresAt),
	index("cacheKey").on(table.cacheKey),
]);

export const graduateExamDownloads = mysqlTable("graduate_exam_downloads", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	schoolId: int().notNull(),
	pdfUrl: text().notNull(),
	pdfTitle: varchar({ length: 255 }).notNull(),
	suggestedFilename: varchar({ length: 255 }),
	status: mysqlEnum(['pending','success','failed']).default('pending').notNull(),
	fileSize: bigint({ mode: "number" }),
	errorMessage: text(),
	downloadedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("schoolId_idx").on(table.schoolId),
	index("status_idx").on(table.status),
	index("downloadedAt_idx").on(table.downloadedAt),
]);

export const graduateExams = mysqlTable("graduate_exams", {
	id: int().autoincrement().notNull(),
	schoolId: int().notNull(),
	year: int().notNull(),
	department: varchar({ length: 100 }).notNull(),
	subject: varchar({ length: 100 }).notNull(),
	questionUrl: text(),
	answerUrl: text(),
	questionFileKey: text(),
	questionFileUrl: text(),
	answerFileKey: text(),
	answerFileUrl: text(),
	status: mysqlEnum(['pending','downloaded','failed']).default('pending').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("schoolId_idx").on(table.schoolId),
	index("year_idx").on(table.year),
	index("department_idx").on(table.department),
	index("subject_idx").on(table.subject),
]);

export const graduatePdfLinksCache = mysqlTable("graduate_pdf_links_cache", {
	id: int().autoincrement().notNull(),
	schoolId: int().notNull(),
	links: json().notNull(),
	total: int().notNull(),
	success: tinyint().notNull(),
	error: text(),
	crawledAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	expiresAt: timestamp({ mode: 'string' }).notNull(),
	isManuallyEdited: tinyint().default(0).notNull(),
},
(table) => [
	index("schoolId_idx").on(table.schoolId),
	index("expiresAt_idx").on(table.expiresAt),
]);

export const graduateSchoolFavorites = mysqlTable("graduate_school_favorites", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	schoolId: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("schoolId_idx").on(table.schoolId),
	index("user_school_unique").on(table.userId, table.schoolId),
]);

export const graduateSchools = mysqlTable("graduate_schools", {
	id: int().autoincrement().notNull(),
	examType: mysqlEnum(['master','transfer']).notNull(),
	schoolName: varchar({ length: 100 }).notNull(),
	websiteUrl: text().notNull(),
	displayMethod: text(),
	notes: text(),
	crawlerStatus: mysqlEnum(['not_started','in_progress','completed','failed']).default('not_started').notNull(),
	lastCrawledAt: timestamp({ mode: 'string' }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("examType_idx").on(table.examType),
	index("schoolName_idx").on(table.schoolName),
]);

export const ibrainPackages = mysqlTable("ibrain_packages", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	fileName: varchar({ length: 255 }).notNull(),
	fileUrl: text().notNull(),
	fileKey: text().notNull(),
	fileSize: int(),
	packageHash: varchar({ length: 64 }).notNull(),
	metadata: json(),
	status: mysqlEnum(['pending','processing','completed','failed']).default('pending').notNull(),
	errorMessage: text(),
	totalQuestions: int().default(0).notNull(),
	approvedQuestions: int().default(0).notNull(),
	rejectedQuestions: int().default(0).notNull(),
	pendingQuestions: int().default(0).notNull(),
	uploadedAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	processedAt: timestamp({ mode: 'string' }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("status_idx").on(table.status),
	index("packageHash_idx").on(table.packageHash),
]);

export const ibrainQuestions = mysqlTable("ibrain_questions", {
	id: int().autoincrement().notNull(),
	packageId: int().notNull(),
	questionIndex: int().notNull(),
	questionType: mysqlEnum(['multiple_choice','essay','short_answer']).notNull(),
	questionText: text().notNull(),
	optionA: text(),
	optionB: text(),
	optionC: text(),
	optionD: text(),
	correctAnswer: varchar({ length: 10 }),
	explanation: text(),
	rawData: json(),
	status: mysqlEnum(['pending','approved','rejected']).default('pending').notNull(),
	reviewedBy: int(),
	reviewedAt: timestamp({ mode: 'string' }),
	reviewNote: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("packageId_idx").on(table.packageId),
	index("status_idx").on(table.status),
	index("package_question_idx").on(table.packageId, table.questionIndex),
]);

export const knowledgeBaseCategories = mysqlTable("knowledge_base_categories", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	name: varchar({ length: 200 }).notNull(),
	description: text(),
	keywords: text(),
	dailyPointsLimit: int().default(50).notNull(), // 每日學習點數上限（1點=500字元），預設50點
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("name_idx").on(table.name),
]);

export const knowledgeBasePages = mysqlTable("knowledge_base_pages", {
	id: int().autoincrement().notNull(),
	pdfId: int().notNull(),
	pageNumber: int().notNull(),
	pageContent: text(),
	pageImageUrl: text(),
	characterCount: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("pdf_id_idx").on(table.pdfId),
	index("page_number_idx").on(table.pageNumber),
	index("pdf_page_idx").on(table.pdfId, table.pageNumber),
]);

export const knowledgeBasePdfs = mysqlTable("knowledge_base_pdfs", {
	id: int().autoincrement().notNull(),
	title: varchar({ length: 255 }).notNull(),
	type: mysqlEnum(['exam','knowledge']).default('exam').notNull(),
	pdfType: mysqlEnum(['exam','answer','book','handout','lecture_notes','ebook']).default('exam').notNull(),
	relatedExamPdfId: int(),
	source: mysqlEnum(['manual_upload_exam','exam_gov_crawler','school_crawler','manual_upload_knowledge','mocat_knowledge','mocat_judgment','higher_edu','ebook','lecture_notes']).default('manual_upload_exam').notNull(),
	sourceUrl: text(),
	sourceMetadata: text(),
	contentStatus: mysqlEnum(['full','index_only','pending_upload']).default('full').notNull(),
	abstract: text(),
	keywords: text(),
	sourceCategory: varchar({ length: 100 }),
	category: varchar({ length: 100 }).notNull(),
	subject: varchar({ length: 100 }),
	description: text(),
	fileName: varchar({ length: 255 }).notNull(),
	fileUrl: text().notNull(),
	fileKey: text().notNull(),
	originalPdfUrl: text(),
	originalPdfKey: text(),
	fileSize: int(),
	pageCount: int(),
	extractedContent: longtext(),
	status: mysqlEnum(['pending','processing','completed','failed']).default('pending').notNull(),
	extractedQuestionCount: int().default(0).notNull(),
	lastExtractedAt: timestamp({ mode: 'string' }),
	pagesExtracted: int().default(0).notNull(),
	uploadedBy: int().notNull(),
	uploadSource: mysqlEnum(['web','local_gui','api']).default('web').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	uploadMetadata: text(),
	hasVectorIndex: int().default(0).notNull(),
	vectorIndexMetadata: text(),
	tags: text(),
	accessType: mysqlEnum(['free','paid','class_only']).default('free').notNull(),
	pointsRequired: int().default(0).notNull(),
},
(table) => [
	index("category_idx").on(table.category),
	index("status_idx").on(table.status),
]);

export const knowledgeChunks = mysqlTable("knowledge_chunks", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	documentId: varchar({ length: 255 }),
	documentTitle: varchar({ length: 500 }),
	documentType: varchar({ length: 50 }),
	chunkText: text().notNull(),
	chunkIndex: int().notNull(),
	chunkHash: varchar({ length: 64 }),
	embedding: text().notNull(),
	embeddingModel: varchar({ length: 100 }),
	metadata: text(),
	uploadBatchId: varchar({ length: 64 }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	category: varchar({ length: 100 }),
	tags: json(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("documentId_idx").on(table.documentId),
	index("uploadBatchId_idx").on(table.uploadBatchId),
	index("chunkHash_idx").on(table.chunkHash),
]);

export const knowledgeLearningMessages = mysqlTable("knowledge_learning_messages", {
	id: int().autoincrement().notNull(),
	sessionId: int().notNull(),
	role: mysqlEnum(['user','assistant','system']).notNull(),
	content: text().notNull(),
	sources: json(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("sessionId_idx").on(table.sessionId),
	index("createdAt_idx").on(table.createdAt),
]);

export const knowledgeLearningSessions = mysqlTable("knowledge_learning_sessions", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	categoryId: int().notNull(),
	status: mysqlEnum(['active','completed','archived']).default('active').notNull(),
	lastMessage: text(),
	messageCount: int().default(0).notNull(),
	totalChars: int().default(0).notNull(), // 本段對話累計字元數
	segmentIndex: int().default(1).notNull(), // 段落編號（第幾段對話）
	dailyCharsUsed: int().default(0).notNull(), // 今日已使用字元數（跨段落累計）
	dailyDate: varchar({ length: 10 }), // 今日日期 YYYY-MM-DD，用於判斷是否重置
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("categoryId_idx").on(table.categoryId),
	index("user_category_idx").on(table.userId, table.categoryId),
	index("status_idx").on(table.status),
]);

export const knowledgeUploadHistory = mysqlTable("knowledge_upload_history", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	uploadBatchId: varchar({ length: 64 }).notNull(),
	documentId: varchar({ length: 255 }),
	documentTitle: varchar({ length: 500 }),
	categoryId: int(),
	chunksCount: int().notNull(),
	totalSize: int(),
	status: mysqlEnum(['success','partial','failed']).default('success').notNull(),
	errorMessage: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("uploadBatchId_idx").on(table.uploadBatchId),
	index("createdAt_idx").on(table.createdAt),
	index("uploadBatchId").on(table.uploadBatchId),
]);

export const lawArticles = mysqlTable("law_articles", {
	id: int().autoincrement().notNull(),
	lawName: varchar({ length: 100 }).notNull(),
	book: varchar({ length: 100 }),
	chapter: varchar({ length: 100 }),
	section: varchar({ length: 100 }),
	articleNo: varchar({ length: 50 }).notNull(),
	content: text().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP'),
},
(table) => [
	index("lawName_idx").on(table.lawName),
	index("articleNo_idx").on(table.articleNo),
]);

export const lawBookmarks = mysqlTable("law_bookmarks", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	lawName: varchar({ length: 100 }).notNull(),
	articleNo: varchar({ length: 50 }).notNull(),
	content: text().notNull(),
	notes: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("lawName_idx").on(table.lawName),
	index("unique_user_article").on(table.userId, table.lawName, table.articleNo),
]);

export const lawQuizMistakes = mysqlTable("law_quiz_mistakes", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	lawName: varchar({ length: 100 }).notNull(),
	difficulty: mysqlEnum(['basic','advanced','comprehensive']).notNull(),
	question: text().notNull(),
	options: json().notNull(),
	correctAnswer: varchar({ length: 10 }).notNull(),
	userAnswer: varchar({ length: 10 }).notNull(),
	explanation: text(),
	relatedArticles: json(),
	mistakeCount: int().default(1).notNull(),
	isLearned: tinyint().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("lawName_idx").on(table.lawName),
	index("difficulty_idx").on(table.difficulty),
	index("isLearned_idx").on(table.isLearned),
	index("createdAt_idx").on(table.createdAt),
]);

export const lawLearningHistory = mysqlTable("law_learning_history", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	lawName: varchar({ length: 100 }).notNull(),
	conversationData: json(),
	queryCount: int().default(0).notNull(),
	totalTime: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_lawName_idx").on(table.userId, table.lawName),
]);

export const learningConversations = mysqlTable("learning_conversations", {
	id: int().autoincrement().notNull(),
	materialId: int().notNull(),
	userId: int().notNull(),
	conversationData: json(),
	pageNumber: int().default(1),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP'),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow(),
	notes: text(),
	screenshotUrl: text("screenshot_url"),
	title: text(),
});

export const learningMaterials = mysqlTable("learning_materials", {
	id: int().autoincrement().notNull(),
	title: varchar({ length: 255 }).notNull(),
	category: varchar({ length: 100 }).default('其他').notNull(),
	fileUrl: text().notNull(),
	fileKey: text().notNull(),
	pageCount: int().default(0),
	fileSize: bigint({ mode: "number" }),
	isPublic: tinyint().default(1),
	uploadedBy: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP'),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow(),
	summary: text(),
	keywords: text(),
	fullText: longtext(),
	subjectName: varchar("subject_name", { length: 100 }),
	pointCost: int("point_cost").default(0).notNull(), // 解鎖此資料需扣的點數（0=免費）
	previewFileUrl: text("preview_file_url"), // 試閱版 PDF 網址（付費資料可提供試閱）
	previewFileKey: text("preview_file_key"), // 試閱版 PDF 的 S3 key
	accessMode: varchar("access_mode", { length: 20 }).default('public').notNull(), // 存取模式：public/class_only/private
	classCode: varchar("class_code", { length: 50 }), // 班內生驗證碼（class_only 模式下使用）
	extractedQuestions: json("extracted_questions"), // AI 解析的題目清單 JSON
	questionsExtractedAt: timestamp("questions_extracted_at", { mode: 'string' }), // 題目提取時間
});

export const learningOutlines = mysqlTable("learning_outlines", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	categoryId: int().notNull(),
	outlineData: json().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("categoryId_idx").on(table.categoryId),
	index("unique_user_category").on(table.userId, table.categoryId),
]);

export const learningProgress = mysqlTable("learning_progress", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	categoryId: int().notNull(),
	chapterIndex: int().notNull(),
	chapterTitle: varchar({ length: 200 }).notNull(),
	status: mysqlEnum(['not_started','in_progress','completed']).default('not_started').notNull(),
	conversationData: json(),
	quizScore: int(),
	quizAttempts: int().default(0),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("categoryId_idx").on(table.categoryId),
	index("status_idx").on(table.status),
	index("unique_user_chapter").on(table.userId, table.categoryId, table.chapterIndex),
]);

export const messages = mysqlTable("messages", {
	id: int().autoincrement().notNull(),
	conversationId: int().notNull(),
	role: mysqlEnum(['user','assistant']).notNull(),
	content: text().notNull(),
	aiModel: mysqlEnum(['manus']),
	modelName: varchar({ length: 100 }),
	attachments: json(),
	metadata: json(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	inputTokens: int().default(0),
	outputTokens: int().default(0),
	totalTokens: int().default(0),
	contentFlag: mysqlEnum(['normal','inappropriate','offtopic','spam']).default('normal'),
	flaggedBy: int(),
	flaggedAt: timestamp({ mode: 'string' }),
	flagNote: text(),
},
(table) => [
	index("conversationId_idx").on(table.conversationId),
	index("createdAt_idx").on(table.createdAt),
]);

export const pastExamPapers = mysqlTable("past_exam_papers", {
	id: int().autoincrement().notNull(),
	title: varchar({ length: 255 }).notNull(),
	school: varchar({ length: 100 }).notNull(),
	year: int().notNull(),
	semester: mysqlEnum(['上學期','下學期','暑期','全年']),
	examType: mysqlEnum(['碩士班','轉學考','研究所','博士班','其他']).notNull(),
	subject: varchar({ length: 100 }).notNull(),
	department: varchar({ length: 100 }),
	fileUrl: text().notNull(),
	fileKey: text().notNull(),
	fileName: varchar({ length: 255 }).notNull(),
	fileSize: int(),
	mimeType: varchar({ length: 100 }),
	extractedContent: longtext(),
	pageCount: int(),
	category: varchar({ length: 50 }),
	tags: text(),
	description: text(),
	difficulty: mysqlEnum(['簡單','中等','困難']),
	downloadCount: int().default(0),
	viewCount: int().default(0),
	sourceUrl: text(),
	uploadedBy: int().notNull(),
	status: mysqlEnum(['active','archived','deleted']).default('active').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});

export const pdfCategories = mysqlTable("pdf_categories", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 100 }).notNull(),
	displayName: varchar({ length: 100 }).notNull(),
	description: text(),
	color: varchar({ length: 20 }),
	icon: varchar({ length: 50 }),
	displayOrder: int().default(0).notNull(),
	isActive: mysqlEnum(['true','false']).default('true').notNull(),
	isPublic: mysqlEnum(['true','false']).default('false').notNull(),
	dailyPointsLimit: int().default(50).notNull(), // 每日學習點數上限（1點=500字元），預設50點
	courseOutline: text("courseOutline"), // 課程大綱（管理員生成/編輯，JSON 格式）
	courseOutlineGeneratedAt: timestamp("courseOutlineGeneratedAt", { mode: "string" }), // 大綱生成時間
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("pdf_categories_name_unique").on(table.name),
]);

export type PdfCategory = typeof pdfCategories.$inferSelect;
export type InsertPdfCategory = typeof pdfCategories.$inferInsert;

export const pointTransactions = mysqlTable("point_transactions", {
	id: int().autoincrement().notNull(),
	userId: int("user_id").notNull(),
	amount: int().notNull(),
	type: mysqlEnum(['charge','consume','refund']).notNull(),
	description: text(),
	relatedId: int("related_id"),
	relatedType: varchar("related_type", { length: 50 }),
	createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP'),
},
(table) => [
	index("user_id_idx").on(table.userId),
	index("created_at_idx").on(table.createdAt),
]);

export const practiceAnswers = mysqlTable("practice_answers", {
	id: int().autoincrement().notNull(),
	practiceRecordId: int().notNull(),
	questionId: int().notNull(),
	userAnswer: text(),
	isCorrect: tinyint().default(0).notNull(),
	score: int().default(0).notNull(),
	timeSpent: int(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	isMarked: tinyint().default(0).notNull(),
},
(table) => [
	index("practiceRecordId_idx").on(table.practiceRecordId),
	index("questionId_idx").on(table.questionId),
]);

export const practiceExamQuestions = mysqlTable("practice_exam_questions", {
	id: int().autoincrement().notNull(),
	practiceExamId: int().notNull(),
	questionId: int().notNull(),
	questionNumber: int().notNull(),
	score: int().default(1).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("practiceExamId_idx").on(table.practiceExamId),
	index("questionId_idx").on(table.questionId),
]);

export const practiceExams = mysqlTable("practice_exams", {
	id: int().autoincrement().notNull(),
	title: varchar({ length: 255 }).notNull(),
	description: text(),
	category: varchar({ length: 100 }),
	subject: varchar({ length: 100 }),
	year: int(),
	difficulty: mysqlEnum(['easy','medium','hard']).default('medium'),
	totalQuestions: int().default(0).notNull(),
	totalScore: int().default(100).notNull(),
	timeLimit: int(),
	status: mysqlEnum(['draft','published','archived']).default('draft').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	accessType: mysqlEnum(['free','paid','class_only']).default('free').notNull(),
	requiredCredits: int().default(0).notNull(),
},
(table) => [
	index("category_idx").on(table.category),
	index("subject_idx").on(table.subject),
	index("status_idx").on(table.status),
	index("year_idx").on(table.year),
]);

export const practiceRecords = mysqlTable("practice_records", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	practiceExamId: int().notNull(),
	startTime: timestamp({ mode: 'string' }).notNull(),
	endTime: timestamp({ mode: 'string' }),
	totalScore: int().notNull(),
	userScore: int().default(0).notNull(),
	status: mysqlEnum(['in_progress','completed','abandoned']).default('in_progress').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("practiceExamId_idx").on(table.practiceExamId),
	index("status_idx").on(table.status),
]);

export const questionAttempts = mysqlTable("question_attempts", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	questionId: int().notNull(),
	conversationId: int(),
	userAnswer: text().notNull(),
	isCorrect: tinyint().notNull(),
	score: int(),
	feedback: text(),
	timeSpent: int(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
});

export const questionBank = mysqlTable("question_bank", {
	id: int().autoincrement().notNull(),
	pdfId: int(),
	question: text().notNull(),
	type: mysqlEnum(['multiple_choice','short_answer','essay']).notNull(),
	options: json(),
	correctAnswer: text(),
	explanation: text(),
	category: varchar({ length: 100 }),
	tags: json(),
	difficulty: mysqlEnum(['easy','medium','hard']).default('medium').notNull(),
	createdBy: int().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	pdfPageNumber: int(),
	questionNumberInPdf: varchar({ length: 50 }),
	status: mysqlEnum(['pending','approved','rejected']).default('pending').notNull(),
	hasImages: tinyint().default(0).notNull(),
	needsImageUpload: tinyint().default(0).notNull(),
	reviewedBy: int(),
	reviewedAt: timestamp({ mode: 'string' }),
	reviewNote: text(),
	validationStatus: mysqlEnum(['valid','incomplete','needs_review']).default('needs_review').notNull(),
	validationIssues: json(),
	validationWarnings: json(),
	imageDescription: text(),
	isGroupQuestion: tinyint().default(0).notNull(),
	groupStem: text(),
	questionAnalysis: text(),
	keyPoints: text(),
	examYear: varchar({ length: 10 }),
	examSchool: varchar({ length: 100 }),
	examDepartment: varchar({ length: 100 }),
	ownerType: mysqlEnum("owner_type", ['public','teacher']).default('public'),
	ownerId: int("owner_id"),
	accessType: mysqlEnum("access_type", ['free','paid','class_only']).default('free'),
	pointsRequired: int("points_required").default(0),
},
(table) => [
	index("pdfId_idx").on(table.pdfId),
	index("reviewStatus_idx").on(table.status),
	index("category_idx").on(table.category),
]);

export const questionBankHistory = mysqlTable("question_bank_history", {
	id: int().autoincrement().notNull(),
	questionId: int("question_id").notNull(),
	version: int().notNull(),
	changeType: mysqlEnum("change_type", ['created','updated','deleted']).notNull(),
	changeDescription: text("change_description"),
	question: text().notNull(),
	type: mysqlEnum(['multiple_choice','short_answer','essay']).notNull(),
	options: json(),
	correctAnswer: text("correct_answer"),
	explanation: text(),
	questionAnalysis: text("question_analysis"),
	keyPoints: text("key_points"),
	category: varchar({ length: 100 }),
	tags: json(),
	difficulty: mysqlEnum(['easy','medium','hard']).notNull(),
	status: mysqlEnum(['pending','approved','rejected']).notNull(),
	changedBy: int("changed_by").notNull(),
	changedByName: varchar("changed_by_name", { length: 100 }),
	createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("question_id_idx").on(table.questionId),
	index("version_idx").on(table.version),
	index("created_at_idx").on(table.createdAt),
]);

export const questionGroups = mysqlTable("question_groups", {
	id: int().autoincrement().notNull(),
	categoryId: int().notNull(),
	subjectId: int().notNull(),
	year: int(),
	stemContent: text().notNull(),
	stemImages: json(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("categoryId_idx").on(table.categoryId),
	index("subjectId_idx").on(table.subjectId),
	index("year_idx").on(table.year),
]);

export const questionImages = mysqlTable("question_images", {
	id: int().autoincrement().notNull(),
	questionId: int(),
	groupId: int(),
	imageUrl: text().notNull(),
	imageKey: text().notNull(),
	cropInfo: json(),
	displayOrder: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	questionBankId: int(),
	fileName: varchar({ length: 255 }),
	fileSize: int(),
	mimeType: varchar({ length: 100 }),
	rotation: int().default(0).notNull(),
	uploadedBy: int(),
},
(table) => [
	index("questionId_idx").on(table.questionId),
	index("groupId_idx").on(table.groupId),
	index("questionBankId_idx").on(table.questionBankId),
]);

export const questionLearningConversations = mysqlTable("question_learning_conversations", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	questionId: int().notNull(),
	messages: json().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	notes: text(),
	label: mysqlEnum(['none','understood','review','important']).default('none'),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("questionId_idx").on(table.questionId),
	index("user_question_idx").on(table.userId, table.questionId),
]);

export const questionReferences = mysqlTable("question_references", {
	id: int().autoincrement().notNull(),
	conversationId: int().notNull(),
	messageId: int().notNull(),
	questionBankId: int().notNull(),
	referenceType: mysqlEnum(['suggested','answered']).default('suggested').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("conversationId_idx").on(table.conversationId),
	index("messageId_idx").on(table.messageId),
	index("questionBankId_idx").on(table.questionBankId),
]);

export const quizCache = mysqlTable("quiz_cache", {
	id: int().autoincrement().notNull(),
	categoryId: int().notNull(),
	chapterIndex: int().notNull(),
	chapterTitle: varchar({ length: 200 }).notNull(),
	quizData: json().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("categoryId_idx").on(table.categoryId),
	index("unique_chapter").on(table.categoryId, table.chapterIndex),
]);

export const quizHistory = mysqlTable("quiz_history", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	categoryId: int().notNull(),
	chapterIndex: int().notNull(),
	chapterTitle: varchar({ length: 200 }).notNull(),
	score: int().notNull(),
	totalQuestions: int().notNull(),
	correctCount: int().notNull(),
	quizData: json().notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("categoryId_idx").on(table.categoryId),
	index("createdAt_idx").on(table.createdAt),
]);

export const quizWrongQuestions = mysqlTable("quiz_wrong_questions", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	categoryId: int().notNull(),
	chapterIndex: int().notNull(),
	chapterTitle: varchar({ length: 200 }).notNull(),
	questionData: json().notNull(),
	userAnswer: int().notNull(),
	correctAnswer: varchar({ length: 10 }).notNull(),
	isMastered: tinyint().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("categoryId_idx").on(table.categoryId),
	index("isMastered_idx").on(table.isMastered),
]);

export const recommendationLogs = mysqlTable("recommendation_logs", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	resourceId: int().notNull(),
	reason: text(),
	score: int().default(0).notNull(),
	status: mysqlEnum(['pending','approved','rejected','sent']).default('pending').notNull(),
	reviewedBy: int(),
	reviewedAt: timestamp({ mode: 'string' }),
	reviewNote: text(),
	sentAt: timestamp({ mode: 'string' }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("resourceId_idx").on(table.resourceId),
	index("status_idx").on(table.status),
]);

export const studentQuestions = mysqlTable("student_questions", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	sourceType: mysqlEnum(['exam_question','conversation','manual']).notNull(),
	questionId: int(),
	conversationId: int(),
	questionTitle: varchar({ length: 500 }).notNull(),
	questionContent: text().notNull(),
	studentAnswer: text(),
	category: varchar({ length: 100 }),
	topic: varchar({ length: 200 }),
	difficulty: mysqlEnum(['easy','medium','hard']),
	keywords: text(),
	status: mysqlEnum(['pending','reviewing','answered','resolved','archived']).default('pending').notNull(),
	priority: mysqlEnum(['low','medium','high']).default('medium').notNull(),
	teacherReply: text(),
	repliedBy: int(),
	repliedAt: timestamp({ mode: 'string' }),
	faqId: int(),
	viewCount: int().default(0).notNull(),
	similarQuestionCount: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("sourceType_idx").on(table.sourceType),
	index("category_idx").on(table.category),
	index("status_idx").on(table.status),
	index("priority_idx").on(table.priority),
	index("createdAt_idx").on(table.createdAt),
]);

export const studySessions = mysqlTable("study_sessions", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	conversationId: int(),
	startTime: timestamp({ mode: 'string' }).notNull(),
	endTime: timestamp({ mode: 'string' }),
	durationMinutes: int().default(0).notNull(),
	messagesSent: int().default(0).notNull(),
	filesUploaded: int().default(0).notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("conversationId_idx").on(table.conversationId),
]);

export const subjectCategories = mysqlTable("subject_categories", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 100 }).notNull(),
	description: text(),
	isActive: tinyint("is_active").default(1),
	createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP'),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow(),
},
(table) => [
	index("name_idx").on(table.name),
]);

export const systemSettings = mysqlTable("system_settings", {
	id: int().autoincrement().notNull(),
	key: varchar({ length: 100 }).notNull(),
	value: text().notNull(),
	description: text(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("system_settings_key_unique").on(table.key),
]);

export const tags = mysqlTable("tags", {
	id: int().autoincrement().notNull(),
	name: varchar({ length: 50 }).notNull(),
	category: varchar({ length: 50 }),
	color: varchar({ length: 20 }),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("tags_name_unique").on(table.name),
]);

export const teachers = mysqlTable("teachers", {
	id: varchar({ length: 64 }).notNull(),
	name: varchar({ length: 100 }).notNull(),
	aliases: text(),
	education: text(),
	experience: text(),
	specialties: text(),
	categories: text(),
	introduction: text(),
	photoUrl: varchar({ length: 500 }),
	sourceUrl: varchar({ length: 500 }),
	sourceWebsite: varchar({ length: 100 }),
	booksCount: int().default(0).notNull(),
	coursesCount: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("name_idx").on(table.name),
	index("categories_idx").on(table.categories),
]);

export const userPoints = mysqlTable("user_points", {
	id: int().autoincrement().notNull(),
	userId: int("user_id").notNull(),
	points: int().default(0).notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP'),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow(),
},
(table) => [
	index("user_id_unique").on(table.userId),
	index("user_id_idx").on(table.userId),
]);

export const userPracticeHistory = mysqlTable("user_practice_history", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	questionId: int().notNull(),
	userAnswer: varchar({ length: 10 }),
	isCorrect: mysqlEnum(['true','false']),
	timeSpent: int(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("questionId_idx").on(table.questionId),
	index("createdAt_idx").on(table.createdAt),
]);

export const userQuestionStats = mysqlTable("user_question_stats", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	subjectId: int().notNull(),
	totalQuestions: int().default(0).notNull(),
	correctCount: int().default(0).notNull(),
	accuracyRate: int().default(0).notNull(),
	lastPracticeAt: timestamp({ mode: 'string' }),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("subjectId_idx").on(table.subjectId),
	index("user_subject_idx").on(table.userId, table.subjectId),
]);

export const userUsageStats = mysqlTable("user_usage_stats", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	date: timestamp({ mode: 'string' }).notNull(),
	conversationCount: int().default(0).notNull(),
	messageCount: int().default(0).notNull(),
	inputTokens: int().default(0).notNull(),
	outputTokens: int().default(0).notNull(),
	totalTokens: int().default(0).notNull(),
	filesUploaded: int().default(0).notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_date_idx").on(table.userId, table.date),
]);

export const users = mysqlTable("users", {
	id: int().autoincrement().notNull(),
	openId: varchar({ length: 64 }).notNull(),
	name: text(),
	email: varchar({ length: 320 }),
	loginMethod: varchar({ length: 64 }),
	role: mysqlEnum(['user','admin','assistant','teacher','academic_affairs','editor']).default('user').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	lastSignedIn: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	subscriptionPlan: mysqlEnum(['free','standard','premium']).default('free').notNull(),
	subscriptionExpiresAt: timestamp({ mode: 'string' }),
	examType: mysqlEnum(['national_exam','professional_license','transfer_exam','graduate_school','in_service_training','other']),
	examTarget: varchar({ length: 100 }),
	studentStatus: mysqlEnum(['full_time_student','working_professional','in_school_student','other']),
	nickname: varchar({ length: 50 }),
	credits: int().default(0).notNull(),
	permanentCredits: int("permanent_credits").default(0),
	dailyCredits: int("daily_credits").default(10),
	subjectCategory: varchar("subject_category", { length: 100 }),
	teacherId: int("teacher_id"),
	studentType: mysqlEnum("student_type", ['general','class_member']).default('general'),
	teachingRole: mysqlEnum("teaching_role", ['teacher','assistant']),
	gender: mysqlEnum("gender", ['male','female']),
	chatStyle: mysqlEnum("chat_style", ['teacher','coach','classmate','senior_brother','senior_sister','brother_kind','brother_strict','brother_funny','sister_kind','sister_strict','sister_funny']).default('sister_kind'),
	lastDailyGrantDate: varchar("last_daily_grant_date", { length: 10 }), // YYYY-MM-DD 格式，追蹤每日贈點
	dailyEarnedCredits: int("daily_earned_credits").default(0).notNull(), // 今日已賺取點數（含答題贈點）
	dailyEarnedDate: varchar("daily_earned_date", { length: 10 }), // YYYY-MM-DD 格式，追蹤每日賺取日期
	isFirstLogin: tinyint("is_first_login").default(1).notNull(), // 1=尚未領取首次贈點
	isBanned: tinyint("is_banned").default(0).notNull(), // 1=已封鎖，禁止登入
	banReason: text("ban_reason"), // 封鎖原因
	bannedAt: timestamp("banned_at", { mode: 'string' }), // 封鎖時間
	// 身分類型：ibrain=知識達學員, gaodian=高點學員, trial=試玩訪客, unset=尚未選擇
	identityType: mysqlEnum("identity_type", ['ibrain','gaodian','book_buyer','trial','unset']).default('unset'),
	// 知識達/高點帳號（綁定用）
	memberAccount: varchar("member_account", { length: 255 }), // 帳號（身分證/Email）
	// 試玩每日重置日期
	trialResetDate: varchar("trial_reset_date", { length: 10 }), // YYYY-MM-DD 格式
	// 學員唯一浮水印碼（系統自動產生，格式如 SF-1234566）
	watermarkCode: varchar("watermark_code", { length: 20 }),
},
(table) => [
	index("users_openId_unique").on(table.openId),
]);
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const wrongQuestions = mysqlTable("wrong_questions", {
	id: int().autoincrement().notNull(),
	userId: int().notNull(),
	questionId: int().notNull(),
	practiceRecordId: int(),
	userAnswer: text(),
	correctAnswer: text(),
	wrongCount: int().default(1).notNull(),
	status: mysqlEnum(['active','archived']).default('active').notNull(),
	createdAt: timestamp({ mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp({ mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("questionId_idx").on(table.questionId),
	index("status_idx").on(table.status),
	index("user_question_idx").on(table.userId, table.questionId),
]);

export const qaCache = mysqlTable("qa_cache", {
	id: int().autoincrement().primaryKey(),
	question: text().notNull(),
	questionEmbedding: json('question_embedding'), // 存儲問題的向量
	answer: text().notNull(),
	category: mysqlEnum(['exam', 'knowledge', 'learning_material', 'chapter', 'general']).notNull(),
	contextType: varchar('context_type', { length: 50 }), // 上下文類型（如 'question_id', 'pdf_id', 'chapter_id'）
	contextId: varchar('context_id', { length: 255 }), // 上下文 ID
	qualityScore: int('quality_score').default(3), // 答案品質評分（1-5）
	hitCount: int('hit_count').default(0).notNull(), // 快取命中次數
	tokensSaved: int('tokens_saved').default(0).notNull(), // 累計節省的 tokens
	source: mysqlEnum('source', ['past_exam', 'featured', 'teacher']), // 題目來源（考古題、精選題、名師題）
	year: varchar('year', { length: 10 }), // 年份（例如："113"、"112"）
	subject: varchar('subject', { length: 100 }), // 考科（例如：「地方政府與政治」）
	standardAnswer: text('standard_answer'), // 標準答案（可以貼上標準答案）
	image: text('image'), // 截圖（Base64 格式）
	conversationId: int('conversation_id'), // 對話串ID（關聯到 conversations 表）
	sessionId: varchar('session_id', { length: 255 }), // 會話ID（UUID，用於關聯同一個學習會話）
	messageIndex: int('message_index').default(0), // 在對話中的順序
	createdBy: int('created_by'), // 創建者 ID（可能是系統自動生成）
	pointCost: int('point_cost').default(0).notNull(), // 查看解答需扣的點數（0=免費）
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
	lastHitAt: timestamp('last_hit_at', { mode: 'string' }), // 最後命中時間
},
(table) => [
	index("category_idx").on(table.category),
	index("contextType_idx").on(table.contextType),
	index("contextId_idx").on(table.contextId),
	index("qualityScore_idx").on(table.qualityScore),
	index("hitCount_idx").on(table.hitCount),
	index("createdAt_idx").on(table.createdAt),
	index("conversationId_idx").on(table.conversationId),
	index("sessionId_idx").on(table.sessionId),
]);

// ==================== 申論題作答與批改 ====================

export const essaySubmissions = mysqlTable("essay_submissions", {
	id: int().autoincrement().notNull(),
	userId: int('user_id').notNull(),
	cacheId: int('cache_id').notNull(), // 關聯到 qa_cache 表
	question: text().notNull(),
	standardAnswer: text('standard_answer').notNull(),
	studentAnswer: text('student_answer').notNull(),
	submittedAt: timestamp('submitted_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("cacheId_idx").on(table.cacheId),
	index("submittedAt_idx").on(table.submittedAt),
]);

export const essayGradings = mysqlTable("essay_gradings", {
	id: int().autoincrement().notNull(),
	submissionId: int('submission_id').notNull(), // 關聯到 essay_submissions 表
	totalScore: int('total_score').notNull(),
	grade: mysqlEnum(['A', 'B', 'C', 'D', 'E']).notNull(),
	contentScore: int('content_score').notNull(), // 理論正確性與完整性得分（0-25）
	correctnessScore: int('correctness_score').notNull(), // 與題幹連結度得分（0-25）
	logicScore: int('logic_score').notNull(), // 例子具體性得分（0-20）
	expressionScore: int('expression_score').notNull(), // 結構邏輯與文字表達得分（0-20）
	insightScore: int('insight_score').default(0), // 政策實務洞見得分（0-10，加分項）
	keyPointsCovered: json('key_points_covered'), // 已答到的關鍵要點
	keyPointsMissed: json('key_points_missed'), // 未答到的關鍵要點
	paragraphFeedback: json('paragraph_feedback'), // 逐段批改意見
	detailedFeedback: text('detailed_feedback').notNull(), // 總體評語
	gradedAt: timestamp('graded_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("submissionId_idx").on(table.submissionId),
	index("grade_idx").on(table.grade),
	index("gradedAt_idx").on(table.gradedAt),
]);

// TypeScript types
export type EssaySubmission = typeof essaySubmissions.$inferSelect;
export type InsertEssaySubmission = typeof essaySubmissions.$inferInsert;
export type EssayGrading = typeof essayGradings.$inferSelect;
export type InsertEssayGrading = typeof essayGradings.$inferInsert;

// ==================== 學習會話與行為分析 ====================

export const studentLearningSessions = mysqlTable("student_learning_sessions", {
	id: int().autoincrement().notNull(),
	userId: int('user_id').notNull(),
	sessionId: varchar('session_id', { length: 255 }).notNull().unique(),
	sessionType: mysqlEnum('session_type', ['chat', 'learning_material', 'exam_practice', 'essay_practice']).notNull(),
	startTime: timestamp('start_time', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	endTime: timestamp('end_time', { mode: 'string' }),
	totalQuestions: int('total_questions').default(0).notNull(),
	totalCacheHits: int('total_cache_hits').default(0).notNull(),
	qualityScore: int('quality_score').default(0).notNull(), // 學習質量評分（0-100）
	behaviorFlags: json('behavior_flags'), // 行為標記（例如：重複問題、問題質量低等）
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("sessionId_idx").on(table.sessionId),
	index("sessionType_idx").on(table.sessionType),
	index("startTime_idx").on(table.startTime),
]);

export const studentBehaviorAlerts = mysqlTable("student_behavior_alerts", {
	id: int().autoincrement().notNull(),
	userId: int('user_id').notNull(),
	sessionId: varchar('session_id', { length: 255 }),
	alertType: mysqlEnum('alert_type', ['low_quality_questions', 'repeated_questions', 'unrelated_questions', 'abnormal_frequency', 'suspicious_behavior']).notNull(),
	severity: mysqlEnum('severity', ['low', 'medium', 'high', 'critical']).default('medium').notNull(),
	description: text().notNull(),
	evidence: json(), // 證據（例如：問題列表、相似度分數等）
	isResolved: tinyint('is_resolved').default(0).notNull(),
	resolvedBy: int('resolved_by'),
	resolvedAt: timestamp('resolved_at', { mode: 'string' }),
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("sessionId_idx").on(table.sessionId),
	index("alertType_idx").on(table.alertType),
	index("severity_idx").on(table.severity),
	index("isResolved_idx").on(table.isResolved),
	index("createdAt_idx").on(table.createdAt),
]);

// TypeScript types
export type StudentLearningSession = typeof studentLearningSessions.$inferSelect;
export type InsertStudentLearningSession = typeof studentLearningSessions.$inferInsert;
export type StudentBehaviorAlert = typeof studentBehaviorAlerts.$inferSelect;
export type InsertStudentBehaviorAlert = typeof studentBehaviorAlerts.$inferInsert;

// ==================== 多老師講義知識庫系統 ====================

// 類科表（例如：民法、刑法、行政法等）
export const subjects = mysqlTable("subjects", {
	id: int().autoincrement().primaryKey(),
	name: varchar('name', { length: 100 }).notNull().unique(),
	description: text(),
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("name_idx").on(table.name),
]);

// 講義老師表（與師資資料庫的 teachers 表區分）
export const lectureTeachers = mysqlTable("lecture_teachers", {
	id: int().autoincrement().primaryKey(),
	name: varchar('name', { length: 100 }).notNull(),
	description: text(), // 老師簡介
	styleContent: longtext('style_content'), // 老師風格檔案內容（說話習慣、口頭禪、教學風格）
	isActive: tinyint('is_active').default(1).notNull(), // 是否啟用
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("name_idx").on(table.name),
	index("isActive_idx").on(table.isActive),
]);

// 老師與類科的關聯表（多對多）
export const lectureTeacherSubjects = mysqlTable("lecture_teacher_subjects", {
	id: int().autoincrement().primaryKey(),
	lectureTeacherId: int('lecture_teacher_id').notNull(),
	subjectId: int('subject_id').notNull(),
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("lectureTeacherId_idx").on(table.lectureTeacherId),
	index("subjectId_idx").on(table.subjectId),
	index("lecture_teacher_subject_unique").on(table.lectureTeacherId, table.subjectId),
]);

// 講義表
export const teacherMaterials = mysqlTable("teacher_materials", {
	id: int().autoincrement().primaryKey(),
	lectureTeacherId: int('lecture_teacher_id').notNull(),
	subjectId: int('subject_id').notNull(),
	title: varchar('title', { length: 255 }).notNull(), // 講義標題
	description: text(), // 講義描述
	fileName: varchar('file_name', { length: 255 }).notNull(), // 原始檔案名稱
	fileUrl: text('file_url'), // PDF檔案URL（如果需要保存原檔案）
	totalPages: int('total_pages'), // 總頁數
	totalChunks: int('total_chunks').default(0).notNull(), // 內容分段數量
	isProcessed: tinyint('is_processed').default(0).notNull(), // 是否已解析完成
	isActive: tinyint('is_active').default(1).notNull(), // 是否啟用
	sortOrder: int('sort_order').default(0).notNull(), // 自訂排序編號（0=未設定）
	courseId: int('course_id'), // 課程群組 ID（nullable，未分組為 null）
	isReleased: tinyint('is_released').default(0).notNull(), // 是否已開放給學生（1=開放, 0=未開放）
	accessType: mysqlEnum('access_type', ['free', 'paid']).default('free').notNull(), // 存取類型：free=免費, paid=需扣點
	pointCost: int('point_cost').default(1).notNull(), // 扣點數量（accessType=paid 時有效）
	freePreviewPages: int('free_preview_pages').default(2).notNull(), // 免費試閱頁數（paid 時可免費看前 N 頁）
	previewFileUrl: text('preview_file_url'), // 試閱版 PDF 網址（paid 時上傳的試閱檔）
	previewFileKey: text('preview_file_key'), // 試閱版 PDF 的 S3 key
	// 影音課程相關欄位
	videoUrl: text('video_url'), // YouTube 影片連結
	transcript: longtext('transcript'), // Whisper 辨識逐字稿（[00:01:23] 格式）
	transcriptStatus: mysqlEnum('transcript_status', ['none', 'processing', 'done', 'error']).default('none').notNull(), // 辨識狀態
	transcriptProgress: varchar('transcript_progress', { length: 100 }), // 辨識進度，如 '2/6'
	transcriptStartedAt: bigint('transcript_started_at', { mode: 'number' }), // 辨識開始時間（Unix ms），用於進時保護
	videoSummary: longtext('video_summary'), // AI 生成的摘要 JSON
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("lectureTeacherId_idx").on(table.lectureTeacherId),
	index("subjectId_idx").on(table.subjectId),
	index("isProcessed_idx").on(table.isProcessed),
	index("isActive_idx").on(table.isActive),
	index("sortOrder_idx").on(table.sortOrder),
]);

// 講義內容表（分段儲存）
export const materialContents = mysqlTable("material_contents", {
	id: int().autoincrement().primaryKey(),
	materialId: int('material_id').notNull(),
	chunkIndex: int('chunk_index').notNull(), // 段落索引
	chapterTitle: varchar('chapter_title', { length: 255 }), // 章節標題（如果有）
	chapterLevel: int('chapter_level').default(1), // 章節層級：1=主章節, 2=子章節, 3=小節
	content: longtext().notNull(), // 段落內容
	pageStart: int('page_start'), // 起始頁碼
	pageEnd: int('page_end'), // 結束頁碼
	wordCount: int('word_count').default(0).notNull(), // 字數
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("materialId_idx").on(table.materialId),
	index("chunkIndex_idx").on(table.chunkIndex)
]);

// 教材學習對話紀錄表
export const materialConversations = mysqlTable("material_conversations", {
	id: int().autoincrement().primaryKey(),
	userId: int('user_id').notNull(), // 學生 ID
	lectureTeacherId: int('lecture_teacher_id').notNull(), // 老師 ID
	materialIds: json('material_ids'), // 選擇的教材 ID 陣列（null 表示搜尋全部）
	question: text().notNull(), // 學生問題
	answer: longtext().notNull(), // AI 回答
	sources: json(), // 來源資訊（教材、章節）
	conversationContext: json('conversation_context'), // 對話上下文（之前的對話歷史）
	isAddedToCache: tinyint('is_added_to_cache').default(0).notNull(), // 是否已加入快取
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("lectureTeacherId_idx").on(table.lectureTeacherId),
	index("isAddedToCache_idx").on(table.isAddedToCache),
	index("createdAt_idx").on(table.createdAt),
]);

// 收藏回答表
export const savedAnswers = mysqlTable("saved_answers", {
	id: int().autoincrement().primaryKey(),
	userId: int('user_id').notNull(), // 學生 ID
	lectureTeacherId: int('lecture_teacher_id').notNull(), // 老師 ID
	materialId: int('material_id'), // 教材 ID（可選）
	question: text().notNull(), // 問題
	answer: longtext().notNull(), // AI 回答
	note: text(), // 學生備註
	subject: varchar('subject', { length: 100 }), // 自動偵測的科目標籤（如民法、管理學）
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("userId_idx").on(table.userId),
	index("lectureTeacherId_idx").on(table.lectureTeacherId),
	index("materialId_idx").on(table.materialId),
	index("createdAt_idx").on(table.createdAt),
	index("subject_idx").on(table.subject),
]);

// TypeScript types
export type Subject = typeof subjects.$inferSelect;
export type InsertSubject = typeof subjects.$inferInsert;
export type LectureTeacher = typeof lectureTeachers.$inferSelect;
export type MaterialConversation = typeof materialConversations.$inferSelect;
export type InsertMaterialConversation = typeof materialConversations.$inferInsert;
export type InsertLectureTeacher = typeof lectureTeachers.$inferInsert;
export type LectureTeacherSubject = typeof lectureTeacherSubjects.$inferSelect;
export type InsertLectureTeacherSubject = typeof lectureTeacherSubjects.$inferInsert;
export type TeacherMaterial = typeof teacherMaterials.$inferSelect;
export type InsertTeacherMaterial = typeof teacherMaterials.$inferInsert;

// 課程群組表
export const lectureCourses = mysqlTable("lecture_courses", {
	id: int().autoincrement().primaryKey(),
	name: varchar('name', { length: 255 }).notNull(), // 課程名稱
	description: text(), // 課程描述
	lectureTeacherId: int('lecture_teacher_id').notNull(), // 老師 ID
	subjectId: int('subject_id').notNull(), // 類科 ID
	isActive: tinyint('is_active').default(1).notNull(),
	sortOrder: int('sort_order').default(0).notNull(),
	pointCost: int('point_cost').default(0).notNull(), // 解鎖此課程需要的點數（0=免費）
	isPublic: tinyint('is_public').default(0).notNull(), // 是否開放給學生（1=開放 0=未開放）
	accessMode: mysqlEnum('access_mode', ['public', 'class_only', 'private']).default('public').notNull(), // 存取模式：public=公開, class_only=限班內生, private=不公開
	classCode: varchar('class_code', { length: 50 }), // 班內生驗證碼（class_only 模式下使用）
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("lc_teacherId_idx").on(table.lectureTeacherId),
	index("lc_subjectId_idx").on(table.subjectId),
]);
export type LectureCourse = typeof lectureCourses.$inferSelect;
export type InsertLectureCourse = typeof lectureCourses.$inferInsert;

// ==================== 課程解鎖記錄 ====================
export const courseAccess = mysqlTable("course_access", {
	id: int().autoincrement().primaryKey(),
	userId: int('user_id').notNull(),
	courseId: int('course_id').notNull(),
	pointsSpent: int('points_spent').default(0).notNull(),
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
	index("ca_userId_idx").on(table.userId),
	index("ca_courseId_idx").on(table.courseId),
	index("ca_userId_courseId_idx").on(table.userId, table.courseId),
]);
export type CourseAccess = typeof courseAccess.$inferSelect;
export type InsertCourseAccess = typeof courseAccess.$inferInsert;

// ==================== 課程購課權限 ====================
export const courseEnrollments = mysqlTable("course_enrollments", {
	id: int().autoincrement().primaryKey(),
	userId: int('user_id').notNull(),           // 學生用戶 ID
	courseId: int('course_id').notNull(),       // 課程 ID
	isActive: tinyint('is_active').default(1).notNull(), // 1=有效 0=已停用
	note: varchar('note', { length: 255 }),     // 備註
	enrolledAt: timestamp('enrolled_at', { mode: 'string' }), // 購課時間
	expiresAt: timestamp('expires_at', { mode: 'string' }),   // 到期時間
	createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
	updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
	index("ce_userId_idx").on(table.userId),
	index("ce_courseId_idx").on(table.courseId),
	index("ce_userId_courseId_idx").on(table.userId, table.courseId),
]);
export type CourseEnrollment = typeof courseEnrollments.$inferSelect;
export type InsertCourseEnrollment = typeof courseEnrollments.$inferInsert;
export type MaterialContent = typeof materialContents.$inferSelect;
export type InsertMaterialContent = typeof materialContents.$inferInsert;
export type SavedAnswer = typeof savedAnswers.$inferSelect;
export type InsertSavedAnswer = typeof savedAnswers.$inferInsert;

// ===== API Key 管理 =====
export const apiKeys = mysqlTable("api_keys", {
  id: int().autoincrement().notNull(),
  name: varchar({ length: 100 }).notNull(),                         // Key 名稱（例如：ji3 系統）
  keyHash: varchar("key_hash", { length: 255 }).notNull(),          // SHA-256 hash of the key
  keyPrefix: varchar("key_prefix", { length: 12 }).notNull(),       // 前 8 碼明文（顯示用）
  createdBy: int("created_by").notNull(),                           // 建立者 userId
  expiresAt: timestamp("expires_at", { mode: 'string' }),           // 到期時間（null = 永久）
  dailyCallLimit: int("daily_call_limit").default(100),             // 每日呼叫次數上限
  dailyTokenLimit: int("daily_token_limit").default(100000),        // 每日 token 上限
  singleCallTokenLimit: int("single_call_token_limit").default(5000), // 單次呼叫 token 上限（超過自動鎖定）
  todayCallCount: int("today_call_count").default(0).notNull(),     // 今日已呼叫次數
  todayTokenCount: int("today_token_count").default(0).notNull(),   // 今日已用 token 數
  totalCallCount: int("total_call_count").default(0).notNull(),     // 累計呼叫次數
  totalTokenCount: bigint("total_token_count", { mode: 'number' }).default(0).notNull(), // 累計 token 數
  lastUsedAt: timestamp("last_used_at", { mode: 'string' }),        // 最後使用時間
  lastResetAt: timestamp("last_reset_at", { mode: 'string' }),      // 每日計數最後重置時間
  isActive: tinyint("is_active").default(1).notNull(),              // 是否啟用（0=停用/鎖定）
  lockReason: varchar("lock_reason", { length: 255 }),              // 鎖定原因（異常偵測說明）
  isAnomalyLocked: tinyint("is_anomaly_locked").default(0).notNull(), // 是否因異常被自動鎖定
  notes: text(),                                                    // 備註
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("keyHash_idx").on(table.keyHash),
  index("createdBy_idx").on(table.createdBy),
  index("isActive_idx").on(table.isActive),
]);

export const apiKeyUsageLogs = mysqlTable("api_key_usage_logs", {
  id: int().autoincrement().notNull(),
  apiKeyId: int("api_key_id").notNull(),
  callerIp: varchar("caller_ip", { length: 50 }),                   // 呼叫者 IP
  requestBody: text("request_body"),                                // 請求內容摘要（前 500 字）
  responseStatus: int("response_status"),                           // HTTP 狀態碼
  promptTokens: int("prompt_tokens").default(0),                    // 輸入 token 數
  completionTokens: int("completion_tokens").default(0),            // 輸出 token 數
  totalTokens: int("total_tokens").default(0),                      // 總 token 數
  responseTimeMs: int("response_time_ms"),                          // 回應時間（毫秒）
  isAnomaly: tinyint("is_anomaly").default(0).notNull(),            // 是否為異常呼叫
  anomalyReason: varchar("anomaly_reason", { length: 255 }),        // 異常原因
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("apiKeyId_idx").on(table.apiKeyId),
  index("createdAt_idx").on(table.createdAt),
  index("isAnomaly_idx").on(table.isAnomaly),
]);

export type ApiKey = typeof apiKeys.$inferSelect;
export type InsertApiKey = typeof apiKeys.$inferInsert;
export type ApiKeyUsageLog = typeof apiKeyUsageLogs.$inferSelect;
export type InsertApiKeyUsageLog = typeof apiKeyUsageLogs.$inferInsert;

// ==================== 網路搜尋用量記錄 ====================
export const webSearchLogs = mysqlTable("web_search_logs", {
  id: int("id").autoincrement().notNull(),
  userId: int("user_id").notNull(),                                  // 發起搜尋的用戶
  engine: varchar("engine", { length: 50 }).notNull(),               // 使用的搜尋引擎（Serper/Tavily/Bing/Google）
  query: varchar("query", { length: 500 }).notNull(),                // 搜尋關鍵字
  resultCount: int("result_count").default(0),                       // 回傳結果數量
  success: tinyint("success").default(1).notNull(),                  // 是否成功
  isAdmin: tinyint("is_admin").default(0).notNull(),                 // 是否為管理員（免費）
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("userId_idx").on(table.userId),
  index("engine_idx").on(table.engine),
  index("createdAt_idx").on(table.createdAt),
  index("isAdmin_idx").on(table.isAdmin),
]);
export type WebSearchLog = typeof webSearchLogs.$inferSelect;
export type InsertWebSearchLog = typeof webSearchLogs.$inferInsert;

// ==================== 字幕協作校對系統 ====================

// 學生個人字幕校正（只有自己看得到，不影響其他人）
export const studentTranscriptEdits = mysqlTable("student_transcript_edits", {
  id: int("id").autoincrement().notNull(),
  userId: int("user_id").notNull(),                         // 學生 ID
  materialId: int("material_id").notNull(),                 // 教材 ID（關聯 lecture_materials）
  lineIndex: int("line_index").notNull(),                   // 字幕行索引（0-based）
  originalText: text("original_text").notNull(),            // 原始字幕文字
  correctedText: text("corrected_text").notNull(),          // 學生校正後的文字
  timestamp: varchar("timestamp", { length: 20 }).notNull(),// 時間戳記（如 [00:01:23]）
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("userId_materialId_idx").on(table.userId, table.materialId),
  index("materialId_lineIndex_idx").on(table.materialId, table.lineIndex),
]);
export type StudentTranscriptEdit = typeof studentTranscriptEdits.$inferSelect;
export type InsertStudentTranscriptEdit = typeof studentTranscriptEdits.$inferInsert;

// 字幕校正審核申請（學生提交給管理者審核）
export const transcriptCorrectionRequests = mysqlTable("transcript_correction_requests", {
  id: int("id").autoincrement().notNull(),
  userId: int("user_id").notNull(),                         // 提交學生 ID
  materialId: int("material_id").notNull(),                 // 教材 ID
  lineIndex: int("line_index").notNull(),                   // 字幕行索引
  timestamp: varchar("timestamp", { length: 20 }).notNull(),// 時間戳記
  originalText: text("original_text").notNull(),            // 原始字幕
  correctedText: text("corrected_text").notNull(),          // 建議校正文字
  reason: varchar("reason", { length: 500 }),               // 校正理由（選填）
  status: mysqlEnum("status", ['pending', 'approved', 'rejected']).default('pending').notNull(),
  reviewedBy: int("reviewed_by"),                           // 審核者 ID
  reviewedAt: timestamp("reviewed_at", { mode: 'string' }), // 審核時間
  reviewNote: varchar("review_note", { length: 500 }),      // 審核備註
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("userId_idx").on(table.userId),
  index("materialId_idx").on(table.materialId),
  index("status_idx").on(table.status),
  index("createdAt_idx").on(table.createdAt),
]);
export type TranscriptCorrectionRequest = typeof transcriptCorrectionRequests.$inferSelect;
export type InsertTranscriptCorrectionRequest = typeof transcriptCorrectionRequests.$inferInsert;

// 教材存取記錄（記錄學員已扣點解鎖的教材）
export const materialAccess = mysqlTable("material_access", {
  id: int().autoincrement().primaryKey(),
  userId: int('user_id').notNull(),
  materialId: int('material_id').notNull(),
  pointsSpent: int('points_spent').notNull().default(0),
  unlockedAt: timestamp('unlocked_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("userId_idx").on(table.userId),
  index("materialId_idx").on(table.materialId),
  index("user_material_idx").on(table.userId, table.materialId),
]);
export type MaterialAccess = typeof materialAccess.$inferSelect;
export type InsertMaterialAccess = typeof materialAccess.$inferInsert;

// 試聽館播放清單（管理員設定的 YouTube 播放清單）
export const auditoryPlaylists = mysqlTable("auditory_playlists", {
  id: int().autoincrement().primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description"),
  youtubePlaylistId: varchar("youtube_playlist_id", { length: 100 }).notNull(),
  youtubePlaylistUrl: text("youtube_playlist_url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  category: varchar("category", { length: 100 }),
  sortOrder: int("sort_order").default(0),
  isActive: tinyint("is_active").default(1).notNull(),
  createdBy: int("created_by"),
  correctedTranscriptText: longtext("corrected_transcript_text"), // AI 校正版字幕
  correctedAt: timestamp("corrected_at", { mode: 'string' }), // 最後校正時間
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("ap_category_idx").on(table.category),
  index("ap_isActive_idx").on(table.isActive),
  index("ap_sortOrder_idx").on(table.sortOrder),
]);
export type AuditoryPlaylist = typeof auditoryPlaylists.$inferSelect;
export type InsertAuditoryPlaylist = typeof auditoryPlaylists.$inferInsert;

// 試聽館播放進度記錄（記住每個用戶的觀看時間點）
export const auditoryWatchProgress = mysqlTable("auditory_watch_progress", {
  id: int().autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  playlistId: int("playlist_id").notNull(),
  lastPosition: int("last_position").default(0).notNull(), // 秒數
  updatedAt: timestamp("updated_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("awp_userId_idx").on(table.userId),
  index("awp_playlistId_idx").on(table.playlistId),
  index("awp_user_playlist_idx").on(table.userId, table.playlistId),
]);
export type AuditoryWatchProgress = typeof auditoryWatchProgress.$inferSelect;
export type InsertAuditoryWatchProgress = typeof auditoryWatchProgress.$inferInsert;

// 積分明細記錄（每次積分異動的原因和金額）
export const userPointsLog = mysqlTable("user_points_log", {
  id: int().autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  delta: int().notNull(), // 積分異動量，正數為增加，負數為扣除
  balance: int().default(0).notNull(), // 異動後餘額
  reason: varchar("reason", { length: 200 }).notNull(), // 異動原因說明
  refType: varchar("ref_type", { length: 50 }), // 關聯類型，如 subtitle_correction、ai_usage 等
  refId: int("ref_id"), // 關聯記錄 ID
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("upl_userId_idx").on(table.userId),
  index("upl_createdAt_idx").on(table.createdAt),
  index("upl_refType_idx").on(table.refType),
]);
export type UserPointsLog = typeof userPointsLog.$inferSelect;
export type InsertUserPointsLog = typeof userPointsLog.$inferInsert;

// ==================== 班內生驗證記錄 ====================
// 記錄學員通過班內生驗證的狀態（3天有效期，換電腦不需重新驗證）
export const classVerifications = mysqlTable("class_verifications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),                          // 登入用戶 ID
  resourceType: mysqlEnum("resource_type", ['course', 'material']).notNull(), // 課程群組 or 學習資料
  resourceId: int("resource_id").notNull(),                  // 對應的 courseId 或 materialId
  studentId: varchar("student_id", { length: 100 }).notNull(), // 學員編號
  verifiedAt: timestamp("verified_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(), // 驗證時間
  expiresAt: timestamp("expires_at", { mode: 'string' }).notNull(), // 到期時間（3天後）
},
(table) => [
  index("cv_userId_idx").on(table.userId),
  index("cv_resource_idx").on(table.resourceType, table.resourceId),
  index("cv_userId_resource_idx").on(table.userId, table.resourceType, table.resourceId),
  index("cv_expiresAt_idx").on(table.expiresAt),
]);
export type ClassVerification = typeof classVerifications.$inferSelect;
export type InsertClassVerification = typeof classVerifications.$inferInsert;

// 學員警告記錄表
export const userWarnings = mysqlTable("user_warnings", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  adminId: int("admin_id").notNull(),
  message: text("message").notNull(),
  isRead: tinyint("is_read").default(0).notNull(),
  readAt: timestamp("read_at", { mode: 'string' }),
  createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
},
(table) => [
  index("uw_userId_idx").on(table.userId),
  index("uw_isRead_idx").on(table.isRead),
]);
export type UserWarning = typeof userWarnings.$inferSelect;
export type InsertUserWarning = typeof userWarnings.$inferInsert;

// ==================== 扣點規則設定表 ====================
export const creditRules = mysqlTable("credit_rules", {
  id: int().autoincrement().notNull(),
  ruleKey: varchar('rule_key', { length: 100 }).notNull(), // 規則識別碼，如 new_conversation、image_upload
  ruleName: varchar('rule_name', { length: 200 }).notNull(), // 顯示名稱，如 開新對話
  description: varchar({ length: 500 }), // 規則說明
  pointCost: int('point_cost').default(1).notNull(), // 扣點數（0 = 免費）
  isEnabled: tinyint('is_enabled').default(1).notNull(), // 是否啟用
  conversationLimit: int('conversation_limit').default(10), // 每次對話可使用則數（僅 new_conversation 使用）
  updatedBy: int('updated_by'), // 最後修改者 ID
  updatedAt: timestamp('updated_at', { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp('created_at', { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("cr_ruleKey_idx").on(table.ruleKey),
]);
export type CreditRule = typeof creditRules.$inferSelect;
export type InsertCreditRule = typeof creditRules.$inferInsert;

// ==================== 出題系統 ====================

// 上傳來源檔案（講義/考題）
export const aiQuestionSources = mysqlTable("ai_question_sources", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),         // 檔案標題
  sourceType: mysqlEnum("source_type", ['lecture', 'exam']).notNull(), // lecture=講義/書本, exam=考題
  sourceOrigin: mysqlEnum("source_origin", ['manual_upload', 'goldensun_sync', 'url_import']).default('manual_upload').notNull(), // 來源：手動上傳、智能題庫同步、URL匯入
  category: varchar("category", { length: 100 }),             // 科目分類（沿用知識庫分類）
  customCategory: varchar("custom_category", { length: 100 }), // 自訂分類
  year: varchar("year", { length: 20 }),                        // 年度（如：2024、113年）
  examGroup: varchar("exam_group", { length: 100 }),            // 考試類組（如：地方特考三等、高考三級、普考）
  teacherName: varchar("teacher_name", { length: 100 }),        // 老師名稱
  fileUrl: varchar("file_url", { length: 1000 }),             // S3 檔案 URL
  fileKey: varchar("file_key", { length: 500 }),              // S3 檔案 key
  fileName: varchar("file_name", { length: 255 }),            // 原始檔名
  fileType: mysqlEnum("file_type", ['pdf', 'word']).notNull(), // 檔案類型
  extractedText: longtext("extracted_text"),                  // 解析後的文字內容
  chapters: json("chapters"),                                 // 識別出的章節列表 [{title, startPage, content}]
  status: mysqlEnum("status", ['uploading', 'processing', 'ready', 'error']).default('uploading').notNull(),
  errorMessage: text("error_message"),
  processingStep: varchar("processing_step", { length: 100 }),  // 解析階段：downloading/extracting/analyzing/filtering/saving
  processingStartedAt: timestamp("processing_started_at", { mode: 'string' }), // 解析開始時間
  isPublished: tinyint("is_published").default(0).notNull(), // 是否對學生開放（預設關閉，0=關閉 1=開放）
  detectedMcCount: int("detected_mc_count").default(0), // AI 偵測到的選擇題數
  detectedEssayCount: int("detected_essay_count").default(0), // AI 偵測到的申論題數
  detectedSubject: varchar("detected_subject", { length: 100 }), // AI 自動偵測的科目（如：民法、統計學、行政學）
  detectedSubjectExpertRole: text("detected_subject_expert_role"), // AI 偵測科目後對應的專家角色 Prompt
  uploadedBy: int("uploaded_by").notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("aqs_sourceType_idx").on(table.sourceType),
  index("aqs_category_idx").on(table.category),
  index("aqs_status_idx").on(table.status),
  index("aqs_uploadedBy_idx").on(table.uploadedBy),
  index("aqs_isPublished_idx").on(table.isPublished),
]);
export type AiQuestionSource = typeof aiQuestionSources.$inferSelect;
export type InsertAiQuestionSource = typeof aiQuestionSources.$inferInsert;

// AI 出題設定與生成的題庫
export const aiGeneratedExams = mysqlTable("ai_generated_exams", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),         // 題庫標題
  description: text("description"),                           // 說明
  category: varchar("category", { length: 100 }),             // 科目分類
  customCategory: varchar("custom_category", { length: 100 }), // 自訂分類
  sourceIds: json("source_ids"),                              // 使用的來源 ID 陣列 [1, 2, 3]
  sourceTypes: json("source_types"),                          // 使用的來源類型 ['lecture', 'exam']
  selectedChapters: json("selected_chapters"),                // 選擇的章節
  questionTypes: json("question_types"),                      // 題型 ['multiple_choice', 'fill_blank', 'essay']
  totalQuestions: int("total_questions").default(0).notNull(), // 總題數
  difficulty: mysqlEnum("difficulty", ['easy', 'medium', 'hard', 'mixed']).default('mixed').notNull(),
  pointCost: int("point_cost").default(0).notNull(),          // 解鎖點數（0=免費，一題1點）
  examGroup: varchar("exam_group", { length: 50 }).default('all'),  // 考試類別（3=高普考試, 4=其他特考, 5=初等考試, 6=地方特考, all=綜合）
  status: mysqlEnum("status", ['generating', 'ready', 'published', 'archived', 'error']).default('generating').notNull(),
  isPublic: tinyint("is_public").default(0).notNull(),        // 是否對學生公開
  essayIsPublic: tinyint("essay_is_public").default(0).notNull(), // 申論題是否公開
  essayPointCost: int("essay_point_cost").default(0).notNull(), // 申論題點數
  generationPrompt: text("generation_prompt"),                // 生成時使用的 prompt（供除錯）
  createdBy: int("created_by").notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("age_category_idx").on(table.category),
  index("age_status_idx").on(table.status),
  index("age_isPublic_idx").on(table.isPublic),
  index("age_createdBy_idx").on(table.createdBy),
]);
export type AiGeneratedExam = typeof aiGeneratedExams.$inferSelect;
export type InsertAiGeneratedExam = typeof aiGeneratedExams.$inferInsert;

// AI 生成的單一題目
export const aiGeneratedQuestions = mysqlTable("ai_generated_questions", {
  id: int("id").autoincrement().primaryKey(),
  examId: int("exam_id").notNull(),                           // 所屬題庫 ID
  sortOrder: int("sort_order").default(0).notNull(),          // 排序
  questionType: mysqlEnum("question_type", ['multiple_choice', 'fill_blank', 'essay']).notNull(),
  question: text("question").notNull(),                       // 題目內容
  options: json("options"),                                   // 選擇題選項 {A: '...', B: '...', C: '...', D: '...'}
  correctAnswer: text("correct_answer"),                      // 正確答案（選擇題=A/B/C/D，填充題=答案文字）
  explanation: text("explanation"),                           // 解析
  difficulty: mysqlEnum("difficulty", ['easy', 'medium', 'hard']).default('medium').notNull(),
  score: int("score").default(1).notNull(),                   // 此題分數
  sourceRef: text("source_ref"),                              // 來源參考（章節/頁碼）
  isEdited: tinyint("is_edited").default(0).notNull(),        // 是否被手動編輯過
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("agq_examId_idx").on(table.examId),
  index("agq_questionType_idx").on(table.questionType),
  index("agq_sortOrder_idx").on(table.sortOrder),
]);
export type AiGeneratedQuestion = typeof aiGeneratedQuestions.$inferSelect;
export type InsertAiGeneratedQuestion = typeof aiGeneratedQuestions.$inferInsert;

// 學生作答記錄（每次練習）
export const aiExamAttempts = mysqlTable("ai_exam_attempts", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  examId: int("exam_id").notNull(),
  pointsSpent: int("points_spent").default(0).notNull(),      // 消耗點數
  startedAt: timestamp("started_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  submittedAt: timestamp("submitted_at", { mode: 'string' }), // 提交時間
  totalQuestions: int("total_questions").default(0).notNull(),
  correctCount: int("correct_count").default(0).notNull(),
  score: int("score").default(0).notNull(),                   // 得分
  totalScore: int("total_score").default(0).notNull(),        // 滿分
  status: mysqlEnum("status", ['in_progress', 'completed', 'abandoned']).default('in_progress').notNull(),
  answers: json("answers"),                                   // 所有答案 [{questionId, userAnswer, isCorrect, score}]
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("aea_userId_idx").on(table.userId),
  index("aea_examId_idx").on(table.examId),
  index("aea_status_idx").on(table.status),
  index("aea_userId_examId_idx").on(table.userId, table.examId),
]);
export type AiExamAttempt = typeof aiExamAttempts.$inferSelect;
export type InsertAiExamAttempt = typeof aiExamAttempts.$inferInsert;

// 真實考古題（從考古題 PDF 提取的原始題目）
export const realExamQuestions = mysqlTable("real_exam_questions", {
  id: int("id").autoincrement().primaryKey(),
  sourceId: int("source_id").notNull(),              // 來源素材 ID（aiQuestionSources）
  sortOrder: int("sort_order").default(0).notNull(),  // 題目在原始 PDF 中的順序
  questionType: mysqlEnum("question_type", ['multiple_choice', 'essay']).notNull(), // 題型
  question: text("question").notNull(),               // 題目內容
  options: json("options"),                           // 選擇題選項 {A: '...', B: '...', C: '...', D: '...'}
  correctAnswer: text("correct_answer"),              // 正確答案（選擇題=A/B/C/D）
  explanation: text("explanation"),                   // 解析（若 PDF 有提供）
  year: varchar("year", { length: 20 }),              // 年度（從素材繼承）
  subject: varchar("subject", { length: 100 }),       // 科目（從素材繼承）
  examGroup: varchar("exam_group", { length: 200 }),  // 考試類組（從素材繼承）
  difficulty: mysqlEnum("difficulty", ['easy', 'medium', 'hard']).default('medium').notNull(),
  isVerified: tinyint("is_verified").default(0).notNull(), // 是否已人工驗證
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("req_sourceId_idx").on(table.sourceId),
  index("req_questionType_idx").on(table.questionType),
  index("req_year_idx").on(table.year),
  index("req_subject_idx").on(table.subject),
  index("req_sortOrder_idx").on(table.sortOrder),
]);
export type RealExamQuestion = typeof realExamQuestions.$inferSelect;
export type InsertRealExamQuestion = typeof realExamQuestions.$inferInsert;

// 真實考古題作答記錄
export const realExamAttempts = mysqlTable("real_exam_attempts", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  sourceId: int("source_id").notNull(),               // 來源素材 ID
  questionIds: json("question_ids"),                  // 本次練習的題目 ID 陣列
  totalQuestions: int("total_questions").default(0).notNull(),
  correctCount: int("correct_count").default(0).notNull(),
  score: int("score").default(0).notNull(),
  totalScore: int("total_score").default(0).notNull(),
  status: mysqlEnum("status", ['in_progress', 'completed', 'abandoned']).default('in_progress').notNull(),
  answers: json("answers"),                           // [{questionId, userAnswer, isCorrect}]
  startedAt: timestamp("started_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  submittedAt: timestamp("submitted_at", { mode: 'string' }),
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("rea_userId_idx").on(table.userId),
  index("rea_sourceId_idx").on(table.sourceId),
  index("rea_status_idx").on(table.status),
]);
export type RealExamAttempt = typeof realExamAttempts.$inferSelect;
export type InsertRealExamAttempt = typeof realExamAttempts.$inferInsert;

// 高上公職考古題同步任務狀態表
export const goldensunSyncJobs = mysqlTable("goldensun_sync_jobs", {
  id: int("id").autoincrement().primaryKey(),
  examGroup: varchar("exam_group", { length: 20 }),
  filterYear: varchar("filter_year", { length: 10 }),
  filterType: varchar("filter_type", { length: 20 }),
  status: mysqlEnum("status", ['pending', 'running', 'completed', 'failed', 'cancelled']).default('pending').notNull(),
  totalPages: int("total_pages").default(0).notNull(),
  currentPage: int("current_page").default(0).notNull(),
  totalItems: int("total_items").default(0).notNull(),
  importedCount: int("imported_count").default(0).notNull(),
  skippedCount: int("skipped_count").default(0).notNull(),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  completedAt: timestamp("completed_at", { mode: 'string' }),
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("gsj_status_idx").on(table.status),
  index("gsj_createdAt_idx").on(table.createdAt),
]);
export type GoldensunSyncJob = typeof goldensunSyncJobs.$inferSelect;
export type InsertGoldensunSyncJob = typeof goldensunSyncJobs.$inferInsert;

// ===== 智能書本（Smart Book）=====

// 書本主表
// 書本大分類表
export const smartBookCategories = mysqlTable("smart_book_categories", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  color: varchar("color", { length: 20 }).default('#6366f1').notNull(), // hex color
  icon: varchar("icon", { length: 50 }).default('📚').notNull(), // emoji or icon name
  sortOrder: int("sort_order").default(0).notNull(),
  parentId: int("parent_id"), // 父分類 ID，null 表示頂層分類
  isHandoutRoot: tinyint("is_handout_root").default(0).notNull(), // 1=講義頂層分類（書架上顯示講義專區入口）
  createdBy: int("created_by"),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
});
export type SmartBookCategory = typeof smartBookCategories.$inferSelect;
export type InsertSmartBookCategory = typeof smartBookCategories.$inferInsert;

export const smartBooks = mysqlTable("smart_books", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 300 }).notNull(),
  author: varchar("author", { length: 200 }),
  description: text("description"),
  coverImageUrl: varchar("cover_image_url", { length: 1000 }),
  pdfUrl: varchar("pdf_url", { length: 1000 }).notNull(),
  pdfKey: varchar("pdf_key", { length: 500 }).notNull(),
  totalPages: int("total_pages").default(0).notNull(),
  isPublic: tinyint("is_public").default(0).notNull(),
  requireVerification: tinyint("require_verification").default(1).notNull(),
  verificationMode: mysqlEnum("verification_mode", ['ai_quiz', 'purchase_link', 'both']).default('both').notNull(),
  purchaseUrl: varchar("purchase_url", { length: 1000 }),
  verificationValidDays: int("verification_valid_days").default(30).notNull(),
  pageOffset: int("page_offset").default(0).notNull(),
  processingStatus: mysqlEnum("processing_status", ['pending', 'processing', 'ready', 'failed']).default('pending').notNull(),
  processingStep: varchar("processing_step", { length: 500 }),
  extractedText: longtext("extracted_text"),
  pageIndex: json("page_index"),
  pdfToc: json("pdf_toc"), // 儲存 PDF 書簽，reprocess 時直接用
  hasPageNumbers: tinyint("has_page_numbers").default(1).notNull(), // 書本是否有印刷頁碼（1=有，0=無）
  batchQaProgress: json("batch_qa_progress"), // 批次生成 Q&A 進度 {current, total, status}
  batchPageCacheProgress: json("batch_page_cache_progress"), // 批次生成頁面快取進度 {current, total, status, success, skipped, failed}
  bypassPassword: varchar("bypass_password", { length: 100 }), // 快速通關密碼，null 表示未開啟
  examType: varchar("exam_type", { length: 200 }), // 類科名稱，如「資通安全管理」
  categoryId: int("category_id"), // 書本分類 ID
  language: mysqlEnum("language", ['zh', 'en']).default('zh').notNull(), // 書本語言（zh=中文, en=英文）
  purchaseGiftCredits: int("purchase_gift_credits").default(0).notNull(), // 購書憑證驗證成功贈點數（0=不贈點）
  contentType: mysqlEnum("content_type", ['book', 'handout']).default('book').notNull(), // 內容類型：book=書本, handout=講義
  memberJoinUrl: varchar("member_join_url", { length: 1000 }), // 講義用：加入會員系統網址
  teacherBio: text("teacher_bio"), // 老師介紹，供 AI 問答使用
  mdSharedSearch: tinyint("md_shared_search").default(0).notNull(), // MD 共用搜尋：1=所有助教都可搜尋此書的 MD 建庫內容
  relatedBooks: json("related_books"), // 關聯書本設定 [{bookId, relationType: 'textbook'|'quiz'|'volume_up'|'volume_down'}]
  quickButtonConfig: json("quick_button_config"), // 快捷按鈕開關設定 {showSummary, showExample, showChapterQuiz, showKeywordSearch, showSolveQuestion}
  tabConfig: json("tab_config"), // 功能頁籤開關設定 {showBook, showVideo, showQuiz, showNote, showHandwriting}
  useMdText: tinyint("use_md_text").default(1).notNull(), // MD 模式開關：1=優先用 MD 全文切割（免費），0=改用 AI 視覺辨識 PDF
  sortOrder: int("sort_order").default(0).notNull(), // 書本排序（類科內排序用）
  structureLevel: int("structure_level").default(2).notNull(), // 書本結構層級：2=章→節, 3=篇→章→節, 4=部→篇→章→節, 5=部→主題→題型（解題書）
  processingStats: json("processing_stats"), // 永久記錄生成統計 {totalSecs, phases:{extract,detect,split,qa,quiz}, counts:{chapters,qa,quiz}, completedAt, startedAt}
  tocCodeCache: json("toc_code_cache"), // 目錄章節碼對應表快取：{"normKey": "tocCode"}，如 {"\u7b2c\u4e00\u7bc0\u8ca0\u50b5\u5b9a\u7fa9\u8207\u5206\u985e": "10-2"}
  createdBy: int("created_by"),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sb_isPublic_idx").on(table.isPublic),
  index("sb_processingStatus_idx").on(table.processingStatus),
  index("sb_createdBy_idx").on(table.createdBy),
  index("sb_sortOrder_idx").on(table.sortOrder),
]);
export type SmartBook = typeof smartBooks.$inferSelect;
export type InsertSmartBook = typeof smartBooks.$inferInsert;

// 書本章節表
export const smartBookChapters = mysqlTable("smart_book_chapters", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterNumber: int("chapter_number").notNull(),
  title: varchar("title", { length: 500 }).notNull(),
  startPage: int("start_page").notNull(),
  endPage: int("end_page").default(0).notNull(),
  summary: text("summary"),
  guideQuestions: json("guide_questions"),
  sortOrder: int("sort_order").default(0).notNull(),
  /** 子主題的父章節 ID，若為 null 則為主章節 */
  parentChapterId: int("parent_chapter_id"),
  /** AI 自動拆分狀態：none=未拆分, splitting=拆分中, done=已拆分 */
  splitStatus: varchar("split_status", { length: 20 }).default("none"),
  /** 是否開放給學生：1=開放, 0=關閉（如序、推薦序等不相關章節） */
  isEnabled: tinyint("is_enabled").default(1).notNull(),
  /** 存取類型：free=免費, points=需點數解鎖, paid=需付費訂閱 */
  accessType: mysqlEnum("access_type", ['free', 'points', 'paid']).default('free').notNull(),
  /** 解鎖所需點數（accessType=points 時有效） */
  pointsRequired: int("points_required").default(0).notNull(),
  /** 章節向量（用於語意相似度搜尋），JSON 陣列格式 */
  embedding: mediumtext("embedding"),
  /** 一條龍生成的知識點 JSON（batchAutoProcess 快取用） */
  lessonPoints: mediumtext("lesson_points"),
  /** 知識點生成狀態：pending=未生成, done=已生成, error=生成失敗 */
  lessonPointsStatus: varchar("lesson_points_status", { length: 20 }).default("pending"),
  /** 目錄章節碼，如 10-5，用於頁眉搜尋對應 PDF 物理頁碼 */
  tocCode: varchar("toc_code", { length: 30 }),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sbc_bookId_idx").on(table.bookId),
  index("sbc_bookId_chapterNumber_idx").on(table.bookId, table.chapterNumber),
  index("sbc_parentChapterId_idx").on(table.parentChapterId),
]);
export type SmartBookChapter = typeof smartBookChapters.$inferSelect;
export type InsertSmartBookChapter = typeof smartBookChapters.$inferInsert;

// 學生章節解鎖記錄表
export const userChapterUnlocks = mysqlTable("user_chapter_unlocks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  bookId: int("book_id").notNull(),
  unlockedAt: timestamp("unlocked_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("ucu_userId_chapterId_idx").on(table.userId, table.chapterId),
  index("ucu_userId_bookId_idx").on(table.userId, table.bookId),
  unique("ucu_user_chapter_uq").on(table.userId, table.chapterId),
]);
export type UserChapterUnlock = typeof userChapterUnlocks.$inferSelect;

// 購書驗證記錄表
export const smartBookVerifications = mysqlTable("smart_book_verifications", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  userId: int("user_id").notNull(),
  chapterId: int("chapter_id"), // 章節 ID，用於每日限制
  status: mysqlEnum("status", ['pending', 'passed', 'failed']).default('pending').notNull(),
  questionAsked: text("question_asked"),
  correctAnswer: text("correct_answer"),
  pageReferenced: int("page_referenced"),
  attemptCount: int("attempt_count").default(0).notNull(),
  passedAt: timestamp("passed_at", { mode: 'string' }),
  expiredAt: timestamp("expired_at", { mode: 'string' }),
  suspendedUntil: timestamp("suspended_until", { mode: 'string' }),
  lockedUntil: timestamp("locked_until", { mode: 'string' }),
  failedRoundCount: int("failed_round_count").default(0).notNull(),
  roundAttemptCount: int("round_attempt_count").default(0).notNull(),
  changeCount: int("change_count").default(0).notNull(), // 本輪換題次數（每輪最多 2 次）
  correctRoundCount: int("correct_round_count").default(0).notNull(), // 本次驗證已答對次數（需答對2次才通過）
  unlockedByAdmin: tinyint("unlocked_by_admin").default(0).notNull(), // 管理員手動解鎖標記
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sbv_bookId_userId_idx").on(table.bookId, table.userId),
  index("sbv_userId_idx").on(table.userId),
  index("sbv_status_idx").on(table.status),
]);
export type SmartBookVerification = typeof smartBookVerifications.$inferSelect;
export type InsertSmartBookVerification = typeof smartBookVerifications.$inferInsert;

// 書本學習對話記錄表
export const smartBookConversations = mysqlTable("smart_book_conversations", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id"),
  userId: int("user_id").notNull(),
  role: mysqlEnum("role", ['user', 'assistant']).notNull(),
  content: text("content").notNull(),
  pageReference: int("page_reference"),
  chatAnswered: tinyint("chat_answered").default(0), // 是否已回答選項（1=已答）
  chatSelectedIdx: int("chat_selected_idx"),         // 學生選的選項索引（0-based）
  chatWrongIdx: int("chat_wrong_idx"),               // 答錯的選項索引（用於顯示紅色）
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbconv_bookId_userId_idx").on(table.bookId, table.userId),
  index("sbconv_chapterId_idx").on(table.chapterId),
  index("sbconv_userId_idx").on(table.userId),
]);
export type SmartBookConversation = typeof smartBookConversations.$inferSelect;
export type InsertSmartBookConversation = typeof smartBookConversations.$inferInsert;

// 書本學習進度表
export const smartBookProgress = mysqlTable("smart_book_progress", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  userId: int("user_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  progressPercent: int("progress_percent").default(0).notNull(),
  lastPage: int("last_page"),
  completedAt: timestamp("completed_at", { mode: 'string' }),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sbp_bookId_userId_idx").on(table.bookId, table.userId),
  index("sbp_userId_idx").on(table.userId),
]);
export type SmartBookProgress = typeof smartBookProgress.$inferSelect;
export type InsertSmartBookProgress = typeof smartBookProgress.$inferInsert;

// 書本章節常見 Q&A 表（AI 自動生成）
export const smartBookChapterQA = mysqlTable("smart_book_chapter_qa", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  sortOrder: int("sort_order").default(0).notNull(),
  /** 老師標記為推薦問題（適合作為首頁預設問題）：1=推薦, 0=一般 */
  isRecommended: tinyint("is_recommended").default(0).notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbqa_bookId_chapterId_idx").on(table.bookId, table.chapterId),
  index("sbqa_isRecommended_idx").on(table.isRecommended),
]);
export type SmartBookChapterQA = typeof smartBookChapterQA.$inferSelect;
export type InsertSmartBookChapterQA = typeof smartBookChapterQA.$inferInsert;

// ============================
// 書本互動學習系統（2026-03-21）
// ============================

// 書本專屬點數表（每本書獨立點數，不可跨書使用）
export const smartBookCredits = mysqlTable("smart_book_credits", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  userId: int("user_id").notNull(),
  balance: int("balance").default(0).notNull(), // 目前餘額
  totalEarned: int("total_earned").default(0).notNull(), // 累計獲得
  totalSpent: int("total_spent").default(0).notNull(), // 累計消費
  dailyBalance: int("daily_balance").default(0).notNull(), // 每日點數（每天歸零）
  dailyResetAt: varchar("daily_reset_at", { length: 20 }), // 最後歸零日期 (YYYY-MM-DD)
  balanceExpiresAt: timestamp("balance_expires_at", { mode: 'string' }), // 書本贈點到期時間（null = 永久有效）
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sbc_bookId_userId_idx").on(table.bookId, table.userId),
  index("sbc_userId_idx").on(table.userId),
]);
export type SmartBookCredit = typeof smartBookCredits.$inferSelect;
export type InsertSmartBookCredit = typeof smartBookCredits.$inferInsert;

// 書本點數交易記錄表
export const smartBookCreditTransactions = mysqlTable("smart_book_credit_transactions", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  userId: int("user_id").notNull(),
  amount: int("amount").notNull(), // 正數=獲得，負數=消費
  type: mysqlEnum("type", [
    'purchase_verify',    // 購書驗證成功贈點
    'chapter_verify',     // 章節驗證成功贈點
    'challenge_reward',   // 挑戰考題全對獎勵
    'ask_question',       // 提問扣點
    'admin_grant',        // 管理員手動贈點
    'chapter_complete',   // 章節完成小測驗獎勵
    'first_unlock',       // 首次解鎖書本贈點
  ]).notNull(),
  description: varchar("description", { length: 300 }),
  balanceAfter: int("balance_after").notNull(), // 交易後餘額
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbct_bookId_userId_idx").on(table.bookId, table.userId),
  index("sbct_userId_idx").on(table.userId),
  index("sbct_type_idx").on(table.type),
]);
export type SmartBookCreditTransaction = typeof smartBookCreditTransactions.$inferSelect;

// 書本設定表（每本書的點數設定、挑戰考題設定）
export const smartBookSettings = mysqlTable("smart_book_settings", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull().unique(),
  // 點數設定
  initialCredits: int("initial_credits").default(30).notNull(), // 購書驗證後贈送點數
  verifyBonusCredits: int("verify_bonus_credits").default(1).notNull(), // 每次驗證成功額外贈點
  questionCost: int("question_cost").default(1).notNull(), // 每次提問扣點
  // 挑戰考題設定
  challengeEnabled: tinyint("challenge_enabled").default(1).notNull(),
  challengeQuestionCount: int("challenge_question_count").default(5).notNull(), // 挑戰題數
  challengeRewardCredits: int("challenge_reward_credits").default(3).notNull(), // 全對獎勵點數
  // 首次解鎖贈點設定
  unlockCredits: int("unlock_credits").default(null), // null = 沖用全域預設，數字 = 覆蓋設定
  unlockValidDays: int("unlock_valid_days").default(null), // null = 永久有效，數字 = 有效天數
  // 章節切換驗證設定
  chapterVerifyEnabled: tinyint("chapter_verify_enabled").default(1).notNull(),
  // 申論題功能開關（0=關閉，1=開啟）
  essayEnabled: tinyint("essay_enabled").default(0).notNull(),
  // 智能練題功能開關（0=關閉，1=開啟）
  quizEnabled: tinyint("quiz_enabled").default(0).notNull(),
  // 智能練題子頁簽開關（0=關閉，1=開啟）
  practiceBookEnabled: tinyint("practice_book_enabled").default(0).notNull(),   // 書本練題
  practiceMockEnabled: tinyint("practice_mock_enabled").default(0).notNull(),   // 模擬考
  practiceWrongbookEnabled: tinyint("practice_wrongbook_enabled").default(0).notNull(), // 错題本
  practiceLinkedExamEnabled: tinyint("practice_linked_exam_enabled").default(0).notNull(), // 考古題練習
  // 智能筆記子功能開關（0=關閉，1=開啟）
  noteAskTeacherEnabled: tinyint("note_ask_teacher_enabled").default(0).notNull(), // 還是想問老師
  // PDF 遮答案功能開關（0=關閉，1=開啟）
  enableAnswerMask: tinyint("enable_answer_mask").default(0).notNull(),
  // 整理整章重點按鈕開關（0=關閉，1=開啟）
  enableChapterSummaryBtn: tinyint("enable_chapter_summary_btn").default(0).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sbs_bookId_idx").on(table.bookId),
]);
export type SmartBookSetting = typeof smartBookSettings.$inferSelect;
export type InsertSmartBookSetting = typeof smartBookSettings.$inferInsert;

// 後台備課互動QA表（老師預先設計，學生用按鈕學習）
export const smartBookUnitQA = mysqlTable("smart_book_unit_qa", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id"), // 所屬章節（可為 null 表示全書）
  // 題目類型
  qaType: mysqlEnum("qa_type", [
    'case_study',   // 案例學習（顯示頁碼+案例名稱，隱藏內容）
    'question',     // 問答題（有選項按鈕）
    'notice',       // 提示說明（純文字，無選項）
  ]).default('question').notNull(),
  // 顯示內容
  pageRef: int("page_ref"), // 參考頁碼（例如：請翻到第 35 頁）
  caseLabel: varchar("case_label", { length: 200 }), // 案例標籤（例如：案例一）
  displayText: text("display_text").notNull(), // 顯示給學生的文字（可含省略）
  // 問題與選項（qaType='question' 時使用）
  questionText: text("question_text"), // 問題文字
  options: json("options"), // 選項陣列 [{label:'A', text:'...', isCorrect:false}]
  correctAnswer: varchar("correct_answer", { length: 10 }), // 正確答案標籤（A/B/C/D）
  explanation: text("explanation"), // 答案解析
  // 排序與狀態
  sortOrder: int("sort_order").default(0).notNull(),
  isActive: tinyint("is_active").default(1).notNull(),
  createdBy: int("created_by"),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sbuqa_bookId_idx").on(table.bookId),
  index("sbuqa_chapterId_idx").on(table.chapterId),
  index("sbuqa_bookId_chapterId_idx").on(table.bookId, table.chapterId),
]);
export type SmartBookUnitQA = typeof smartBookUnitQA.$inferSelect;
export type InsertSmartBookUnitQA = typeof smartBookUnitQA.$inferInsert;

// 學生互動QA作答記錄表
export const smartBookUnitQAAnswers = mysqlTable("smart_book_unit_qa_answers", {
  id: int("id").autoincrement().primaryKey(),
  qaId: int("qa_id").notNull(), // 關聯 smart_book_unit_qa
  bookId: int("book_id").notNull(),
  userId: int("user_id").notNull(),
  selectedAnswer: varchar("selected_answer", { length: 10 }), // 學生選的答案
  isCorrect: tinyint("is_correct"), // 是否正確
  answeredAt: timestamp("answered_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbuqaa_qaId_userId_idx").on(table.qaId, table.userId),
  index("sbuqaa_bookId_userId_idx").on(table.bookId, table.userId),
]);
export type SmartBookUnitQAAnswer = typeof smartBookUnitQAAnswers.$inferSelect;

// 學習計時記錄表（用於超時提醒）
export const smartBookLearningSessions = mysqlTable("smart_book_learning_sessions", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  userId: int("user_id").notNull(),
  startedAt: timestamp("started_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  lastActiveAt: timestamp("last_active_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  endedAt: timestamp("ended_at", { mode: 'string' }),
  totalMinutes: int("total_minutes").default(0).notNull(), // 累計學習分鐘
  reminderSentAt: timestamp("reminder_sent_at", { mode: 'string' }), // 最後一次提醒時間
},
(table) => [
  index("sbls_bookId_userId_idx").on(table.bookId, table.userId),
  index("sbls_userId_idx").on(table.userId),
]);
export type SmartBookLearningSession = typeof smartBookLearningSessions.$inferSelect;

export const smartBookReadingEvents = mysqlTable("smart_book_reading_events", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  userId: int("user_id").notNull(),
  contentType: mysqlEnum("content_type", ['book', 'handout']).default('book').notNull(),
  eventType: mysqlEnum("event_type", ['open', 'page_view']).notNull(),
  pageNumber: int("page_number"),
  durationSeconds: int("duration_seconds").default(0).notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbre_book_user_time_idx").on(table.bookId, table.userId, table.createdAt),
  index("sbre_book_page_idx").on(table.bookId, table.pageNumber),
  index("sbre_event_time_idx").on(table.eventType, table.createdAt),
  index("sbre_content_time_idx").on(table.contentType, table.createdAt),
]);
export type SmartBookReadingEvent = typeof smartBookReadingEvents.$inferSelect;
export type InsertSmartBookReadingEvent = typeof smartBookReadingEvents.$inferInsert;

// 每日章節切換驗證記錄表
export const smartBookChapterDailyVerifications = mysqlTable("smart_book_chapter_daily_verifications", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  userId: int("user_id").notNull(),
  verifiedDate: varchar("verified_date", { length: 10 }).notNull(), // YYYY-MM-DD，每日第一次切換才需驗證
  verifiedAt: timestamp("verified_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbcdv_bookId_userId_date_idx").on(table.bookId, table.userId, table.verifiedDate),
  index("sbcdv_chapterId_userId_date_idx").on(table.chapterId, table.userId, table.verifiedDate),
]);
export type SmartBookChapterDailyVerification = typeof smartBookChapterDailyVerifications.$inferSelect;

// ============================
// 章節學習完成記錄（2026-03-21）
// ============================

// 章節完成摘要表（儲存 AI 生成的摘要，供複習模式使用）
export const smartBookChapterCompletions = mysqlTable("smart_book_chapter_completions", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  userId: int("user_id").notNull(),
  summary: text("summary").notNull(), // AI 生成的章節學習摘要
  keyPoints: text("key_points"), // JSON 格式的重點列表
  completedAt: timestamp("completed_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  creditsEarned: int("credits_earned").default(0).notNull(), // 完成章節獲得的積分
  quizScore: int("quiz_score"), // 小測驗得分（0-3，null 表示跳過）
  quizCompleted: tinyint("quiz_completed").default(0).notNull(), // 是否完成小測驗
},
(table) => [
  index("sbcc_bookId_userId_idx").on(table.bookId, table.userId),
  index("sbcc_chapterId_userId_idx").on(table.chapterId, table.userId),
]);
export type SmartBookChapterCompletion = typeof smartBookChapterCompletions.$inferSelect;
export type InsertSmartBookChapterCompletion = typeof smartBookChapterCompletions.$inferInsert;

// 章節小測驗記錄表
export const smartBookChapterQuizzes = mysqlTable("smart_book_chapter_quizzes", {
  id: int("id").autoincrement().primaryKey(),
  completionId: int("completion_id").notNull(), // 關聯到 smartBookChapterCompletions
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  userId: int("user_id").notNull(),
  questions: text("questions").notNull(), // JSON 格式的題目列表
  answers: text("answers"), // JSON 格式的學生答案
  score: int("score").default(0).notNull(), // 答對題數
  totalQuestions: int("total_questions").default(3).notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbcq_userId_chapterId_idx").on(table.userId, table.chapterId),
]);
export type SmartBookChapterQuiz = typeof smartBookChapterQuizzes.$inferSelect;
export type InsertSmartBookChapterQuiz = typeof smartBookChapterQuizzes.$inferInsert;

// 收藏訊息表（學生收藏 AI 回覆並加筆記）
export const smartBookSavedMessages = mysqlTable("smart_book_saved_messages", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id"),                   // 可為 null（考古題筆記不屬於任何書本）
  chapterId: int("chapter_id"),              // 可為 null（不屬於特定章節）
  userId: int("user_id").notNull(),
  title: varchar("title", { length: 255 }),  // 筆記標題（可自訂，預設取問題前 30 字）
  question: text("question"),               // 原始問題（方便搜尋）
  content: text("content").notNull(),       // 收藏的 AI 回覆內容
  highlights: text("highlights"),            // 螢光筆標記 JSON：[{ start, end, color }]
  note: text("note"),                        // 學生自己打的筆記
  noteImages: text("note_images"),             // 截圖 URL 陣列 JSON（存 S3 URL）
  drawingItems: longtext("drawing_items"),        // 繪圖板向量資料 JSON（DrawItem[]）
  subjectName: varchar("subject_name", { length: 100 }), // 科目名稱（方便顯示）
  folderName: varchar("folder_name", { length: 100 }),   // 自訂資料夾名稱
  aiSource: varchar("ai_source", { length: 50 }),        // 貼回筆記的 AI 來源：chatgpt | google_ai | perplexity | other | null
  pdfPage: int("pdf_page"),                               // 儲存筆記時的 PDF 頁碼
  groupId: varchar("group_id", { length: 64 }),            // 群組 ID（同一次貼回操作的所有筆記共用）
  groupName: varchar("group_name", { length: 200 }),       // 群組顯示名稱（如「第13頁 2026/6/19」）
  noteType: varchar("note_type", { length: 20 }),          // 筆記類型：ai_answer | compare（比較分析）
  questionText: text("question_text"),                    // 比較分析的題目文字
  standardAnswer: varchar("standard_answer", { length: 50 }), // 比較分析的標準答案（選擇題選項或申論題）
  compareResult: text("compare_result"),                  // 比較分析結果（Markdown）
  examTag: varchar("exam_tag", { length: 100 }),             // 考古題分類標籤（如「台大115年」、「115年會計」）
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbsm_userId_bookId_idx").on(table.userId, table.bookId),
  index("sbsm_userId_chapterId_idx").on(table.userId, table.chapterId),
]);
export type SmartBookSavedMessage = typeof smartBookSavedMessages.$inferSelect;
export type InsertSmartBookSavedMessage = typeof smartBookSavedMessages.$inferInsert;

// ===== 引導式學習備課系統 =====
// 知識點表（管理員備課用）
export const lessonPoints = mysqlTable("lesson_points", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  sortOrder: int("sort_order").default(0).notNull(), // 排序順序
  explanation: text("explanation").notNull(),          // 家教口吻講解文字
  question: text("question").notNull(),                // 引導式提問
  options: json("options").notNull(),                  // 選項陣列 ["選A", "選B", "選C"]（不包含「不太懂」）
  correctIndex: int("correct_index").notNull(),        // 正確答案索引（0-based）
  hint: text("hint"),                                   // 提示文字（答錯或點「不太懂」時顯示，不直接給答案）
  imageUrl: varchar("image_url", { length: 1000 }),    // 圖片 URL（選填）
  imageHint: varchar("image_hint", { length: 500 }),   // 圖片說明提示（選填）
  needsImage: tinyint("needs_image").default(0),       // AI 偵測到需要圖片（1=是）
  questionType: varchar("question_type", { length: 10 }).default("zh"),  // 題型：'zh'=英文單字選中文，'en'=中文句選英文
  exampleSentence: text("example_sentence"),               // 英文例句（答完後顯示）
  exampleTranslation: text("example_translation"),         // 例句中文翻譯（選填）
  wordPartOfSpeech: varchar("word_part_of_speech", { length: 20 }), // 詞性：n./v./adj. 等（英文書本用）
  isEnabled: tinyint("is_enabled").default(1).notNull(), // 是否開啟（1=開啟，0=關閉）—後台關閉後前台不顯示
  isPublished: tinyint("is_published").default(0).notNull(), // 是否發布給學生
  publishedAt: timestamp("published_at", { mode: 'string' }), // 最後發布時間（UTC，前端轉換為台灣時區顯示）
  sourcePage: int("source_page"),                                // 知識點來源 PDF 頁碼（選填）
  // 預生成腳本欄位（後台一鍵生成，學習時直接讀取，不再即時呼叫 AI）
  scriptIntro: text("script_intro"),                       // 引導翻書開場白（純粹引導翻書 + 提出問題，不提上一題）
  scriptIntroAfterCorrect: text("script_intro_after_correct"), // 答對後進入下一知識點的過渡語（含鼓勵 + 引導翻書）
  scriptCorrect: text("script_correct"),                     // 學生答對時的即時鼓勵語（答對當下顯示）
  scriptWrong: text("script_wrong"),                         // 學生答錯時的提示引導（引導再試，不直接給答案）
  scriptStatus: varchar("script_status", { length: 20 }).default("none"), // none / generating / done
  scriptGeneratedAt: timestamp("script_generated_at", { mode: 'string' }), // 腳本生成時間
  // AI 智能課堂選擇題（預生成，格式：{question, options:[{label,text,explanation}], correctAnswer}）
  classroomQuiz: json("classroom_quiz"),
  classroomQuizGeneratedAt: timestamp("classroom_quiz_generated_at", { mode: 'string' }),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("lp_bookId_chapterId_idx").on(table.bookId, table.chapterId),
  index("lp_chapterId_sortOrder_idx").on(table.chapterId, table.sortOrder),
]);
export type LessonPoint = typeof lessonPoints.$inferSelect;
export type InsertLessonPoint = typeof lessonPoints.$inferInsert;

// 學生知識點學習進度表
export const lessonProgress = mysqlTable("lesson_progress", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  lessonPointId: int("lesson_point_id").notNull(), // 哪個知識點
  completed: tinyint("completed").default(0).notNull(), // 是否完成（答對）
  attempts: int("attempts").default(0).notNull(),        // 嘗試次數
  completedAt: timestamp("completed_at", { mode: 'string' }), // 完成時間
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("lprog_userId_chapterId_idx").on(table.userId, table.chapterId),
  index("lprog_userId_lessonPointId_idx").on(table.userId, table.lessonPointId),
]);
export type LessonProgress = typeof lessonProgress.$inferSelect;
export type InsertLessonProgress = typeof lessonProgress.$inferInsert;

// ===== 引導式學習複習題庫（2026-03-22）=====
// 每本書每章節的 AI 生成複習題庫（去重，最多累積 100+ 題後改從題庫隨機出題）
export const smartBookReviewQuestions = mysqlTable("smart_book_review_questions", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  question: text("question").notNull(),              // 題目
  options: json("options").notNull(),                // 選項陣列 ["A...", "B...", "C...", "D..."]
  correctIndex: int("correct_index").notNull(),      // 正確答案索引（0-based）
  hint: text("hint"),                                // 解析提示
  difficulty: mysqlEnum("difficulty", ['easy', 'medium', 'hard']).default('medium'), // 難度：簡單/中度/困難
  quizMode: mysqlEnum("quiz_mode", ['variation', 'option_swap']).default('variation'), // 出題模式：變化題/換選項
  isHidden: tinyint("is_hidden").default(0), // 是否隱藏（不顯示給學生） 0=顯示 1=隱藏
  sourceInfo: varchar("source_info", { length: 255 }), // 來源註記（如：參考書第 X 題的變化題）
  contentHash: varchar("content_hash", { length: 64 }).notNull(), // SHA256 去重 hash（question + options）
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbrq_bookId_chapterId_idx").on(table.bookId, table.chapterId),
  index("sbrq_contentHash_idx").on(table.contentHash),
  index("sbrq_difficulty_idx").on(table.difficulty),
  index("sbrq_quizMode_idx").on(table.quizMode),
]);
export type SmartBookReviewQuestion = typeof smartBookReviewQuestions.$inferSelect;
export type InsertSmartBookReviewQuestion = typeof smartBookReviewQuestions.$inferInsert;

// ===== 智能書本測驗模組 =====
// 錯題本：記錄學生答錯的題目
export const smartBookWrongAnswers = mysqlTable("smart_book_wrong_answers", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  questionId: int("question_id").notNull(), // 關聯到 smart_book_review_questions
  question: text("question").notNull(),     // 冗餘儲存題目（防題目被刪）
  options: json("options").notNull(),       // 選項
  correctIndex: int("correct_index").notNull(), // 正確答案
  userAnswer: int("user_answer").notNull(),     // 學生答案
  hint: text("hint"),                           // 解析
  isLearned: tinyint("is_learned").default(0).notNull(), // 是否已學會
  learnedAt: timestamp("learned_at", { mode: 'string' }),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbwa_userId_bookId_idx").on(table.userId, table.bookId),
  index("sbwa_userId_isLearned_idx").on(table.userId, table.isLearned),
]);
export type SmartBookWrongAnswer = typeof smartBookWrongAnswers.$inferSelect;
export type InsertSmartBookWrongAnswer = typeof smartBookWrongAnswers.$inferInsert;

// 測驗記錄：每次測驗的整體記錄
export const smartBookQuizSessions = mysqlTable("smart_book_quiz_sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id"), // null = 模擬考試（跨章節）
  mode: mysqlEnum("mode", ['chapter', 'mock']).default('chapter').notNull(),
  totalQuestions: int("total_questions").notNull(),
  correctCount: int("correct_count").default(0).notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbqs_userId_bookId_idx").on(table.userId, table.bookId),
]);
export type SmartBookQuizSession = typeof smartBookQuizSessions.$inferSelect;
export type InsertSmartBookQuizSession = typeof smartBookQuizSessions.$inferInsert;

// 題目出現次數記錄：記錄每個學生每道題被抽到幾次（用於控制重複上限）
export const smartBookQuestionShown = mysqlTable("smart_book_question_shown", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  questionId: int("question_id").notNull(), // 關聯到 smart_book_review_questions
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  shownCount: int("shown_count").default(0).notNull(), // 被抽到的次數
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbqsh_userId_questionId_idx").on(table.userId, table.questionId),
  index("sbqsh_userId_chapterId_idx").on(table.userId, table.chapterId),
]);
export type SmartBookQuestionShown = typeof smartBookQuestionShown.$inferSelect;
export type InsertSmartBookQuestionShown = typeof smartBookQuestionShown.$inferInsert;

// QA 查看記錄：記錄每個學生已查看過哪些 QA 答案（用於一次性扣點）
export const smartBookQAViewed = mysqlTable("smart_book_qa_viewed", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  qaId: int("qa_id").notNull(),   // 關聯到 smart_book_chapter_qa
  bookId: int("book_id").notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbqav_userId_qaId_idx").on(table.userId, table.qaId),
  index("sbqav_userId_bookId_idx").on(table.userId, table.bookId),
]);
export type SmartBookQAViewed = typeof smartBookQAViewed.$inferSelect;
export type InsertSmartBookQAViewed = typeof smartBookQAViewed.$inferInsert;

// 使用者偏好設定（如側欄排序）
export const userPreferences = mysqlTable("user_preferences", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull().unique(),
  sidebarOrder: text("sidebar_order"), // JSON 字串，儲存側欄選單路徑順序陣列
  sidebarHidden: text("sidebar_hidden"), // JSON 字串，儲存被隱藏的側欄選單路徑陣列
  updatedAt: bigint("updated_at", { mode: "number" }),
});
export type UserPreferences = typeof userPreferences.$inferSelect;
export type InsertUserPreferences = typeof userPreferences.$inferInsert;

// =============================================
// 智能函授（影音課程）
// =============================================

// 函授課程（一個課程對應多個單元）
export const videoCorses = mysqlTable("video_courses", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  coverImage: text("cover_image"),
  subjectId: int("subject_id"), // 類科 ID（null = 全科目通用）
  smartBookId: int("smart_book_id"), // 關聯書本 ID（null = 未指定書本）
  sortOrder: int("sort_order").default(0).notNull(),
  isPublished: tinyint("is_published").default(0).notNull(), // 0=草稿, 1=發布
  teacherName: varchar("teacher_name", { length: 100 }), // 授課老師姓名
  teacherBio: text("teacher_bio"), // 老師介紹（學歷、經歷等）
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});
export type VideoCourse = typeof videoCorses.$inferSelect;
export type InsertVideoCourse = typeof videoCorses.$inferInsert;

// 函授單元（一個課程下的影音單元）
export const videoUnits = mysqlTable("video_units", {
  id: int("id").autoincrement().primaryKey(),
  courseId: int("course_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),         // 單元標題（AI 自動生成，可手動編輯）
  videoUrl: text("video_url"),                                 // YouTube 或其他影片連結
  videoStartSec: int("video_start_sec").default(0).notNull(), // 影片開始秒數（用於切割完整課程影片）
  videoEndSec: int("video_end_sec").default(0).notNull(),     // 影片結束秒數（0 = 到結尾）
  description: text("description"),                           // 段落描述（來自 segments.json 的 reason）
  srtContent: mediumtext("srt_content"),                      // 原始 SRT 字幕內容
  correctedSrt: mediumtext("corrected_srt"),                  // AI 校正後的字幕
  aiStatus: varchar("ai_status", { length: 50 }).default("pending"), // pending/processing/done/error
  subtitlesEnabled: tinyint("subtitles_enabled").default(1).notNull(), // 1=顯示字幕, 0=隱藏字幕
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});
export type VideoUnit = typeof videoUnits.$inferSelect;
export type InsertVideoUnit = typeof videoUnits.$inferInsert;

// 函授知識點（從字幕 AI 切割出的知識點，含時間戳記）
export const videoKnowledgePoints = mysqlTable("video_knowledge_points", {
  id: int("id").autoincrement().primaryKey(),
  unitId: int("unit_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),  // 知識點標題
  summary: text("summary"),                             // 知識點摘要
  startSec: int("start_sec").default(0).notNull(),      // 開始秒數
  endSec: int("end_sec").default(0).notNull(),          // 結束秒數
  sortOrder: int("sort_order").default(0).notNull(),
},
(table) => [
  index("vkp_unitId_idx").on(table.unitId),
]);
export type VideoKnowledgePoint = typeof videoKnowledgePoints.$inferSelect;
export type InsertVideoKnowledgePoint = typeof videoKnowledgePoints.$inferInsert;

// 函授學習進度
export const videoProgress = mysqlTable("video_progress", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  unitId: int("unit_id").notNull(),
  lastPositionSec: int("last_position_sec").default(0).notNull(), // 上次播放位置
  completedPointIds: text("completed_point_ids"),                  // JSON 陣列，已完成的知識點 ID
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("vp_userId_unitId_idx").on(table.userId, table.unitId),
]);
export type VideoProgress = typeof videoProgress.$inferSelect;
export type InsertVideoProgress = typeof videoProgress.$inferInsert;

// ==================== 收藏問答 ====================
export const savedQa = mysqlTable("saved_qa", {
  id: int().autoincrement().notNull(),
  userId: int("user_id").notNull(),
  unitId: int("unit_id").notNull(),          // 影片單元 ID
  unitTitle: varchar("unit_title", { length: 255 }), // 單元標題（冗餘存方便顯示）
  videoTimeSec: int("video_time_sec").notNull(), // 影片時間點（秒）
  questionText: text("question_text").notNull(),
  aiAnswer: text("ai_answer").notNull(),
  screenshotUrl: mediumtext("screenshot_url"), // 截圖 URL 或 base64 dataUrl（如有）
  notes: text("notes"), // 補充文字筆記
  extraImages: text("extra_images"), // 補充圖片 URL（JSON array）
  highlights: text("highlights"), // 螢光筆標記（JSON array）
  followUpQa: text("follow_up_qa"), // 繼續追問的問答記錄（JSON array）
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("saved_qa_userId_idx").on(table.userId),
  index("saved_qa_unitId_idx").on(table.unitId),
]);

// ==================== 影片單元考題 ====================
export const videoUnitQuestions = mysqlTable("video_unit_questions", {
  id: int("id").autoincrement().primaryKey(),
  unitId: int("unit_id").notNull(),                              // 所屬影片單元
  unitTitle: varchar("unit_title", { length: 255 }),             // 單元標題（冗餘，方便顯示）
  questionType: varchar("question_type", { length: 20 }).default("choice").notNull(), // choice/essay
  questionText: text("question_text").notNull(),                 // 題目內容
  optionA: text("option_a"),                                     // 選擇題選項（簡答題為 null）
  optionB: text("option_b"),
  optionC: text("option_c"),
  optionD: text("option_d"),
  correctAnswer: varchar("correct_answer", { length: 10 }),      // A/B/C/D（簡答題為 null）
  referenceAnswer: text("reference_answer"),                     // 簡答題參考答案
  explanation: text("explanation"),                              // 解析
  difficulty: varchar("difficulty", { length: 20 }).default("medium").notNull(), // easy/medium/hard
  status: varchar("status", { length: 20 }).default("approved").notNull(),       // approved/pending/rejected
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("vuq_unitId_idx").on(table.unitId),
]);
export type VideoUnitQuestion = typeof videoUnitQuestions.$inferSelect;
export type InsertVideoUnitQuestion = typeof videoUnitQuestions.$inferInsert;

export const materialReadingProgress = mysqlTable("material_reading_progress", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  materialId: int("material_id").notNull(),
  lastPage: int("last_page").default(1).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("mrp_userId_idx").on(table.userId),
  index("mrp_materialId_idx").on(table.materialId),
  index("mrp_unique_user_material").on(table.userId, table.materialId),
]);
export type MaterialReadingProgress = typeof materialReadingProgress.$inferSelect;
export type InsertMaterialReadingProgress = typeof materialReadingProgress.$inferInsert;

// 學習資料題目作答歷史（記錄學生在 LearningMaterialView 中的作答狀態）
export const materialQuestionAttempts = mysqlTable("material_question_attempts", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  materialId: int("material_id").notNull(),       // 關聯 learning_materials.id
  questionIndex: int("question_index").notNull(), // 題目序號（1-based）
  questionType: varchar("question_type", { length: 20 }).notNull(), // choice / short_answer / drawing
  selectedAnswer: varchar("selected_answer", { length: 10 }), // 選擇題：A/B/C/D
  shortAnswer: text("short_answer"),              // 簡答題：文字答案
  isCorrect: tinyint("is_correct"),               // 選擇題：0=錯 1=對 null=未判斷
  submitted: tinyint("submitted").default(1).notNull(), // 是否已送出
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("mqa_userId_idx").on(table.userId),
  index("mqa_materialId_idx").on(table.materialId),
  index("mqa_unique_user_material_question").on(table.userId, table.materialId, table.questionIndex),
]);
export type MaterialQuestionAttempt = typeof materialQuestionAttempts.$inferSelect;
export type InsertMaterialQuestionAttempt = typeof materialQuestionAttempts.$inferInsert;

// ===========================
// IP 對應 Ollama 區域端點表
// 根據使用者 IP 自動選擇對應的本地 Ollama 伺服器
// ===========================
export const ollamaRegions = mysqlTable("ollama_regions", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),           // 區域名稱，如「台北」「台中」「高雄」
  description: varchar("description", { length: 255 }),       // 備註說明
  ollamaEndpoint: varchar("ollama_endpoint", { length: 500 }).notNull(), // Ollama 端點 URL，如 http://192.168.1.100:11434
  ollamaModel: varchar("ollama_model", { length: 100 }).default("gemma4:e4b"), // 使用的模型名稱
  isEnabled: tinyint("is_enabled").default(1).notNull(),      // 是否啟用
  priority: int("priority").default(100).notNull(),           // 優先順序（數字越小越優先）
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("ollama_regions_enabled_idx").on(table.isEnabled),
]);
// 別名 export，讓 router 可以用 camelCase 欄位名稱存取
// 注意：實際欄位名稱 name/is_enabled/priority/ip_cidr 已在上方定義
export type OllamaRegion = typeof ollamaRegions.$inferSelect;
export type InsertOllamaRegion = typeof ollamaRegions.$inferInsert;

// IP 範圍規則表（每個區域可有多個 IP 範圍）
export const ollamaRegionIpRules = mysqlTable("ollama_region_ip_rules", {
  id: int("id").autoincrement().primaryKey(),
  regionId: int("region_id").notNull(),                       // 關聯 ollama_regions.id
  ipCidr: varchar("ip_cidr", { length: 50 }).notNull(),       // CIDR 格式，如 192.168.1.0/24 或單一 IP 140.112.0.0/16
  description: varchar("description", { length: 255 }),       // 備註，如「台大校園網路」
  isEnabled: tinyint("is_enabled").default(1).notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("ollama_ip_rules_regionId_idx").on(table.regionId),
  index("ollama_ip_rules_enabled_idx").on(table.isEnabled),
]);
export type OllamaRegionIpRule = typeof ollamaRegionIpRules.$inferSelect;
export type InsertOllamaRegionIpRule = typeof ollamaRegionIpRules.$inferInsert;

// 知識庫學習主題進度表（記錄學生已學過的主題）
export const knowledgeLearningTopics = mysqlTable("knowledge_learning_topics", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  categoryId: int("category_id").notNull(),
  topic: varchar("topic", { length: 500 }).notNull(),
  learnedAt: timestamp("learned_at", { mode: 'string' }).default('CURRENT_TIMESTAMP').notNull(),
},
(table) => [
  index("klt_userId_categoryId_idx").on(table.userId, table.categoryId),
  index("klt_userId_topic_idx").on(table.userId, table.topic),
]);
export type KnowledgeLearningTopic = typeof knowledgeLearningTopics.$inferSelect;
export type InsertKnowledgeLearningTopic = typeof knowledgeLearningTopics.$inferInsert;

// =============================================
// 考古題專區
// =============================================

// 考古題集（一本書可有多份考古題集）
export const examSets = mysqlTable("exam_sets", {
  id: int("id").autoincrement().primaryKey(),
  smartBookId: int("smart_book_id"),                    // 關聯 smart_books.id（可為 null，表示未關聯）
  title: varchar("title", { length: 255 }).notNull(),  // 例如「歷年考古題」「112年考題」
  description: text("description"),
  pdfUrl: text("pdf_url"),                             // 原始 PDF 檔案 URL
  pdfKey: varchar("pdf_key", { length: 500 }),         // S3 key
  yearRange: varchar("year_range", { length: 50 }),    // 例如「108-113年」
  isPublished: tinyint("is_published").default(0).notNull(), // 0=草稿, 1=發布
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("es_smartBookId_idx").on(table.smartBookId),
  index("es_isPublished_idx").on(table.isPublished),
]);
export type ExamSet = typeof examSets.$inferSelect;
export type InsertExamSet = typeof examSets.$inferInsert;

// 考古題題目
export const examSetQuestions = mysqlTable("exam_set_questions", {
  id: int("id").autoincrement().primaryKey(),
  examSetId: int("exam_set_id").notNull(),             // 關聯 exam_sets.id
  questionNo: varchar("question_no", { length: 20 }),  // 題號，如「一」「二」「1」
  questionType: mysqlEnum("question_type", ["choice", "essay"]).default("essay").notNull(),
  questionText: longtext("question_text").notNull(),   // 題目文字
  options: json("options"),                              // 選擇題選項 [{"key":"A","text":"..."},...]
  sourceYear: varchar("source_year", { length: 20 }),  // 來源年份，如「112年」
  sourceExam: varchar("source_exam", { length: 100 }), // 來源考試，如「高考三級」
  hasAnswer: tinyint("has_answer").default(0).notNull(), // 是否有完整答案
  answerText: longtext("answer_text"),                 // 完整答案文字（選擇題為 A/B/C/D）
  referencePages: varchar("reference_pages", { length: 100 }), // 參考講義頁碼，如「第 3-5 頁」
  explanation: longtext("explanation"),                // 解析（AI 生成或手動輸入）
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("esq_examSetId_idx").on(table.examSetId),
  index("esq_questionType_idx").on(table.questionType),
]);
export type ExamSetQuestion = typeof examSetQuestions.$inferSelect;
export type InsertExamSetQuestion = typeof examSetQuestions.$inferInsert;

// 考古題子題（多小題，如 (A)(B)(C)）
export const examSetSubQuestions = mysqlTable("exam_set_sub_questions", {
  id: int("id").autoincrement().primaryKey(),
  questionId: int("question_id").notNull(),            // 關聯 exam_set_questions.id
  subNo: varchar("sub_no", { length: 10 }).notNull(),  // 子題編號，如「(A)」「(一)」「1.」
  questionText: longtext("question_text"),             // 子題題目（若與主題不同）
  answerText: longtext("answer_text"),                 // 子題答案
  points: int("points").default(0),                    // 子題分數
  sortOrder: int("sort_order").default(0).notNull(),
},
(table) => [
  index("essq_questionId_idx").on(table.questionId),
]);
export type ExamSetSubQuestion = typeof examSetSubQuestions.$inferSelect;
export type InsertExamSetSubQuestion = typeof examSetSubQuestions.$inferInsert;

// 考古題錯題本（學生答錯的題目）
export const examWrongBook = mysqlTable("exam_wrong_book", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  questionId: int("question_id").notNull(),            // 關聯 exam_set_questions.id
  examSetId: int("exam_set_id").notNull(),             // 關聯 exam_sets.id（冗餘，方便查詢）
  wrongCount: int("wrong_count").default(1).notNull(), // 答錯次數
  lastAnswer: longtext("last_answer"),                 // 最後一次的作答內容
  lastAnsweredAt: bigint("last_answered_at", { mode: "number" }).notNull(),
  isResolved: tinyint("is_resolved").default(0).notNull(), // 0=仍在錯題本, 1=已掌握
  resolvedAt: bigint("resolved_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("ewb_userId_idx").on(table.userId),
  index("ewb_questionId_idx").on(table.questionId),
  index("ewb_userId_questionId_idx").on(table.userId, table.questionId),
  index("ewb_isResolved_idx").on(table.isResolved),
]);
export type ExamWrongBook = typeof examWrongBook.$inferSelect;
export type InsertExamWrongBook = typeof examWrongBook.$inferInsert;

// 考古題筆記（學生對每道題的個人筆記）
export const examNotes = mysqlTable("exam_notes", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  questionId: int("question_id").notNull(),            // 關聯 exam_set_questions.id
  noteText: longtext("note_text").notNull(),           // 筆記內容（支援 Markdown）
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("en_userId_idx").on(table.userId),
  index("en_questionId_idx").on(table.questionId),
  index("en_userId_questionId_idx").on(table.userId, table.questionId),
]);
export type ExamNote = typeof examNotes.$inferSelect;
export type InsertExamNote = typeof examNotes.$inferInsert;

// ===== 網站檢核表回饋 =====
export const checklistSubmissions = mysqlTable("checklist_submissions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),                          // 提交者
  userName: varchar("user_name", { length: 100 }),           // 提交者姓名（快取）
  userRole: varchar("user_role", { length: 20 }),            // 提交者角色
  // 整體資訊
  testedModule: varchar("tested_module", { length: 50 }).notNull(), // 'ai_tutor' | 'smart_book' | 'both'
  overallRating: int("overall_rating"),                      // 整體評分 1-5
  overallComment: text("overall_comment"),                   // 整體意見
  // 各項目結果（JSON 格式）
  checklistItems: json("checklist_items").notNull(),         // [{id, category, item, status, note}]
  passCount: int("pass_count").default(0),                   // 通過項目數
  failCount: int("fail_count").default(0),                   // 失敗項目數
  naCount: int("na_count").default(0),                       // 不適用項目數
  // 狀態
  status: mysqlEnum("status", ['draft', 'submitted']).default('submitted').notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("cs_userId_idx").on(table.userId),
  index("cs_module_idx").on(table.testedModule),
  index("cs_status_idx").on(table.status),
  index("cs_createdAt_idx").on(table.createdAt),
]);
export type ChecklistSubmission = typeof checklistSubmissions.$inferSelect;
export type InsertChecklistSubmission = typeof checklistSubmissions.$inferInsert;

// =============================================
// AI 助教系統（Tutor System）
// =============================================

// 類科（Subject）：管理員手動建立，可從 examType 自動產生
export const tutorSubjects = mysqlTable("tutor_subjects", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),          // 類科名稱，如「資訊類」「行政類」
  description: text("description"),                           // 類科說明
  iconEmoji: varchar("icon_emoji", { length: 10 }).default("📚"), // 圖示 emoji
  sortOrder: int("sort_order").default(0).notNull(),
  isEnabled: tinyint("is_enabled").default(1).notNull(),      // 1=顯示, 0=隱藏
  subjectFocus: text("subject_focus"),                          // 專業類科（如「刑法」），設定後 AI 嚴格限制回答範圍
  showLinkedBooks: tinyint("show_linked_books").default(0).notNull(), // 1=公開關聯書名, 0=不公開
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("ts_isEnabled_idx").on(table.isEnabled),
  index("ts_sortOrder_idx").on(table.sortOrder),
]);
export type TutorSubject = typeof tutorSubjects.$inferSelect;
export type InsertTutorSubject = typeof tutorSubjects.$inferInsert;

// 類科與智能書本的關聯
export const tutorSubjectBooks = mysqlTable("tutor_subject_books", {
  id: int("id").autoincrement().primaryKey(),
  subjectId: int("subject_id").notNull(),                     // 關聯 tutor_subjects.id
  smartBookId: int("smart_book_id").notNull(),                // 關聯 smart_books.id
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("tsb_subjectId_idx").on(table.subjectId),
  index("tsb_smartBookId_idx").on(table.smartBookId),
]);
export type TutorSubjectBook = typeof tutorSubjectBooks.$inferSelect;
export type InsertTutorSubjectBook = typeof tutorSubjectBooks.$inferInsert;

// AI 助教對話 Session（每次進入書本聊天為一個 session）
export const tutorChatSessions = mysqlTable("tutor_chat_sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  subjectId: int("subject_id"),                               // 所屬類科
  smartBookId: int("smart_book_id").notNull(),                // 主要書本
  title: varchar("title", { length: 200 }),                   // 對話標題（第一個問題）
  messageCount: int("message_count").default(0).notNull(),
  folderId: int("folder_id"),                                   // 所屬資料夾
  isHiddenByUser: tinyint("is_hidden_by_user").default(0).notNull(), // 學生隱藏（soft delete），後台仍可查看
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("tcs_userId_idx").on(table.userId),
  index("tcs_smartBookId_idx").on(table.smartBookId),
  index("tcs_subjectId_idx").on(table.subjectId),
  index("tcs_createdAt_idx").on(table.createdAt),
  index("tcs_folderId_idx").on(table.folderId),
  index("tcs_isHiddenByUser_idx").on(table.isHiddenByUser),
]);
export type TutorChatSession = typeof tutorChatSessions.$inferSelect;
export type InsertTutorChatSession = typeof tutorChatSessions.$inferInsert;

// AI 助教對話訊息
export const tutorChatMessages = mysqlTable("tutor_chat_messages", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("session_id").notNull(),                     // 關聯 tutor_chat_sessions.id
  userId: int("user_id").notNull(),
  role: mysqlEnum("role", ["user", "assistant"]).notNull(),
  content: longtext("content").notNull(),                     // 訊息內容（Markdown）
  // 精準搜尋結果（AI 回答時附上的來源）
  sources: json("sources"),                                   // [{bookId, bookTitle, page, snippet, type: 'book'|'exam'}]
  imageUrls: json("image_urls"),                               // 使用者上傳的圖片 URL 陣列（最多 2 張）
  // 老師補充
  teacherNote: longtext("teacher_note"),                      // 老師補充文字
  teacherImages: json("teacher_images"),                      // 老師補充圖片 URL 陣列
  teacherNoteAt: bigint("teacher_note_at", { mode: "number" }),
  // AI 正確率標記
  aiAccuracy: mysqlEnum("ai_accuracy", ["correct", "incorrect", "partial"]),
  aiAccuracyNote: text("ai_accuracy_note"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("tcm_sessionId_idx").on(table.sessionId),
  index("tcm_userId_idx").on(table.userId),
  index("tcm_role_idx").on(table.role),
  index("tcm_createdAt_idx").on(table.createdAt),
]);
export type TutorChatMessage = typeof tutorChatMessages.$inferSelect;
export type InsertTutorChatMessage = typeof tutorChatMessages.$inferInsert;

// ==================== AI 助教：對話資料夾 ====================
export const tutorChatFolders = mysqlTable("tutor_chat_folders", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  color: varchar("color", { length: 20 }),
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("tcf_userId_idx").on(table.userId),
]);
export type TutorChatFolder = typeof tutorChatFolders.$inferSelect;
export type InsertTutorChatFolder = typeof tutorChatFolders.$inferInsert;

// ==================== AI 助教：對話標籤 ====================
export const tutorChatLabels = mysqlTable("tutor_chat_labels", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  name: varchar("name", { length: 50 }).notNull(),
  color: varchar("color", { length: 20 }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("tcl_userId_idx").on(table.userId),
]);
export type TutorChatLabel = typeof tutorChatLabels.$inferSelect;
export type InsertTutorChatLabel = typeof tutorChatLabels.$inferInsert;

// ==================== AI 助教：對話 session 與標籤關聯 ====================
export const tutorChatSessionLabels = mysqlTable("tutor_chat_session_labels", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("session_id").notNull(),
  labelId: int("label_id").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("tcsl_sessionId_idx").on(table.sessionId),
  index("tcsl_labelId_idx").on(table.labelId),
]);
export type TutorChatSessionLabel = typeof tutorChatSessionLabels.$inferSelect;

// ==================== AI 助教類科：關聯智能考題 ====================
// 類科與三種考題來源的多對多關聯表
// sourceType: real_exam=智能考題(aiQuestionSources), ai_exam=AI題庫(aiGeneratedExams), past_exam=歷屆考古題
export const smartBookCategoryExamSources = mysqlTable("smart_book_category_exam_sources", {
  id: int("id").autoincrement().primaryKey(),
  categoryId: int("category_id").notNull(),      // 對應 smartBookCategories.id
  sourceId: int("source_id").notNull(),           // 對應各考題來源的 id
  sourceType: mysqlEnum("source_type", ['real_exam', 'ai_exam', 'past_exam']).default('real_exam').notNull(), // real_exam=智能考題, ai_exam=AI題庫, past_exam=歷屆考古題
  sortOrder: int("sort_order").default(0).notNull(),
  createdBy: int("created_by"),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbces_categoryId_idx").on(table.categoryId),
  index("sbces_sourceId_idx").on(table.sourceId),
  index("sbces_categoryId_sourceId_idx").on(table.categoryId, table.sourceId),
]);
export type SmartBookCategoryExamSource = typeof smartBookCategoryExamSources.$inferSelect;
export type InsertSmartBookCategoryExamSource = typeof smartBookCategoryExamSources.$inferInsert;

// ==================== AI 助教類科：關聯考題來源 ====================
// 類科與三種考題來源的多對多關聯表
// sourceType: real_exam=智能考題(aiQuestionSources), ai_exam=AI題庫(aiGeneratedExams), past_exam=歷屆考古題(examSubjects)
export const tutorSubjectExamSources = mysqlTable("tutor_subject_exam_sources", {
  id: int("id").autoincrement().primaryKey(),
  subjectId: int("subject_id").notNull(),      // 對應 tutorSubjects.id
  sourceId: int("source_id").notNull(),         // 對應各考題來源的 id
  sourceType: mysqlEnum("source_type", ['exam_set', 'real_exam', 'ai_exam', 'past_exam']).default('real_exam').notNull(),
  sortOrder: int("sort_order").default(0).notNull(),
  createdBy: int("created_by"),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("tses_subjectId_idx").on(table.subjectId),
  index("tses_sourceId_idx").on(table.sourceId),
  index("tses_subjectId_sourceId_idx").on(table.subjectId, table.sourceId),
]);
export type TutorSubjectExamSource = typeof tutorSubjectExamSources.$inferSelect;
export type InsertTutorSubjectExamSource = typeof tutorSubjectExamSources.$inferInsert;

// ==================== 智能解題 × 考古題集 多對多關聯 ====================
// 一份智能解題可關聯多份考古題集，一份考古題集也可關聯多份智能解題
export const learningMaterialExamSets = mysqlTable("learning_material_exam_sets", {
  id: int("id").autoincrement().primaryKey(),
  materialId: int("material_id").notNull(),   // 關聯 learning_materials.id
  examSetId: int("exam_set_id").notNull(),     // 關聯 exam_sets.id
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("lmes_materialId_idx").on(table.materialId),
  index("lmes_examSetId_idx").on(table.examSetId),
  index("lmes_materialId_examSetId_idx").on(table.materialId, table.examSetId),
]);
export type LearningMaterialExamSet = typeof learningMaterialExamSets.$inferSelect;
export type InsertLearningMaterialExamSet = typeof learningMaterialExamSets.$inferInsert;

// ==================== 通用練習題錯題本 ====================
// 支援三種來源：exam_set=考古題集, real_exam=老師精選題, ai_exam=精選模擬題
export const practiceWrongBook = mysqlTable("practice_wrong_book", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  questionId: int("question_id").notNull(),     // 各來源的題目 ID
  sourceType: mysqlEnum("source_type", ['exam_set', 'real_exam', 'ai_exam']).notNull(), // 題目來源類型
  bookId: int("book_id"),                        // 關聯的書本 ID（方便查詢）
  questionText: text("question_text"),           // 題目內容快照（方便顯示）
  chapterName: varchar("chapter_name", { length: 255 }), // 章節名稱快照
  correctAnswer: varchar("correct_answer", { length: 50 }), // 正確答案
  userAnswer: varchar("user_answer", { length: 50 }),       // 最後一次作答
  wrongCount: int("wrong_count").default(1).notNull(),
  tags: json("tags"),                            // 學生自訂標籤 ['重要', '難題']
  note: text("note"),                            // 學生筆記
  options: json("options"),                        // 選項列表快照 [{label, text}]
  isResolved: tinyint("is_resolved").default(0).notNull(), // 0=仍在錯題本, 1=已掌握
  resolvedAt: bigint("resolved_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("pwb_userId_idx").on(table.userId),
  index("pwb_userId_sourceType_idx").on(table.userId, table.sourceType),
  index("pwb_userId_questionId_sourceType_idx").on(table.userId, table.questionId, table.sourceType),
]);
export type PracticeWrongBook = typeof practiceWrongBook.$inferSelect;
export type InsertPracticeWrongBook = typeof practiceWrongBook.$inferInsert;

// ============================
// AI 智能課堂 - 章節課堂內容快取
// ============================
export const aiClassroomLessons = mysqlTable("ai_classroom_lessons", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  /** 知識點講解內容（JSON 陣列）：[{ title, content, summary }] */
  knowledgePoints: json("knowledge_points").notNull(),
  /** 課堂開場白 */
  intro: text("intro"),
  /** 課堂總結 */
  lessonSummary: text("lesson_summary"),
  /** 生成狀態：pending=生成中, ready=已完成, failed=失敗 */
  status: varchar("status", { length: 20 }).default("pending").notNull(),
  /** 管理員是否手動編輯過 */
  isEdited: tinyint("is_edited").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("acl_bookId_idx").on(table.bookId),
  index("acl_chapterId_idx").on(table.chapterId),
  index("acl_bookId_chapterId_idx").on(table.bookId, table.chapterId),
]);
export type AiClassroomLesson = typeof aiClassroomLessons.$inferSelect;
export type InsertAiClassroomLesson = typeof aiClassroomLessons.$inferInsert;

// ============================
// AI 智能課堂 - 學生學習紀錄
// ============================
export const aiClassroomRecords = mysqlTable("ai_classroom_records", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  /** 總題數 */
  totalQuestions: int("total_questions").default(0).notNull(),
  /** 答對題數 */
  correctCount: int("correct_count").default(0).notNull(),
  /** 上次學到第幾個知識點（1-based） */
  lastKnowledgePointIndex: int("last_knowledge_point_index").default(0).notNull(),
  /** 是否完成整堂課（到達總結頁） */
  isCompleted: tinyint("is_completed").default(0).notNull(),
  /** 完成時間（毫秒 timestamp） */
  completedAt: bigint("completed_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("acr_userId_idx").on(table.userId),
  index("acr_bookId_idx").on(table.bookId),
  index("acr_userId_bookId_idx").on(table.userId, table.bookId),
]);
export type AiClassroomRecord = typeof aiClassroomRecords.$inferSelect;
export type InsertAiClassroomRecord = typeof aiClassroomRecords.$inferInsert;

// ==================== 類科 × 影音函授課程 多對多關聯 ====================
// 管理員在類科管理頁面指定哪些影音課程屬於該類科
export const tutorSubjectVideoCourses = mysqlTable("tutor_subject_video_courses", {
  id: int("id").autoincrement().primaryKey(),
  subjectId: int("subject_id").notNull(),         // 對應 tutorSubjects.id
  videoCourseId: int("video_course_id").notNull(), // 對應 video_courses.id
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
});
export type TutorSubjectVideoCourse = typeof tutorSubjectVideoCourses.$inferSelect;
export type InsertTutorSubjectVideoCourse = typeof tutorSubjectVideoCourses.$inferInsert;

// ==================== 智能行事曆 ====================

export const calendarEvents = mysqlTable("calendar_events", {
  id: int().autoincrement().notNull().primaryKey(),
  title: varchar({ length: 255 }).notNull(),
  description: text(),
  eventDate: varchar("event_date", { length: 20 }).notNull(), // YYYY-MM-DD
  startTime: varchar("start_time", { length: 10 }),           // HH:MM (optional)
  endTime: varchar("end_time", { length: 10 }),               // HH:MM (optional)
  // 事件類型：exam=考試, class=班級公告, personal=個人, reminder=提醒, edm=廣告連結
  eventType: mysqlEnum("event_type", ['exam','class','personal','reminder','edm']).notNull().default('personal'),
  // 可見範圍：all=全班, personal=個人
  visibility: mysqlEnum(['all','personal']).notNull().default('personal'),
  // 關聯科目（可選）
  subjectId: int("subject_id"),
  // 外部連結（EDM廣告用）
  externalUrl: text("external_url"),
  // 顏色標記
  color: varchar({ length: 20 }).default('blue'),
  // 建立者
  createdBy: int("created_by").notNull(),
  // 是否置頂
  isPinned: tinyint("is_pinned").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("ce_eventDate_idx").on(table.eventDate),
  index("ce_eventType_idx").on(table.eventType),
  index("ce_createdBy_idx").on(table.createdBy),
  index("ce_visibility_idx").on(table.visibility),
]);

export type CalendarEvent = typeof calendarEvents.$inferSelect;
export type InsertCalendarEvent = typeof calendarEvents.$inferInsert;

// 書本頁面全文快取表（擷取這頁全文功能）
export const pageTextCache = mysqlTable("page_text_cache", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  page: int("page").notNull(),
  text: longtext("text").notNull(),       // 該頁完整文字
  fetchCount: int("fetch_count").default(1).notNull(), // 被擷取次數
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("ptc_bookId_page_idx").on(table.bookId, table.page),
]);
export type PageTextCache = typeof pageTextCache.$inferSelect;
export type InsertPageTextCache = typeof pageTextCache.$inferInsert;

// AI 快捷按鈕回覆快取（整理重點、考點、用例子解釋等）
export const pageAiResponseCache = mysqlTable("page_ai_response_cache", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  page: int("page").notNull(),
  questionType: varchar("question_type", { length: 100 }).notNull(), // e.g. 'summary', 'exam_points', 'example'
  response: longtext("response").notNull(),   // AI 回覆內容
  hitCount: int("hit_count").default(1).notNull(), // 被呼叫次數
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  uniqueIndex("parc_bookId_page_type_uidx").on(table.bookId, table.page, table.questionType),
]);
export type PageAiResponseCache = typeof pageAiResponseCache.$inferSelect;
export type InsertPageAiResponseCache = typeof pageAiResponseCache.$inferInsert;

// 首頁建議問題快取（每本書最多 100 個，累積後固定隨機取用）
export const bookSuggestionCache = mysqlTable("book_suggestion_cache", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  question: varchar("question", { length: 200 }).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("bsc_bookId_idx").on(table.bookId),
  unique("bsc_bookId_question_uniq").on(table.bookId, table.question),
]);
export type BookSuggestionCache = typeof bookSuggestionCache.$inferSelect;
export type InsertBookSuggestionCache = typeof bookSuggestionCache.$inferInsert;

// PDF 浮水印設定表（全域設定，管理員可調整）
export const watermarkSettings = mysqlTable("watermark_settings", {
  id: int("id").autoincrement().primaryKey(),
  isEnabled: tinyint("is_enabled").default(1).notNull(),                        // 是否啟用浮水印
  // 文字設定
  textEnabled: tinyint("text_enabled").default(1).notNull(),                    // 是否顯示文字
  textTemplate: varchar("text_template", { length: 300 }).default("{voucherCode}").notNull(), // 文字模板，{voucherCode} 替換為購書憑證編號
  fontSize: int("font_size").default(20).notNull(),                             // 字體大小 (px)
  fontColor: varchar("font_color", { length: 20 }).default("#888888").notNull(), // 字體顏色 hex
  // 圖案設定
  imageEnabled: tinyint("image_enabled").default(0).notNull(),                  // 是否顯示圖案
  imageUrl: varchar("image_url", { length: 1000 }),                             // 自訂圖案 URL (S3)
  imageKey: varchar("image_key", { length: 500 }),                              // S3 key
  imageWidth: int("image_width").default(80).notNull(),                         // 圖案寬度 (px)
  imageHeight: int("image_height").default(80).notNull(),                       // 圖案高度 (px)
  // 共用樣式
  opacity: int("opacity").default(25).notNull(),                                // 透明度 0-100
  rotation: int("rotation").default(-30).notNull(),                             // 旋轉角度 (degree)
  repeatX: int("repeat_x").default(2).notNull(),                                // 橫向重複次數
  repeatY: int("repeat_y").default(3).notNull(),                                // 縱向重複次數
  // 購書憑證驗證設定
  voucherEnabled: tinyint("voucher_enabled").default(0).notNull(),              // 是否啟用購書憑證驗證
  voucherPrompt: varchar("voucher_prompt", { length: 300 }).default("請輸入您的購書憑證編號以解鎖閱讀").notNull(), // 驗證提示文字
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  updatedBy: int("updated_by"),
});
export type WatermarkSettings = typeof watermarkSettings.$inferSelect;
export type InsertWatermarkSettings = typeof watermarkSettings.$inferInsert;

// 購書憑證使用記錄表（每個用戶每本書只能贈點一次）
export const bookVoucherRecords = mysqlTable("book_voucher_records", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  voucherCode: varchar("voucher_code", { length: 100 }).notNull(),
  creditsGranted: int("credits_granted").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("bvr_user_book_idx").on(table.userId, table.bookId),
  index("bvr_voucher_idx").on(table.voucherCode),
]);
export type BookVoucherRecord = typeof bookVoucherRecords.$inferSelect;
export type InsertBookVoucherRecord = typeof bookVoucherRecords.$inferInsert;

// 書本自訂建議問題（後台管理，優先於自動生成）
export const bookCustomSuggestions = mysqlTable("book_custom_suggestions", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  question: varchar("question", { length: 300 }).notNull(),
  sortOrder: int("sort_order").notNull().default(0),
  isActive: tinyint("is_active").notNull().default(1),
  source: mysqlEnum("source", ["manual", "ai_generated", "from_chapter"]).notNull().default("manual"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  createdBy: int("created_by"),
},
(table) => [
  index("bcs_book_idx").on(table.bookId),
  index("bcs_book_active_idx").on(table.bookId, table.isActive),
  uniqueIndex("bcs_book_question_unique").on(table.bookId, table.question),
]);
export type BookCustomSuggestion = typeof bookCustomSuggestions.$inferSelect;
export type InsertBookCustomSuggestion = typeof bookCustomSuggestions.$inferInsert;

// 書本單頁儲存表（PDF 拆頁後每頁的 S3 URL）
export const smartBookPages = mysqlTable("smart_book_pages", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  pageNumber: int("page_number").notNull(), // 1-based 頁碼
  pageUrl: varchar("page_url", { length: 1000 }).notNull(), // S3 單頁 PDF URL
  pageKey: varchar("page_key", { length: 500 }).notNull(), // S3 key
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbp_bookId_idx").on(table.bookId),
  index("sbp_bookId_pageNumber_idx").on(table.bookId, table.pageNumber),
]);
export type SmartBookPage = typeof smartBookPages.$inferSelect;
export type InsertSmartBookPage = typeof smartBookPages.$inferInsert;

// ===== 智能解題模組 =====

// 考試場次表：書本中的每個考試（如「114年初等考試」）
export const smartSolveSessions = mysqlTable("smart_solve_sessions", {
  id: int("id").autoincrement().primaryKey(),
  solveBookId: int("solve_book_id").notNull(), // 關聯到 smart_solve_books（解題書）
  bookId: int("book_id").notNull(),           // 關聯到 smart_books（教科書，冗餘儲存方便查詢）
  title: varchar("title", { length: 300 }).notNull(), // 場次標題，如「114年初等考試」
  examCategory: varchar("exam_category", { length: 200 }), // 類科，如「會計」
  examSubject: varchar("exam_subject", { length: 200 }),   // 科目，如「會計學大意」
  startPage: int("start_page"),               // PDF 起始頁碼
  endPage: int("end_page"),                   // PDF 結束頁碼
  sortOrder: int("sort_order").default(0).notNull(), // 排序
  source: mysqlEnum("source", ['ai_detected', 'manual']).default('ai_detected').notNull(), // 來源
  // === 拆解 SOP 特性欄位 ===
  questionTypeHint: mysqlEnum("question_type_hint", ['multiple_choice_only', 'essay_only', 'mixed', 'auto']).default('auto').notNull(), // 題型提示
  hasAnswer: tinyint("has_answer").default(1).notNull(),       // 是否有答案（1=有, 0=無）
  hasExplanation: tinyint("has_explanation").default(1).notNull(), // 是否有解析（1=有, 0=無）
  sourceCategory: mysqlEnum("source_category", ['university_exam', 'national_exam', 'mixed', 'unknown']).default('unknown').notNull(), // 來源類型
  decomposeNotes: varchar("decompose_notes", { length: 500 }), // 額外備註（給 AI 的提示）
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("sss_bookId_idx").on(table.bookId),
  index("sss_bookId_sortOrder_idx").on(table.bookId, table.sortOrder),
]);
export type SmartSolveSession = typeof smartSolveSessions.$inferSelect;
export type InsertSmartSolveSession = typeof smartSolveSessions.$inferInsert;

// 解題題目表：從 examQuestions 延伸，關聯到場次
export const smartSolveQuestions = mysqlTable("smart_solve_questions", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("session_id").notNull(),     // 關聯到 smart_solve_sessions
  bookId: int("book_id").notNull(),
  questionNumber: int("question_number"),     // 題號（在場次中的順序）
  questionType: mysqlEnum("question_type", ['multiple_choice', 'essay']).notNull(),
  questionText: mediumtext("question_text").notNull(),
  optionA: mediumtext("option_a"),
  optionB: mediumtext("option_b"),
  optionC: mediumtext("option_c"),
  optionD: mediumtext("option_d"),
  correctAnswer: varchar("correct_answer", { length: 10 }), // 選擇題：A/B/C/D
  explanation: mediumtext("explanation"),           // 解析
  modelAnswer: mediumtext("model_answer"),          // 擬答（標準答案）
  practicalNote: mediumtext("practical_note"),       // 實務怎麼說
  pdfPage: int("pdf_page"),                   // 對應 PDF 頁碼
  sourceTag: varchar("source_tag", { length: 100 }),   // 完整來源標籤（如「113年臺灣大學會計研究所」）
  sourceYear: int("source_year"),                      // 來源年份（如 113）
  sourceSchool: varchar("source_school", { length: 100 }), // 來源學校（如「臺灣大學」）
  sortOrder: int("sort_order").default(0).notNull(),
  isAiAnswered: tinyint("is_ai_answered").default(0).notNull(), // 是否由 AI 自動解答
  isAiExplained: tinyint("is_ai_explained").default(0).notNull(), // 是否由 AI 自動解析
  aiExplanation: mediumtext("ai_explanation"), // 預先生成的 AI 詳解內容（null 表示尚未生成）
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("ssq_sessionId_idx").on(table.sessionId),
  index("ssq_bookId_idx").on(table.bookId),
  index("ssq_sessionId_sortOrder_idx").on(table.sessionId, table.sortOrder),
]);
export type SmartSolveQuestion = typeof smartSolveQuestions.$inferSelect;
export type InsertSmartSolveQuestion = typeof smartSolveQuestions.$inferInsert;

// 解題記錄表：學生的作答記錄
export const smartSolveRecords = mysqlTable("smart_solve_records", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  questionId: int("question_id").notNull(),   // 關聯到 smart_solve_questions
  sessionId: int("session_id").notNull(),
  bookId: int("book_id").notNull(),
  questionType: mysqlEnum("question_type", ['multiple_choice', 'essay']).notNull(),
  userAnswer: text("user_answer"),            // 學生答案（選擇題：A/B/C/D，簡答題：文字）
  isCorrect: tinyint("is_correct"),           // 選擇題：0/1，簡答題：null（由 AI 批改）
  aiGrading: text("ai_grading"),             // AI 批改結果（簡答題）
  aiScore: int("ai_score"),                   // AI 給分（0-100）
  isLearned: tinyint("is_learned").default(0).notNull(), // 是否已加入錯題本並學會
  addedToNote: tinyint("added_to_note").default(0).notNull(), // 是否加入智能筆記
  helperImageUrl: text("helper_image_url"),   // 輔助圖 S3 URL
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("ssr_userId_bookId_idx").on(table.userId, table.bookId),
  index("ssr_userId_questionId_idx").on(table.userId, table.questionId),
  index("ssr_userId_isCorrect_idx").on(table.userId, table.isCorrect),
]);
export type SmartSolveRecord = typeof smartSolveRecords.$inferSelect;
export type InsertSmartSolveRecord = typeof smartSolveRecords.$inferInsert;

// 解題模擬考記錄
export const smartSolveMockExams = mysqlTable("smart_solve_mock_exams", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  sessionId: int("session_id"),               // null = 全系列隨機
  totalQuestions: int("total_questions").notNull(),
  correctCount: int("correct_count").default(0).notNull(),
  status: mysqlEnum("status", ['in_progress', 'completed']).default('in_progress').notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  completedAt: timestamp("completed_at", { mode: 'string' }),
},
(table) => [
  index("ssme_userId_bookId_idx").on(table.userId, table.bookId),
]);
export type SmartSolveMockExam = typeof smartSolveMockExams.$inferSelect;
export type InsertSmartSolveMockExam = typeof smartSolveMockExams.$inferInsert;

// 解題書表：一本解題書關聯到一本教科書
export const smartSolveBooks = mysqlTable("smart_solve_books", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),           // 關聯到 smart_books（教科書）
  title: varchar("title", { length: 300 }).notNull(), // 解題書標題，如「114年解題全攻略」
  year: int("year"),                          // 年份，如 114
  author: varchar("author", { length: 200 }),   // 作者/編著者
  pdfUrl: varchar("pdf_url", { length: 1000 }).notNull(),
  pdfKey: varchar("pdf_key", { length: 500 }).notNull(),
  totalPages: int("total_pages").default(0).notNull(),
  processingStatus: mysqlEnum("processing_status", ['pending', 'detecting', 'extracting', 'ready', 'failed']).default('pending').notNull(),
  processingStep: varchar("processing_step", { length: 500 }),
  coverUrl: varchar("cover_url", { length: 1000 }),  // 解題書封面圖 URL
  bookType: mysqlEnum("book_type", ['by_session', 'by_topic']).default('by_session').notNull(), // by_session=按考試場次, by_topic=按主題
  isPublic: tinyint("is_public").default(0).notNull(),
  hideEssayQuestions: tinyint("hide_essay_questions").default(0).notNull(), // 1=隱藏申論題（前台只顯示選擇題）
  sortOrder: int("sort_order").default(0).notNull(), // 自訂排序，越小越靠前
  category: varchar("category", { length: 100 }), // 後台分類標籤（如「刑法」「中會」），null=未分類
  createdBy: int("created_by"),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().onUpdateNow().notNull(),
},
(table) => [
  index("ssb_bookId_idx").on(table.bookId),
  index("ssb_isPublic_idx").on(table.isPublic),
]);
export type SmartSolveBook = typeof smartSolveBooks.$inferSelect;
export type InsertSmartSolveBook = typeof smartSolveBooks.$inferInsert;

// 解題書 ↔ 教科書 多對多關聯表
export const smartSolveBookRelations = mysqlTable("smart_solve_book_relations", {
  id: int("id").autoincrement().primaryKey(),
  solveBookId: int("solve_book_id").notNull(),   // 關聯到 smart_solve_books
  smartBookId: int("smart_book_id").notNull(),   // 關聯到 smart_books（教科書）
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("ssbr_solveBookId_idx").on(table.solveBookId),
  index("ssbr_smartBookId_idx").on(table.smartBookId),
]);
export type SmartSolveBookRelation = typeof smartSolveBookRelations.$inferSelect;

// 計時練習記錄表
export const smartSolveTimedRecords = mysqlTable("smart_solve_timed_records", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  solveBookId: int("solve_book_id").notNull(),
  sessionIds: text("session_ids").notNull(),    // JSON array of session IDs
  totalMinutes: int("total_minutes").notNull(),
  limitCount: int("limit_count"),               // null = 不限制
  totalQuestions: int("total_questions").notNull(),
  answeredCount: int("answered_count").notNull(),
  correctCount: int("correct_count").notNull(),
  usedSeconds: int("used_seconds").notNull(),
  isTimeout: tinyint("is_timeout").default(0).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
},
(table) => [
  index("sstr_userId_idx").on(table.userId),
  index("sstr_solveBookId_idx").on(table.solveBookId),
]);
export type SmartSolveTimedRecord = typeof smartSolveTimedRecords.$inferSelect;
export type InsertSmartSolveTimedRecord = typeof smartSolveTimedRecords.$inferInsert;

// PDF 螢光筆標記表
export const pdfHighlights = mysqlTable("pdf_highlights", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  pageNumber: int("page_number").notNull(),
  color: varchar("color", { length: 20 }).notNull().default("#FFFF00"),
  paths: json("mark_data").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("ph_userId_bookId_idx").on(table.userId, table.bookId),
  index("ph_bookId_page_idx").on(table.bookId, table.pageNumber),
]);
export type PdfHighlight = typeof pdfHighlights.$inferSelect;
export type InsertPdfHighlight = typeof pdfHighlights.$inferInsert;

// AI 課堂訊息螢光筆標記
export const aiMsgHighlights = mysqlTable("ai_msg_highlights", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  sessionId: varchar("session_id", { length: 100 }).notNull(), // 課堂 session 識別（bookId_chapterId）
  msgIndex: int("msg_index").notNull(), // 訊息在對話中的索引
  highlights: json("highlights").notNull(), // [{ start, end, color, text }]
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("amh_userId_session_idx").on(table.userId, table.sessionId),
  index("amh_session_msg_idx").on(table.sessionId, table.msgIndex),
]);
export type AiMsgHighlight = typeof aiMsgHighlights.$inferSelect;
export type InsertAiMsgHighlight = typeof aiMsgHighlights.$inferInsert;

// PDF 頁面圖片筆記（截圖 + 繪圖板書寫，按書本/頁碼分類）
export const pdfImageNotes = mysqlTable("pdf_image_notes", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  pageNumber: int("page_number").notNull(),      // PDF 頁碼
  source: varchar("source", { length: 20 }).default("book").notNull(), // 來源：'book' | 'lecture'
  title: varchar("title", { length: 200 }),       // 筆記標題（預設「第 N 頁 筆記 M」）
  imageUrl: varchar("image_url", { length: 1000 }).notNull(), // S3 URL（截圖 + 筆跡合併圖）
  backgroundImageUrl: varchar("background_image_url", { length: 1000 }), // S3 URL（原始 PDF 底圖，不含筆跡，供繼續編輯用）
  drawingJson: longtext("drawing_json"),           // 繪圖板向量資料 JSON（DrawItem[]），供繼續編輯
  chapterName: varchar("chapter_name", { length: 255 }), // 章節名稱快照（存筆記時帶入）
  sortOrder: int("sort_order").default(0).notNull(), // 同頁排序
  videoTimeSec: int("video_time_sec"),               // 截圖時影片秒數（null = 非影音來源）
  unitId: int("unit_id"),                             // 課程單元 ID（用於跳回影片）
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
},
(table) => [
  index("pin_userId_bookId_idx").on(table.userId, table.bookId),
  index("pin_userId_bookId_page_idx").on(table.userId, table.bookId, table.pageNumber),
]);
export type PdfImageNote = typeof pdfImageNotes.$inferSelect;
export type InsertPdfImageNote = typeof pdfImageNotes.$inferInsert;

// AI 助教角色書本綁定表：管理員可為每個助教角色綁定多本書，學生對話時自動搜尋這些書的 MD 內容
export const personaBookBindings = mysqlTable("persona_book_bindings", {
  id: int("id").autoincrement().primaryKey(),
  chatStyle: varchar("chat_style", { length: 50 }).notNull(), // brother_kind/brother_strict/brother_funny/sister_kind/sister_strict/sister_funny
  bookId: int("book_id").notNull(),
  isActive: tinyint("is_active").default(1).notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull().default(0),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull().default(0),
},
(table) => [
  index("pbb_chatStyle_idx").on(table.chatStyle),
  index("pbb_bookId_idx").on(table.bookId),
]);
export type PersonaBookBinding = typeof personaBookBindings.$inferSelect;
export type InsertPersonaBookBinding = typeof personaBookBindings.$inferInsert;

// AI 助教角色設定：抬頭、擅長科目描述
export const personaSettings = mysqlTable("persona_settings", {
  id: int("id").autoincrement().primaryKey(),
  chatStyle: varchar("chat_style", { length: 50 }).notNull().unique(),
  title: varchar("title", { length: 100 }),       // 助教抬頭，例如：中級會計專家
  specialty: varchar("specialty", { length: 500 }), // 擅長科目描述
  showLinkedBooks: tinyint("show_linked_books").default(0).notNull(), // 1=公開關聯書名, 0=不公開
  createdAt: bigint("created_at", { mode: "number" }).notNull().default(0),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull().default(0),
});
export type PersonaSetting = typeof personaSettings.$inferSelect;
export type InsertPersonaSetting = typeof personaSettings.$inferInsert;

// AI 大綱偵測非同步 Job（解決 Cloud Run 多 instance 記憶體不共享問題）
export const previewJobs = mysqlTable("preview_jobs", {
  id: varchar("id", { length: 64 }).primaryKey(), // UUID jobId
  status: mysqlEnum("status", ["pending", "running", "done", "error"]).notNull().default("pending"),
  progress: varchar("progress", { length: 255 }),  // 進度訊息
  resultJson: longtext("result_json"),              // 完成後的 JSON 結果
  errorMsg: varchar("error_msg", { length: 500 }),  // 失敗原因
  inputJson: text("input_json"),                    // 輸入參數 JSON（pdfUrl, fileName, structureLevel 等）
  createdAt: bigint("created_at", { mode: "number" }).notNull().default(0),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull().default(0),
});
export type PreviewJob = typeof previewJobs.$inferSelect;
export type InsertPreviewJob = typeof previewJobs.$inferInsert;

// ── 問老師功能 ──
export const askTeacherQuestions = mysqlTable("ask_teacher_questions", {
  id: int("id").autoincrement().primaryKey(),
  studentId: int("student_id").notNull(),          // 提問學生 ID
  teacherId: int("teacher_id"),                    // 所屬老師 ID（可為 null 表示尚未指派）
  noteId: int("note_id"),                          // 關聯的筆記 ID（saved_notes）
  noteType: varchar("note_type", { length: 20 }).default("note"), // 'note' | 'video_qa'
  noteContent: text("note_content"),               // 筆記內容快照（方便老師查看）
  questionText: text("question_text").notNull(),   // 學生提問文字
  status: mysqlEnum("status", ["pending", "replied"]).notNull().default("pending"),
  replyText: text("reply_text"),                   // 老師回覆文字
  replyImageUrl: varchar("reply_image_url", { length: 1000 }), // 老師回覆截圖 URL
  repliedAt: bigint("replied_at", { mode: "number" }), // 回覆時間
  createdAt: bigint("created_at", { mode: "number" }).notNull().default(0),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull().default(0),
});
export type AskTeacherQuestion = typeof askTeacherQuestions.$inferSelect;
export type InsertAskTeacherQuestion = typeof askTeacherQuestions.$inferInsert;

// ===== 智能書本申論題庫（2026-06-08）=====
// 每本書每章節的 AI 生成申論題庫（含參考答案）
export const smartBookEssayQuestions = mysqlTable("smart_book_essay_questions", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  chapterId: int("chapter_id").notNull(),
  question: text("question").notNull(),              // 題目
  referenceAnswer: text("reference_answer").notNull(), // 參考答案（含計算過程）
  difficulty: mysqlEnum("difficulty", ['easy', 'medium', 'hard']).default('medium').notNull(), // 難度
  contentHash: varchar("content_hash", { length: 64 }).notNull(), // SHA256 去重 hash（question）
  isHidden: tinyint("is_hidden").default(0), // 是否隱藏（不出題） 0=顯示 1=隱藏
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("sbeq_bookId_chapterId_idx").on(table.bookId, table.chapterId),
  index("sbeq_contentHash_idx").on(table.contentHash),
  index("sbeq_difficulty_idx").on(table.difficulty),
]);
export type SmartBookEssayQuestion = typeof smartBookEssayQuestions.$inferSelect;
export type InsertSmartBookEssayQuestion = typeof smartBookEssayQuestions.$inferInsert;

// ===== 考古題原題庫（活題練習用）=====
// 從書本 Markdown 解析出的真實考古題，經後台審核後上架
export const examSourceQuestions = mysqlTable("exam_source_questions", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),           // 來源書本
  chapterId: int("chapter_id"),               // 關聯章節（可選）
  examName: varchar("exam_name", { length: 200 }).notNull(),   // 考試名稱（如：114年初等考試）
  examYear: int("exam_year"),                 // 考試年度（民國年）
  questionNo: int("question_no"),             // 題號
  question: text("question").notNull(),       // 題幹
  options: json("options").notNull(),         // 選項陣列 ["A...", "B...", "C...", "D..."]
  correctIndex: int("correct_index").notNull(), // 正確答案索引（0-based）
  explanation: text("explanation"),           // 解析
  sourcePage: int("source_page"),             // 來源頁碼
  sourceLabel: varchar("source_label", { length: 300 }), // 顯示用來源標籤（如：114年初等考試 第40題）
  status: mysqlEnum("status", ['pending', 'approved', 'rejected']).default('pending').notNull(), // 審核狀態
  reviewNote: text("review_note"),            // 審核備註
  reviewedBy: int("reviewed_by"),             // 審核者 ID
  reviewedAt: timestamp("reviewed_at", { mode: 'string' }),
  contentHash: varchar("content_hash", { length: 64 }).notNull(), // SHA256 去重 hash
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("esq_bookId_idx").on(table.bookId),
  index("esq_chapterId_idx").on(table.chapterId),
  index("esq_status_idx").on(table.status),
  index("esq_contentHash_idx").on(table.contentHash),
  index("esq_bookId_status_idx").on(table.bookId, table.status),
]);
export type ExamSourceQuestion = typeof examSourceQuestions.$inferSelect;
export type InsertExamSourceQuestion = typeof examSourceQuestions.$inferInsert;

// 活題練習記錄（學生答題記錄）
export const examPracticeRecords = mysqlTable("exam_practice_records", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  sourceQuestionId: int("source_question_id").notNull(), // 關聯 exam_source_questions
  // 出題時的選項排列（換選項後的順序）
  shuffledOptions: json("shuffled_options").notNull(),   // 出題時的選項陣列
  shuffledCorrectIndex: int("shuffled_correct_index").notNull(), // 換選項後的正確答案索引
  userAnswer: int("user_answer"),                        // 學生答案（null=未作答）
  isCorrect: tinyint("is_correct"),                      // 是否答對
  answeredAt: timestamp("answered_at", { mode: 'string' }),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
},
(table) => [
  index("epr_userId_bookId_idx").on(table.userId, table.bookId),
  index("epr_sourceQuestionId_idx").on(table.sourceQuestionId),
]);
export type ExamPracticeRecord = typeof examPracticeRecords.$inferSelect;
export type InsertExamPracticeRecord = typeof examPracticeRecords.$inferInsert;

// 考古題書本跨書關聯表（考古題書本 → 教科書）
export const examSourceBookLinks = mysqlTable("exam_source_book_links", {
  id: int("id").autoincrement().primaryKey(),
  sourceBookId: int("source_book_id").notNull(), // 考古題來源書本（如「泓觀稱霸」）
  targetBookId: int("target_book_id").notNull(), // 關聯目標書本（如「中級會計學霸(上)」）
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("esbl_sourceBookId_idx").on(table.sourceBookId),
  index("esbl_targetBookId_idx").on(table.targetBookId),
  uniqueIndex("esbl_unique_idx").on(table.sourceBookId, table.targetBookId),
]);
export type ExamSourceBookLink = typeof examSourceBookLinks.$inferSelect;
export type InsertExamSourceBookLink = typeof examSourceBookLinks.$inferInsert;

// 考古題書本關聯中排除的題目
export const examSourceQuestionExcludes = mysqlTable("exam_source_question_excludes", {
  id: int("id").autoincrement().primaryKey(),
  linkId: int("link_id").notNull(),       // 關聯 exam_source_book_links.id
  questionId: int("question_id").notNull(), // 關聯 exam_source_questions.id
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
}, (table) => [
  index("esqe_linkId_idx").on(table.linkId),
  uniqueIndex("esqe_unique_idx").on(table.linkId, table.questionId),
]);
export type ExamSourceQuestionExclude = typeof examSourceQuestionExcludes.$inferSelect;
export type InsertExamSourceQuestionExclude = typeof examSourceQuestionExcludes.$inferInsert;

// PDF 遮答案遮罩（學生框選的遮罩區域，每頁獨立儲存）
export const pdfAnswerMasks = mysqlTable("pdf_answer_masks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id").notNull(),
  page: int("page").notNull(),
  // masks: JSON array of { id, x, y, width, height } (百分比單位，相對於 PDF 容器)
  masks: text("masks").notNull().default("[]"),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("pam_userId_bookId_idx").on(table.userId, table.bookId),
  uniqueIndex("pam_unique_idx").on(table.userId, table.bookId, table.page),
]);
export type PdfAnswerMask = typeof pdfAnswerMasks.$inferSelect;
export type InsertPdfAnswerMask = typeof pdfAnswerMasks.$inferInsert;

// 自訂快捷按鈕（管理員為每本書設定，學生按下後互動填空送 AI）
export const smartBookQuickButtons = mysqlTable("smart_book_quick_buttons", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),
  label: varchar("label", { length: 100 }).notNull(),
  // inputType: none=直接送, abcd=彈出ABCD+題號, text=彈出文字輸入
  inputType: mysqlEnum("input_type", ['none', 'abcd', 'text']).default('none').notNull(),
  promptTemplate: text("prompt_template").notNull(),
  abcdLabel: varchar("abcd_label", { length: 200 }),
  textLabel: varchar("text_label", { length: 200 }),
  sortOrder: int("sort_order").default(0).notNull(),
  isEnabled: tinyint("is_enabled").default(1).notNull(),
  enableCache: tinyint("enable_cache").default(0).notNull(), // 1=生成後存資料庫快取，0=每次重新呼叫 AI
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
}, (table) => [
  index("sbqb_bookId_idx").on(table.bookId),
]);
export type SmartBookQuickButton = typeof smartBookQuickButtons.$inferSelect;
export type InsertSmartBookQuickButton = typeof smartBookQuickButtons.$inferInsert;

// =============================================
// 題庫中心（Question Bank Center）
// 獨立管理，透過關聯表對應書本
// =============================================

// 題庫集（一份考古題 PDF = 一個題庫集）
export const questionBankSets = mysqlTable("question_bank_sets", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),        // 題庫名稱（如：114年初等考試-會計學）
  subject: varchar("subject", { length: 100 }),              // 科目（如：會計學）
  examYear: int("exam_year"),                                // 考試年度（民國年）
  examName: varchar("exam_name", { length: 200 }),           // 考試名稱（如：初等考試）
  pdfUrl: text("pdf_url"),                                   // 原始 PDF S3 URL
  pdfKey: varchar("pdf_key", { length: 500 }),               // S3 key
  totalPages: int("total_pages").default(0).notNull(),       // PDF 總頁數
  status: mysqlEnum("status", ['draft', 'published']).default('draft').notNull(),
  description: text("description"),
  createdBy: int("created_by"),                              // 建立者 user_id
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("qbs_status_idx").on(table.status),
  index("qbs_subject_idx").on(table.subject),
]);
export type QuestionBankSet = typeof questionBankSets.$inferSelect;
export type InsertQuestionBankSet = typeof questionBankSets.$inferInsert;

// 題庫題目（每道題目，AI 視覺辨識自 PDF）
export const questionBankQuestions = mysqlTable("question_bank_questions", {
  id: int("id").autoincrement().primaryKey(),
  bankSetId: int("bank_set_id").notNull(),                   // 關聯 question_bank_sets.id
  questionNo: int("question_no"),                            // 題號
  sourcePage: int("source_page"),                            // 來源 PDF 頁碼
  pageImageUrl: text("page_image_url"),                      // PDF 頁面截圖 URL（AI 辨識用）
  question: text("question").notNull(),                      // 題幹（AI 辨識結果）
  questionHtml: text("question_html"),                        // 題幹富文本 HTML（含圖片編輯）
  options: json("options").notNull(),                        // 選項陣列 ["A選項", "B選項", "C選項", "D選項"]
  correctIndex: int("correct_index").notNull(),              // 正確答案索引（0-based）
  explanation: text("explanation"),                          // 解析
  sourceLabel: varchar("source_label", { length: 300 }),     // 顯示用來源標籤
  questionType: mysqlEnum("question_type", ['choice', 'essay', 'judgment', 'non_choice', 'unknown']).default('unknown').notNull(), // choice=選擇題, essay=申論題, judgment=判斷題, non_choice=其他非選擇題, unknown=未判斷
  hasTable: tinyint("has_table").default(0).notNull(),             // 1=含表格（隱藏練習）
  isHidden: tinyint("is_hidden").default(0).notNull(),              // 1=隱藏（不顯示給學生）
  status: mysqlEnum("status", ['pending', 'approved', 'rejected']).default('pending').notNull(),
  reviewNote: text("review_note"),
  sortOrder: int("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("qbq_bankSetId_idx").on(table.bankSetId),
  index("qbq_status_idx").on(table.status),
  index("qbq_bankSetId_status_idx").on(table.bankSetId, table.status),
]);
export type QuestionBankQuestion = typeof questionBankQuestions.$inferSelect;
export type InsertQuestionBankQuestion = typeof questionBankQuestions.$inferInsert;

// 題庫集與書本的關聯表（多對多）
export const questionBankBookLinks = mysqlTable("question_bank_book_links", {
  id: int("id").autoincrement().primaryKey(),
  bankSetId: int("bank_set_id").notNull(),                   // 關聯 question_bank_sets.id
  bookId: int("book_id").notNull(),                          // 關聯 smart_books.id
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("qbbl_bankSetId_idx").on(table.bankSetId),
  index("qbbl_bookId_idx").on(table.bookId),
  uniqueIndex("qbbl_unique_idx").on(table.bankSetId, table.bookId),
]);
export type QuestionBankBookLink = typeof questionBankBookLinks.$inferSelect;
export type InsertQuestionBankBookLink = typeof questionBankBookLinks.$inferInsert;

// 題庫練習記錄
export const questionBankPracticeRecords = mysqlTable("question_bank_practice_records", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  questionId: int("question_id").notNull(),                  // 關聯 question_bank_questions.id
  shuffledOptions: json("shuffled_options").notNull(),        // 出題時的選項排列
  shuffledCorrectIndex: int("shuffled_correct_index").notNull(),
  userAnswer: int("user_answer"),
  isCorrect: tinyint("is_correct"),
  answeredAt: timestamp("answered_at", { mode: 'string' }),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("qbpr_userId_idx").on(table.userId),
  index("qbpr_questionId_idx").on(table.questionId),
]);
export type QuestionBankPracticeRecord = typeof questionBankPracticeRecords.$inferSelect;
export type InsertQuestionBankPracticeRecord = typeof questionBankPracticeRecords.$inferInsert;

// =============================================
// 智能書本 AI 快取（Smart Book AI Cache）
// 儲存 AI 生成的頁面重點、自訂按鈕回應等，避免重複消耗 token
// =============================================

// 快取類型：
//   "page_summary" = 整理這頁重點（內建按鈕）
//   "custom_btn_{id}" = 自訂按鈕（直接發送型，無填空）
export const smartBookAiCache = mysqlTable("smart_book_ai_cache", {
  id: int("id").autoincrement().primaryKey(),
  bookId: int("book_id").notNull(),                          // 關聯 smart_books.id
  pageNum: int("page_num"),                                  // 頁碼（page_summary 用）
  chapterLabel: varchar("chapter_label", { length: 300 }),   // 章節標籤（自訂按鈕用，如 "第一章 刑法總則"）
  cacheType: varchar("cache_type", { length: 100 }).notNull(), // "page_summary" 或 "custom_btn_123"
  customBtnId: int("custom_btn_id"),                         // 自訂按鈕 ID（若為自訂按鈕快取）
  content: longtext("content").notNull(),                    // AI 生成的內容
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("sbac_bookId_idx").on(table.bookId),
  index("sbac_bookId_pageNum_idx").on(table.bookId, table.pageNum),
  index("sbac_bookId_cacheType_idx").on(table.bookId, table.cacheType),
  uniqueIndex("sbac_unique_page_idx").on(table.bookId, table.pageNum, table.cacheType),
]);
export type SmartBookAiCache = typeof smartBookAiCache.$inferSelect;
export type InsertSmartBookAiCache = typeof smartBookAiCache.$inferInsert;

// =============================================
// 個人題庫（Personal Question Bank）
// 使用者從截圖 → 外部 AI 生成 JSON → 貼回儲存
// =============================================
export const personalQuestions = mysqlTable("personal_questions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  pdfId: int("pdf_id"),           // 來源 PDF（可選）
  pageNumber: int("page_number"),  // 來源頁碼（可選）
  chapterId: int("chapter_id"),    // 來源章節（可選）
  title: varchar("title", { length: 255 }),  // 題組標題
  questionsJson: json("questions_json").notNull(),  // [{q,opts,ans,explain}]
  questionCount: int("question_count").default(0),
  status: mysqlEnum("status", ['private', 'submitted', 'approved', 'rejected']).default('private').notNull(),
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("pq_userId_idx").on(table.userId),
  index("pq_pdfId_idx").on(table.pdfId),
  index("pq_status_idx").on(table.status),
  index("pq_createdAt_idx").on(table.createdAt),
]);
export type PersonalQuestion = typeof personalQuestions.$inferSelect;
export type InsertPersonalQuestion = typeof personalQuestions.$inferInsert;

// ─── 題庫集（大標題）───────────────────────────────────────────────────────────
export const questionBanks = mysqlTable("question_banks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id").notNull(),
  bookId: int("book_id"),                                       // 所屬書本（nullable，舊資料相容）
  title: varchar("title", { length: 255 }).notNull(),          // 大標題
  questionType: mysqlEnum("question_type", ['choice', 'essay']).default('choice').notNull(), // 選擇題 or 申論題
  description: text("description"),                             // 說明（可選）
  questionCount: int("question_count").default(0).notNull(),   // 題數（快取）
  source: varchar("source", { length: 20 }).default('book').notNull(), // 來源：'book' | 'exam' | 'study'
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("qb_userId_idx").on(table.userId),
  index("qb_bookId_idx").on(table.bookId),
  index("qb_createdAt_idx").on(table.createdAt),
]);
export type QuestionBank = typeof questionBanks.$inferSelect;
export type InsertQuestionBank = typeof questionBanks.$inferInsert;

// ─── 單題（屬於某個題庫集）────────────────────────────────────────────────────
export const bankQuestions = mysqlTable("bank_questions", {
  id: int("id").autoincrement().primaryKey(),
  bankId: int("bank_id").notNull(),                            // 所屬題庫
  userId: int("user_id").notNull(),
  seqNo: int("seq_no").notNull(),                              // 在此題庫中的序號（1,2,3...）
  // 選擇題欄位
  questionText: text("question_text").notNull(),               // 題目文字
  optionsJson: json("options_json"),                           // 選擇題選項 ["A. ...", "B. ..."]
  answer: varchar("answer", { length: 10 }),                   // 正確答案字母（選擇題）
  explanation: text("explanation"),                            // 解析
  // 申論題欄位
  referenceAnswer: text("reference_answer"),                   // 申論參考答案
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("bq_bankId_idx").on(table.bankId),
  index("bq_userId_idx").on(table.userId),
  index("bq_seqNo_idx").on(table.seqNo),
]);
export type BankQuestion = typeof bankQuestions.$inferSelect;
export type InsertBankQuestion = typeof bankQuestions.$inferInsert;

// ─── 一次性匯入驗證碼（防止外部偽造 JSON 貼入題庫） ─────────────────────────
export const importTokens = mysqlTable("import_tokens", {
  id: int("id").autoincrement().primaryKey(),
  token: varchar("token", { length: 64 }).notNull().unique(),  // 隨機 token
  userId: int("user_id").notNull(),
  bookId: int("book_id"),                                      // 綁定書本（nullable，考古題庫不需要）
  source: mysqlEnum("source", ['book', 'exam']).default('book').notNull(), // token 來源：book=智能書本, exam=考古題
  expiresAt: timestamp("expires_at", { mode: 'string' }).notNull(), // 30分鐘後過期
  usedAt: timestamp("used_at", { mode: 'string' }),            // 使用時間（null = 未使用）
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("it_token_idx").on(table.token),
  index("it_userId_idx").on(table.userId),
]);
export type ImportToken = typeof importTokens.$inferSelect;
export type InsertImportToken = typeof importTokens.$inferInsert;

// ─── 申論題 AI 解析記錄 ──────────────────────────────────────────────────────
export const essayAiAnalyses = mysqlTable("essay_ai_analyses", {
  id: int("id").autoincrement().primaryKey(),
  questionId: int("question_id").notNull(),                    // 關聯 bank_questions.id
  userId: int("user_id").notNull(),
  aiProvider: varchar("ai_provider", { length: 50 }).notNull(), // 'grok' | 'chatgpt' | 'claude' | 'perplexity' | 'gemini' | 'meta' | 'other'
  aiLabel: varchar("ai_label", { length: 100 }).notNull(),     // 顯示名稱，如 "Grok"
  analysisText: text("analysis_text").notNull(),               // AI 回傳的解析文字
  createdAt: timestamp("created_at", { mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  index("eaa_questionId_idx").on(table.questionId),
  index("eaa_userId_idx").on(table.userId),
]);
export type EssayAiAnalysis = typeof essayAiAnalyses.$inferSelect;
export type InsertEssayAiAnalysis = typeof essayAiAnalyses.$inferInsert;
