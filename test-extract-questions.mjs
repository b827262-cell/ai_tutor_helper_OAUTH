import fs from "fs";
import path from "path";

// 模擬測試 AI 拆解功能
const pdfPath = "/home/ubuntu/upload/NTU114_99793_含圖.pdf";

console.log("測試 AI 自動拆解 PDF 考題功能");
console.log("================================");
console.log(`PDF 檔案：${pdfPath}`);
console.log(`檔案大小：${(fs.statSync(pdfPath).size / 1024).toFixed(2)} KB`);
console.log("");

console.log("步驟 1：將 PDF 上傳到知識庫");
console.log("  → 請在前端操作：上傳 PDF 到知識庫");
console.log("");

console.log("步驟 2：在 PDF 詳情頁面點擊「自動拆解考題」按鈕");
console.log("  → 系統會調用 trpc.knowledgeBase.extractQuestions API");
console.log("");

console.log("步驟 3：AI 會分析 PDF 內容並拆解考題");
console.log("  → 使用 LLM 識別題號、題目、類型、分數、是否包含圖片");
console.log("  → 自動儲存到 questionBank 表");
console.log("");

console.log("步驟 4：在後台考題管理頁面查看拆解結果");
console.log("  → 路徑：/question-bank-management");
console.log("  → 可以看到 7 道考題，其中題目 2 標記為「需要上傳圖片」");
console.log("");

console.log("步驟 5：教師審核並補充資訊");
console.log("  → 編輯考題，填寫正確答案和解析");
console.log("  → 為有圖片的題目上傳截圖");
console.log("  → 審核通過後，考題可以被 AI 推薦給學生");
console.log("");

console.log("✅ 測試流程說明完成！");
console.log("");
console.log("現在請在瀏覽器中測試：");
console.log("1. 訪問：https://3000-iuz3s6880v5dpy1m29fbv-fcb97596.sg1.manus.computer");
console.log("2. 登入後，前往「知識庫管理」");
console.log("3. 上傳 PDF：NTU114_99793_含圖.pdf");
console.log("4. 點擊 PDF 進入詳情頁面");
console.log("5. 在「生成題目」Tab 中點擊「自動拆解考題」");
console.log("6. 等待拆解完成後，前往「考題管理」查看結果");
