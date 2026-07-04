/**
 * 簡單的 REST API 給本地端 GUI 使用
 * 避免 tRPC 的複雜格式問題
 */

import { Router } from "express";
import * as db from "./db";
import { generateEmbedding } from "./embeddingHelper";
import crypto from "crypto";

const router = Router();

/**
 * POST /api/gui/knowledge/upload
 * 上傳知識庫內容（本地端 GUI 專用）
 */
router.post("/knowledge/upload", async (req, res) => {
  try {
    console.log("[GUI API] Received upload request");
    
    const {
      apiKey,
      documentId,
      documentTitle: rawDocumentTitle,
      documentType,
      embeddingModel,
      chunks
    } = req.body;
    // 清理 documentTitle 的前置編號（如 "7_講義_"、"3_" 等）
    const documentTitle = rawDocumentTitle
      ? rawDocumentTitle.replace(/^\d+_[講義教材考題課程]+_/, '').replace(/^\d+_/, '').trim()
      : rawDocumentTitle;
    
    // Debug: Show received documentType
    console.log(`[GUI API] Received documentType: ${JSON.stringify(documentType)}`);
    console.log(`[GUI API] documentType type: ${typeof documentType}`);
    console.log(`[GUI API] documentType === null: ${documentType === null}`);
    console.log(`[GUI API] documentType === "": ${documentType === ""}`);

    // 驗證必要欄位
    if (!apiKey) {
      return res.status(400).json({
        success: false,
        error: "Missing apiKey"
      });
    }

    if (!chunks || !Array.isArray(chunks) || chunks.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Missing or empty chunks array"
      });
    }

    // 驗證 API 金鑰
    const config = await db.getCloudKnowledgeBaseConfigByApiKey(apiKey);
    if (!config || config.isActive !== 1) {
      return res.status(401).json({
        success: false,
        error: "Invalid or inactive API key"
      });
    }

    const userId = config.userId;
    const uploadBatchId = crypto.randomBytes(16).toString("hex");

    console.log(`[GUI API] User ID: ${userId}, Batch ID: ${uploadBatchId}`);
    console.log(`[GUI API] Uploading ${chunks.length} chunks`);

    // 批次插入 chunks
    const insertedChunks = [];

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      
      console.log(`[GUI API] Processing chunk ${i}:`);
      console.log(`[GUI API]   - text length: ${chunk.text?.length || 0}`);
      console.log(`[GUI API]   - embedding length: ${chunk.embedding?.length || 0}`);
      console.log(`[GUI API]   - metadata: ${JSON.stringify(chunk.metadata)}`);
      
      const chunkHash = crypto
        .createHash("sha256")
        .update(chunk.text)
        .digest("hex");

      // 如果沒有提供 embedding，則自動生成
      let embedding = chunk.embedding;
      if (!embedding || embedding.length === 0) {
        console.log(`[GUI API] Generating embedding for chunk ${i}...`);
        embedding = await generateEmbedding(chunk.text);
      }
      
      console.log(`[GUI API]   - final embedding length: ${embedding.length}`);
      console.log(`[GUI API]   - embedding JSON length: ${JSON.stringify(embedding).length}`);

      try {
        const finalDocType = documentType && documentType.trim() !== "" ? documentType : null;
        console.log(`[GUI API] Chunk ${i} - finalDocType: ${JSON.stringify(finalDocType)}`);
        
        const chunkData = {
          userId,
          documentId: documentId || null,
          documentTitle: documentTitle || null,
          documentType: finalDocType,
          chunkText: chunk.text,
          chunkIndex: chunk.index ?? i,
          chunkHash,
          embedding: JSON.stringify(embedding),
          embeddingModel: embeddingModel || "paraphrase-multilingual-MiniLM-L12-v2",
          metadata: chunk.metadata ? JSON.stringify(chunk.metadata) : null,
          uploadBatchId,
        };
        
        console.log(`[GUI API]   - chunkData keys: ${Object.keys(chunkData).join(", ")}`);
        
        const chunkId = await db.createKnowledgeChunk(chunkData);
        
        console.log(`[GUI API]   - chunk ${i} inserted with ID: ${chunkId}`);
        insertedChunks.push(chunkId);
      } catch (chunkError) {
        console.error(`[GUI API] Error inserting chunk ${i}:`, chunkError);
        console.error(`[GUI API] Chunk data:`, {
          textLength: chunk.text?.length,
          embeddingLength: embedding.length,
          embeddingJSONLength: JSON.stringify(embedding).length,
          documentId,
          documentTitle,
          documentType,
        });
        throw chunkError; // 重新拋出錯誤，讓外層 catch 處理
      }
    }

    // 記錄上傳歷史
    await db.createKnowledgeUploadHistory({
      userId,
      uploadBatchId,
      documentId: documentId || null,
      documentTitle: documentTitle || null,
      chunksCount: chunks.length,
      totalSize: JSON.stringify(chunks).length,
      status: "success",
    });

    // 更新統計資訊
    await db.updateCloudKnowledgeBaseConfig(config.id, {
      totalUploads: config.totalUploads + 1,
      totalChunks: config.totalChunks + chunks.length,
      lastUsedAt: new Date(),
    });

    console.log(`[GUI API] Upload successful: ${insertedChunks.length} chunks inserted`);

    return res.status(200).json({
      success: true,
      uploadBatchId,
      insertedChunks,
      message: `Successfully uploaded ${chunks.length} chunks`,
    });
  } catch (error) {
    console.error("[GUI API] Upload error:", error);
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Internal server error",
    });
  }
});

/**
 * GET /api/gui/health
 * 健康檢查端點
 */
router.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "GUI API is healthy",
    timestamp: new Date().toISOString(),
  });
});

export default router;
