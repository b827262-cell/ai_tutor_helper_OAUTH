"""
dots.ocr 服務 - PDF 處理模組
將 PDF 轉換為圖片並進行 OCR
"""

import os
import logging
from pathlib import Path
from typing import List, Dict, Optional
import tempfile

try:
    from pdf2image import convert_from_path
    PDF2IMAGE_AVAILABLE = True
except ImportError:
    PDF2IMAGE_AVAILABLE = False
    logging.warning("pdf2image not available")

from .ocr_engine import OCREngine, OCRBatchProcessor


class PDFProcessor:
    """PDF 處理器"""
    
    def __init__(
        self,
        ocr_engine: OCREngine,
        dpi: int = 300,
        temp_dir: Optional[str] = None
    ):
        """
        初始化 PDF 處理器
        
        Args:
            ocr_engine: OCR 引擎實例
            dpi: PDF 轉圖片的 DPI
            temp_dir: 臨時檔案目錄
        """
        self.ocr_engine = ocr_engine
        self.batch_processor = OCRBatchProcessor(ocr_engine)
        self.dpi = dpi
        self.temp_dir = temp_dir or tempfile.gettempdir()
        self.logger = logging.getLogger(__name__)
    
    def is_available(self) -> bool:
        """檢查 PDF 處理器是否可用"""
        return PDF2IMAGE_AVAILABLE and self.ocr_engine.is_available()
    
    def pdf_to_images(
        self,
        pdf_path: str,
        output_dir: Optional[str] = None
    ) -> List[str]:
        """
        將 PDF 轉換為圖片
        
        Args:
            pdf_path: PDF 檔案路徑
            output_dir: 輸出目錄（可選）
        
        Returns:
            圖片路徑列表
        """
        if not PDF2IMAGE_AVAILABLE:
            raise RuntimeError("pdf2image is not installed")
        
        try:
            self.logger.info(f"Converting PDF to images: {pdf_path}")
            
            # 使用臨時目錄或指定目錄
            if output_dir is None:
                output_dir = os.path.join(self.temp_dir, "pdf_images")
            
            os.makedirs(output_dir, exist_ok=True)
            
            # 轉換 PDF 為圖片
            images = convert_from_path(
                pdf_path,
                dpi=self.dpi,
                output_folder=output_dir,
                fmt="png"
            )
            
            # 儲存圖片並返回路徑
            image_paths = []
            pdf_name = Path(pdf_path).stem
            
            for i, image in enumerate(images):
                image_path = os.path.join(output_dir, f"{pdf_name}_page_{i+1}.png")
                image.save(image_path, "PNG")
                image_paths.append(image_path)
                self.logger.info(f"Saved page {i+1} to {image_path}")
            
            return image_paths
            
        except Exception as e:
            self.logger.error(f"Error converting PDF to images: {e}")
            raise
    
    def process_pdf(
        self,
        pdf_path: str,
        output_format: str = "text",
        progress_callback: Optional[callable] = None
    ) -> Dict:
        """
        處理 PDF 檔案
        
        Args:
            pdf_path: PDF 檔案路徑
            output_format: 輸出格式 (text, json, markdown, latex)
            progress_callback: 進度回調函數
        
        Returns:
            處理結果字典
        """
        if not self.is_available():
            return {
                "success": False,
                "error": "PDF processor not available",
                "text": "",
                "pages": []
            }
        
        try:
            self.logger.info(f"Processing PDF: {pdf_path}")
            
            # 步驟 1: 轉換 PDF 為圖片
            if progress_callback:
                progress_callback("Converting PDF to images...", 0, 100)
            
            image_paths = self.pdf_to_images(pdf_path)
            total_pages = len(image_paths)
            
            self.logger.info(f"PDF converted to {total_pages} images")
            
            # 步驟 2: OCR 處理每一頁
            if progress_callback:
                progress_callback("Processing OCR...", 10, 100)
            
            def ocr_progress(current, total):
                if progress_callback:
                    percent = 10 + int((current / total) * 80)
                    progress_callback(f"OCR processing page {current}/{total}", percent, 100)
            
            results = self.batch_processor.process_images(
                image_paths,
                output_format=output_format,
                progress_callback=ocr_progress
            )
            
            # 步驟 3: 合併結果
            if progress_callback:
                progress_callback("Merging results...", 90, 100)
            
            merged_text = self.batch_processor.merge_results(results, output_format)
            
            # 清理臨時圖片（可選）
            # for img_path in image_paths:
            #     try:
            #         os.remove(img_path)
            #     except:
            #         pass
            
            if progress_callback:
                progress_callback("Completed", 100, 100)
            
            return {
                "success": True,
                "text": merged_text,
                "pages": results,
                "page_count": total_pages,
                "output_format": output_format
            }
            
        except Exception as e:
            self.logger.error(f"Error processing PDF: {e}")
            return {
                "success": False,
                "error": str(e),
                "text": "",
                "pages": []
            }
    
    def get_pdf_info(self, pdf_path: str) -> Dict:
        """
        獲取 PDF 資訊
        
        Args:
            pdf_path: PDF 檔案路徑
        
        Returns:
            PDF 資訊字典
        """
        try:
            from PyPDF2 import PdfReader
            
            reader = PdfReader(pdf_path)
            
            return {
                "success": True,
                "page_count": len(reader.pages),
                "file_size": os.path.getsize(pdf_path),
                "file_name": os.path.basename(pdf_path)
            }
        except ImportError:
            # 如果 PyPDF2 不可用，使用簡單的檔案資訊
            return {
                "success": True,
                "page_count": None,
                "file_size": os.path.getsize(pdf_path),
                "file_name": os.path.basename(pdf_path)
            }
        except Exception as e:
            self.logger.error(f"Error getting PDF info: {e}")
            return {
                "success": False,
                "error": str(e)
            }
