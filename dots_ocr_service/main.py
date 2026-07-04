"""
dots.ocr 服務 - FastAPI 主程式
提供 OCR REST API 服務
"""

import os
import logging
import time
from pathlib import Path
from typing import Optional, List
import tempfile
import shutil

from fastapi import FastAPI, File, UploadFile, Form, HTTPException, BackgroundTasks
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from core.ocr_engine import OCREngine
from core.pdf_processor import PDFProcessor

# 設定日誌
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# 建立 FastAPI 應用
app = FastAPI(
    title="dots.ocr API",
    description="本地端 OCR 服務，支援 PDF 和圖片的文字識別",
    version="1.0.0"
)

# CORS 設定
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 全域變數
ocr_engine: Optional[OCREngine] = None
pdf_processor: Optional[PDFProcessor] = None
temp_dir = tempfile.mkdtemp(prefix="dots_ocr_")

# 回應模型
class HealthResponse(BaseModel):
    status: str
    engine: str
    gpu_available: bool
    version: str

class OCRResponse(BaseModel):
    success: bool
    text: str
    formatted_output: Optional[str] = None
    page_count: Optional[int] = None
    processing_time: float
    error: Optional[str] = None


@app.on_event("startup")
async def startup_event():
    """啟動時初始化 OCR 引擎"""
    global ocr_engine, pdf_processor
    
    logger.info("Initializing dots.ocr service...")
    
    try:
        # 檢查是否有 GPU
        use_gpu = True
        try:
            import torch
            use_gpu = torch.cuda.is_available()
            if use_gpu:
                logger.info(f"GPU detected: {torch.cuda.get_device_name(0)}")
        except ImportError:
            logger.warning("PyTorch not available, using CPU")
            use_gpu = False
        
        # 初始化 OCR 引擎
        ocr_engine = OCREngine(
            use_gpu=use_gpu,
            lang="ch",  # 中英文混合
            use_angle_cls=True
        )
        
        # 初始化 PDF 處理器
        pdf_processor = PDFProcessor(
            ocr_engine=ocr_engine,
            dpi=300,
            temp_dir=temp_dir
        )
        
        if ocr_engine.is_available():
            logger.info("dots.ocr service initialized successfully")
        else:
            logger.error("OCR engine initialization failed")
            
    except Exception as e:
        logger.error(f"Failed to initialize service: {e}")
        raise


@app.on_event("shutdown")
async def shutdown_event():
    """關閉時清理資源"""
    logger.info("Shutting down dots.ocr service...")
    
    # 清理臨時目錄
    try:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
            logger.info(f"Cleaned up temp directory: {temp_dir}")
    except Exception as e:
        logger.error(f"Error cleaning up temp directory: {e}")


@app.get("/", response_model=dict)
async def root():
    """根端點"""
    return {
        "service": "dots.ocr",
        "version": "1.0.0",
        "status": "running",
        "endpoints": {
            "health": "/health",
            "ocr_image": "/ocr/image",
            "ocr_pdf": "/ocr/pdf"
        }
    }


@app.get("/health", response_model=HealthResponse)
async def health_check():
    """健康檢查端點"""
    if ocr_engine is None:
        raise HTTPException(status_code=503, detail="OCR engine not initialized")
    
    engine_info = ocr_engine.get_engine_info()
    
    return HealthResponse(
        status="healthy" if ocr_engine.is_available() else "unavailable",
        engine=engine_info.get("engine", "unknown"),
        gpu_available=engine_info.get("use_gpu", False),
        version=engine_info.get("version", "unknown")
    )


@app.post("/ocr/image", response_model=OCRResponse)
async def ocr_image(
    file: UploadFile = File(...),
    output_format: str = Form("text"),
    background_tasks: BackgroundTasks = BackgroundTasks()
):
    """
    處理單張圖片的 OCR
    
    Args:
        file: 上傳的圖片檔案
        output_format: 輸出格式 (text, markdown, json, latex)
    
    Returns:
        OCR 結果
    """
    if ocr_engine is None or not ocr_engine.is_available():
        raise HTTPException(status_code=503, detail="OCR engine not available")
    
    start_time = time.time()
    temp_file_path = None
    
    try:
        # 儲存上傳的檔案
        temp_file_path = os.path.join(temp_dir, file.filename)
        with open(temp_file_path, "wb") as f:
            content = await file.read()
            f.write(content)
        
        logger.info(f"Processing image: {file.filename}")
        
        # 執行 OCR
        result = ocr_engine.process_image(temp_file_path, output_format)
        
        processing_time = time.time() - start_time
        
        # 背景任務：清理臨時檔案
        background_tasks.add_task(cleanup_file, temp_file_path)
        
        if result.get("success"):
            return OCRResponse(
                success=True,
                text=result.get("text", ""),
                formatted_output=result.get("formatted_output"),
                page_count=1,
                processing_time=processing_time
            )
        else:
            return OCRResponse(
                success=False,
                text="",
                processing_time=processing_time,
                error=result.get("error", "Unknown error")
            )
    
    except Exception as e:
        logger.error(f"Error processing image: {e}")
        processing_time = time.time() - start_time
        
        # 清理檔案
        if temp_file_path and os.path.exists(temp_file_path):
            background_tasks.add_task(cleanup_file, temp_file_path)
        
        return OCRResponse(
            success=False,
            text="",
            processing_time=processing_time,
            error=str(e)
        )


@app.post("/ocr/pdf", response_model=OCRResponse)
async def ocr_pdf(
    file: UploadFile = File(...),
    output_format: str = Form("text"),
    background_tasks: BackgroundTasks = BackgroundTasks()
):
    """
    處理 PDF 檔案的 OCR
    
    Args:
        file: 上傳的 PDF 檔案
        output_format: 輸出格式 (text, markdown, json, latex)
    
    Returns:
        OCR 結果
    """
    if pdf_processor is None or not pdf_processor.is_available():
        raise HTTPException(status_code=503, detail="PDF processor not available")
    
    start_time = time.time()
    temp_file_path = None
    
    try:
        # 儲存上傳的檔案
        temp_file_path = os.path.join(temp_dir, file.filename)
        with open(temp_file_path, "wb") as f:
            content = await file.read()
            f.write(content)
        
        logger.info(f"Processing PDF: {file.filename}")
        
        # 執行 PDF OCR
        result = pdf_processor.process_pdf(temp_file_path, output_format)
        
        processing_time = time.time() - start_time
        
        # 背景任務：清理臨時檔案
        background_tasks.add_task(cleanup_file, temp_file_path)
        
        if result.get("success"):
            return OCRResponse(
                success=True,
                text=result.get("text", ""),
                formatted_output=result.get("text"),  # 已經格式化
                page_count=result.get("page_count"),
                processing_time=processing_time
            )
        else:
            return OCRResponse(
                success=False,
                text="",
                processing_time=processing_time,
                error=result.get("error", "Unknown error")
            )
    
    except Exception as e:
        logger.error(f"Error processing PDF: {e}")
        processing_time = time.time() - start_time
        
        # 清理檔案
        if temp_file_path and os.path.exists(temp_file_path):
            background_tasks.add_task(cleanup_file, temp_file_path)
        
        return OCRResponse(
            success=False,
            text="",
            processing_time=processing_time,
            error=str(e)
        )


def cleanup_file(file_path: str):
    """清理臨時檔案"""
    try:
        if os.path.exists(file_path):
            os.remove(file_path)
            logger.info(f"Cleaned up file: {file_path}")
    except Exception as e:
        logger.error(f"Error cleaning up file {file_path}: {e}")


if __name__ == "__main__":
    import uvicorn
    
    # 啟動服務
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=8000,
        log_level="info"
    )
