"""
dots.ocr 服務 - OCR 引擎核心模組
使用 PaddleOCR 進行文字識別
"""

import os
from typing import List, Dict, Optional, Tuple
from pathlib import Path
import logging

try:
    from paddleocr import PaddleOCR
    PADDLEOCR_AVAILABLE = True
except ImportError:
    PADDLEOCR_AVAILABLE = False
    logging.warning("PaddleOCR not available, will use fallback mode")


class OCREngine:
    """OCR 引擎類別"""
    
    def __init__(
        self,
        use_gpu: bool = True,
        lang: str = "ch",
        use_angle_cls: bool = True,
        det_db_thresh: float = 0.3,
        det_db_box_thresh: float = 0.5,
    ):
        """
        初始化 OCR 引擎
        
        Args:
            use_gpu: 是否使用 GPU
            lang: 語言，'ch' 為中英文混合，'en' 為英文
            use_angle_cls: 是否使用方向分類器
            det_db_thresh: 檢測閾值
            det_db_box_thresh: 檢測框閾值
        """
        self.use_gpu = use_gpu
        self.lang = lang
        self.logger = logging.getLogger(__name__)
        
        if not PADDLEOCR_AVAILABLE:
            self.logger.error("PaddleOCR is not installed!")
            self.ocr = None
            return
        
        try:
            self.logger.info(f"Initializing PaddleOCR (GPU: {use_gpu}, Lang: {lang})")
            self.ocr = PaddleOCR(
                use_angle_cls=use_angle_cls,
                lang=lang,
                use_gpu=use_gpu,
                det_db_thresh=det_db_thresh,
                det_db_box_thresh=det_db_box_thresh,
                show_log=False,
            )
            self.logger.info("PaddleOCR initialized successfully")
        except Exception as e:
            self.logger.error(f"Failed to initialize PaddleOCR: {e}")
            self.ocr = None
    
    def is_available(self) -> bool:
        """檢查 OCR 引擎是否可用"""
        return self.ocr is not None
    
    def process_image(
        self,
        image_path: str,
        output_format: str = "text"
    ) -> Dict:
        """
        處理單張圖片
        
        Args:
            image_path: 圖片路徑
            output_format: 輸出格式 (text, json, markdown)
        
        Returns:
            處理結果字典
        """
        if not self.is_available():
            return {
                "success": False,
                "error": "OCR engine not available",
                "text": "",
                "boxes": []
            }
        
        try:
            self.logger.info(f"Processing image: {image_path}")
            
            # 執行 OCR
            result = self.ocr.ocr(image_path, cls=True)
            
            if not result or not result[0]:
                return {
                    "success": True,
                    "text": "",
                    "boxes": [],
                    "line_count": 0
                }
            
            # 解析結果
            boxes = []
            texts = []
            
            for line in result[0]:
                if line:
                    box = line[0]  # 座標
                    text_info = line[1]  # (文字, 信心度)
                    text = text_info[0]
                    confidence = text_info[1]
                    
                    boxes.append({
                        "box": box,
                        "text": text,
                        "confidence": float(confidence)
                    })
                    texts.append(text)
            
            # 組合文字
            full_text = "\n".join(texts)
            
            # 根據格式輸出
            formatted_output = self._format_output(boxes, full_text, output_format)
            
            return {
                "success": True,
                "text": full_text,
                "formatted_output": formatted_output,
                "boxes": boxes,
                "line_count": len(texts)
            }
            
        except Exception as e:
            self.logger.error(f"Error processing image: {e}")
            return {
                "success": False,
                "error": str(e),
                "text": "",
                "boxes": []
            }
    
    def _format_output(
        self,
        boxes: List[Dict],
        text: str,
        output_format: str
    ) -> str:
        """
        格式化輸出
        
        Args:
            boxes: 文字框列表
            text: 純文字
            output_format: 輸出格式
        
        Returns:
            格式化後的文字
        """
        if output_format == "text":
            return text
        
        elif output_format == "markdown":
            # Markdown 格式
            lines = []
            lines.append("# OCR 識別結果\n")
            lines.append(text)
            lines.append(f"\n---\n")
            lines.append(f"**識別行數：** {len(boxes)}\n")
            return "\n".join(lines)
        
        elif output_format == "json":
            # JSON 格式已在 boxes 中
            return text
        
        elif output_format == "latex":
            # LaTeX 格式
            lines = []
            lines.append("\\documentclass{article}")
            lines.append("\\usepackage{xeCJK}")
            lines.append("\\begin{document}\n")
            lines.append(text.replace("\n", "\\\\\n"))
            lines.append("\n\\end{document}")
            return "\n".join(lines)
        
        return text
    
    def get_engine_info(self) -> Dict:
        """獲取引擎資訊"""
        return {
            "engine": "PaddleOCR",
            "available": self.is_available(),
            "use_gpu": self.use_gpu,
            "lang": self.lang,
            "version": "2.7.0+"
        }


class OCRBatchProcessor:
    """批次 OCR 處理器"""
    
    def __init__(self, ocr_engine: OCREngine):
        """
        初始化批次處理器
        
        Args:
            ocr_engine: OCR 引擎實例
        """
        self.ocr_engine = ocr_engine
        self.logger = logging.getLogger(__name__)
    
    def process_images(
        self,
        image_paths: List[str],
        output_format: str = "text",
        progress_callback: Optional[callable] = None
    ) -> List[Dict]:
        """
        批次處理多張圖片
        
        Args:
            image_paths: 圖片路徑列表
            output_format: 輸出格式
            progress_callback: 進度回調函數
        
        Returns:
            處理結果列表
        """
        results = []
        total = len(image_paths)
        
        for i, image_path in enumerate(image_paths):
            self.logger.info(f"Processing {i+1}/{total}: {image_path}")
            
            result = self.ocr_engine.process_image(image_path, output_format)
            result["image_path"] = image_path
            result["index"] = i
            results.append(result)
            
            if progress_callback:
                progress_callback(i + 1, total)
        
        return results
    
    def merge_results(
        self,
        results: List[Dict],
        output_format: str = "text"
    ) -> str:
        """
        合併多個結果
        
        Args:
            results: 結果列表
            output_format: 輸出格式
        
        Returns:
            合併後的文字
        """
        if output_format == "text":
            texts = [r.get("text", "") for r in results if r.get("success")]
            return "\n\n".join(texts)
        
        elif output_format == "markdown":
            lines = ["# OCR 識別結果\n"]
            for i, r in enumerate(results):
                if r.get("success"):
                    lines.append(f"## 第 {i+1} 頁\n")
                    lines.append(r.get("text", ""))
                    lines.append("\n---\n")
            return "\n".join(lines)
        
        elif output_format == "json":
            # JSON 格式保持結構
            return results
        
        elif output_format == "latex":
            lines = [
                "\\documentclass{article}",
                "\\usepackage{xeCJK}",
                "\\begin{document}\n"
            ]
            for i, r in enumerate(results):
                if r.get("success"):
                    lines.append(f"\\section{{第 {i+1} 頁}}\n")
                    text = r.get("text", "").replace("\n", "\\\\\n")
                    lines.append(text)
                    lines.append("\n")
            lines.append("\\end{document}")
            return "\n".join(lines)
        
        return ""
