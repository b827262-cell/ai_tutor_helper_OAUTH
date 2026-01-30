"""
OCR 處理模組
整合 dots.ocr API 進行文件識別
"""

import requests
import time
import base64
from pathlib import Path
from typing import Dict, List, Optional, Callable
from enum import Enum
from pdf2image import convert_from_path
from PIL import Image
import io


class OCRFormat(Enum):
    """OCR 輸出格式"""
    TEXT = "text"
    MARKDOWN = "markdown"
    JSON = "json"
    LATEX = "latex"


class OCRProcessor:
    """OCR 處理器"""
    
    def __init__(
        self,
        ocr_url: str = "http://localhost:8000",
        timeout: int = 300,
        max_retries: int = 3,
        retry_delay: int = 5
    ):
        """
        初始化 OCR 處理器
        
        Args:
            ocr_url: dots.ocr 服務 URL
            timeout: 請求超時時間（秒）
            max_retries: 最大重試次數
            retry_delay: 重試延遲（秒）
        """
        self.ocr_url = ocr_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max_retries
        self.retry_delay = retry_delay
        self.model_name = "rednote-hilab/dots.ocr"
    
    def check_service(self) -> bool:
        """
        檢查 OCR 服務是否可用
        
        Returns:
            服務是否可用
        """
        try:
            response = requests.get(
                f"{self.ocr_url}/health",
                timeout=5
            )
            return response.status_code == 200
        except Exception:
            return False
    
    def process_file(
        self,
        file_path: str,
        output_formats: List[OCRFormat],
        progress_callback: Optional[Callable[[str, int], None]] = None
    ) -> Dict[str, any]:
        """
        處理檔案進行 OCR 識別
        
        Args:
            file_path: 檔案路徑
            output_formats: 輸出格式列表
            progress_callback: 進度回調函數，接收 (message, percentage)
        
        Returns:
            處理結果字典 {
                "success": bool,
                "results": {format: content},
                "metadata": {...},
                "error": str (如果失敗)
            }
        """
        file_path = Path(file_path)
        
        # 驗證檔案
        if not file_path.exists():
            return {
                "success": False,
                "error": f"檔案不存在: {file_path}"
            }
        
        if not file_path.is_file():
            return {
                "success": False,
                "error": f"不是有效的檔案: {file_path}"
            }
        
        # 驗證檔案類型
        allowed_extensions = {".pdf", ".png", ".jpg", ".jpeg", ".tiff", ".bmp"}
        if file_path.suffix.lower() not in allowed_extensions:
            return {
                "success": False,
                "error": f"不支援的檔案類型: {file_path.suffix}"
            }
        
        # 驗證檔案大小（限制 100MB）
        file_size = file_path.stat().st_size
        max_size = 100 * 1024 * 1024  # 100MB
        if file_size > max_size:
            return {
                "success": False,
                "error": f"檔案過大: {file_size / 1024 / 1024:.2f} MB（限制 100 MB）"
            }
        
        # 處理每種格式
        results = {}
        total_formats = len(output_formats)
        
        for idx, format_enum in enumerate(output_formats):
            format_name = format_enum.value
            
            if progress_callback:
                progress = int((idx / total_formats) * 100)
                progress_callback(f"正在處理 {format_name} 格式...", progress)
            
            # 處理單一格式
            result = self._process_single_format(
                file_path,
                format_enum
            )
            
            if result["success"]:
                results[format_name] = result["content"]
            else:
                return {
                    "success": False,
                    "error": f"處理 {format_name} 格式失敗: {result.get('error', '未知錯誤')}"
                }
        
        if progress_callback:
            progress_callback("處理完成", 100)
        
        # 提取元數據
        metadata = self._extract_metadata(file_path, results)
        
        return {
            "success": True,
            "results": results,
            "metadata": metadata
        }
    
    def _process_single_format(
        self,
        file_path: Path,
        output_format: OCRFormat
    ) -> Dict[str, any]:
        """
        處理單一格式的 OCR
        
        Args:
            file_path: 檔案路徑
            output_format: 輸出格式
        
        Returns:
            處理結果 {"success": bool, "content": str, "error": str}
        """
        for attempt in range(self.max_retries):
            try:
                # 將檔案轉換為 base64 圖片
                image_data = self._file_to_base64(file_path)
                
                if not image_data:
                    return {
                        "success": False,
                        "error": "無法讀取檔案或轉換為圖片"
                    }
                
                # 根據格式構建提示詞
                prompt = self._build_prompt(output_format)
                
                # 準備 OpenAI 相容的請求
                payload = {
                    "model": self.model_name,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {
                                    "type": "text",
                                    "text": prompt
                                },
                                {
                                    "type": "image_url",
                                    "image_url": {
                                        "url": f"data:image/jpeg;base64,{image_data}"
                                    }
                                }
                            ]
                        }
                    ],
                    "max_tokens": 4096,
                    "temperature": 0.1
                }
                
                # 發送請求到 dots.ocr API
                response = requests.post(
                    f"{self.ocr_url}/v1/chat/completions",
                    json=payload,
                    timeout=self.timeout,
                    headers={"Content-Type": "application/json"}
                )
                
                # 檢查回應
                if response.status_code == 200:
                    result = response.json()
                    
                    # 提取內容
                    if "choices" in result and len(result["choices"]) > 0:
                        content = result["choices"][0]["message"]["content"]
                        return {
                            "success": True,
                            "content": content
                        }
                    else:
                        return {
                            "success": False,
                            "error": "API 回應格式錯誤"
                        }
                else:
                    error_msg = f"HTTP {response.status_code}"
                    try:
                        error_data = response.json()
                        error_msg = error_data.get("error", error_msg)
                    except:
                        pass
                    
                    # 如果是最後一次嘗試，返回錯誤
                    if attempt == self.max_retries - 1:
                        return {
                            "success": False,
                            "error": error_msg
                        }
                    
                    # 否則等待後重試
                    time.sleep(self.retry_delay)
            
            except requests.exceptions.Timeout:
                if attempt == self.max_retries - 1:
                    return {
                        "success": False,
                        "error": "請求超時"
                    }
                time.sleep(self.retry_delay)
            
            except Exception as e:
                if attempt == self.max_retries - 1:
                    return {
                        "success": False,
                        "error": f"處理失敗: {str(e)}"
                    }
                time.sleep(self.retry_delay)
        
        return {
            "success": False,
            "error": "達到最大重試次數"
        }
    
    def _file_to_base64(self, file_path: Path) -> Optional[str]:
        """
        將檔案轉換為 base64 編碼的圖片
        
        Args:
            file_path: 檔案路徑
        
        Returns:
            base64 編碼的圖片字串，失敗返回 None
        """
        try:
            if file_path.suffix.lower() == ".pdf":
                # PDF 轉圖片（只處理第一頁）
                images = convert_from_path(str(file_path), first_page=1, last_page=1, dpi=200)
                if not images:
                    return None
                
                # 將 PIL Image 轉為 base64
                img = images[0]
                buffered = io.BytesIO()
                img.save(buffered, format="JPEG", quality=95)
                img_bytes = buffered.getvalue()
                return base64.b64encode(img_bytes).decode('utf-8')
            else:
                # 直接讀取圖片檔案
                with open(file_path, "rb") as f:
                    img_bytes = f.read()
                return base64.b64encode(img_bytes).decode('utf-8')
        
        except Exception as e:
            print(f"轉換檔案失敗: {e}")
            return None
    
    def _build_prompt(self, output_format: OCRFormat) -> str:
        """
        根據輸出格式構建提示詞
        
        Args:
            output_format: 輸出格式
        
        Returns:
            提示詞字串
        """
        prompts = {
            OCRFormat.TEXT: "請識別這張圖片中的所有文字內容，以純文字格式輸出。保持原有的段落結構和排版。",
            OCRFormat.MARKDOWN: "請識別這張圖片中的所有文字內容，以 Markdown 格式輸出。包括標題、段落、列表、表格等結構。如果有數學公式，請使用 LaTeX 格式（$...$）。",
            OCRFormat.JSON: "請識別這張圖片中的所有文字內容，以 JSON 格式輸出。結構應包含：{'content': '文字內容', 'structure': {...}}。",
            OCRFormat.LATEX: "請識別這張圖片中的所有文字內容，以 LaTeX 格式輸出。特別注意數學公式、表格和特殊符號的正確標記。"
        }
        
        return prompts.get(output_format, prompts[OCRFormat.TEXT])
    
    def _extract_metadata(
        self,
        file_path: Path,
        results: Dict[str, str]
    ) -> Dict[str, any]:
        """
        提取元數據
        
        Args:
            file_path: 檔案路徑
            results: 處理結果
        
        Returns:
            元數據字典
        """
        metadata = {
            "source_file": str(file_path),
            "file_name": file_path.name,
            "file_size": file_path.stat().st_size,
            "file_type": file_path.suffix.lower(),
            "processed_time": time.strftime("%Y-%m-%d %H:%M:%S"),
            "formats": list(results.keys()),
            "total_length": sum(len(content) for content in results.values())
        }
        
        # 如果是 PDF，嘗試獲取頁數
        if file_path.suffix.lower() == ".pdf":
            try:
                from PyPDF2 import PdfReader
                reader = PdfReader(str(file_path))
                metadata["page_count"] = len(reader.pages)
            except:
                metadata["page_count"] = 1  # 預設為 1 頁
        else:
            metadata["page_count"] = 1
        
        return metadata
    
    def _get_mime_type(self, file_path: Path) -> str:
        """
        獲取檔案的 MIME 類型
        
        Args:
            file_path: 檔案路徑
        
        Returns:
            MIME 類型字串
        """
        mime_types = {
            ".pdf": "application/pdf",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".tiff": "image/tiff",
            ".bmp": "image/bmp"
        }
        
        return mime_types.get(file_path.suffix.lower(), "application/octet-stream")
