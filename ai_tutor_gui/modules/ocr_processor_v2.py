"""
OCR 處理模組 V2 - 支援多頁 PDF 處理
整合 dots.ocr API 進行文件識別
"""

import requests
import time
import base64
import json
from pathlib import Path
from typing import Dict, List, Optional, Callable
from enum import Enum
from pdf2image import convert_from_path
from PIL import Image
import io
from PyPDF2 import PdfReader


class OCRFormat(Enum):
    """OCR 輸出格式"""
    TEXT = "text"
    MARKDOWN = "markdown"
    JSON = "json"
    LATEX = "latex"


class OCRProcessorV2:
    """OCR 處理器 V2 - 支援多頁處理"""
    
    def __init__(
        self,
        ocr_url: str = "http://localhost:8000",
        timeout: int = 300,
        max_retries: int = 3,
        retry_delay: int = 5,
        dpi: int = 200,
        max_pages: Optional[int] = None
    ):
        """
        初始化 OCR 處理器
        
        Args:
            ocr_url: dots.ocr 服務 URL
            timeout: 請求超時時間（秒）
            max_retries: 最大重試次數
            retry_delay: 重試延遲（秒）
            dpi: PDF 轉圖片的 DPI（解析度）
            max_pages: 最大處理頁數（None 表示處理所有頁面）
        """
        self.ocr_url = ocr_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max_retries
        self.retry_delay = retry_delay
        self.dpi = dpi
        self.max_pages = max_pages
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
                "pages": [{page_number, text}],  # 新增：逐頁結果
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
        
        # 驗證檔案大小（限制 500MB）
        file_size = file_path.stat().st_size
        max_size = 500 * 1024 * 1024  # 500MB
        if file_size > max_size:
            return {
                "success": False,
                "error": f"檔案過大: {file_size / 1024 / 1024:.2f} MB（限制 500 MB）"
            }
        
        # 處理每種格式
        results = {}
        pages_data = []
        total_formats = len(output_formats)
        
        for idx, format_enum in enumerate(output_formats):
            format_name = format_enum.value
            
            if progress_callback:
                progress = int((idx / total_formats) * 100)
                progress_callback(f"正在處理 {format_name} 格式...", progress)
            
            # 處理單一格式（支援多頁）
            result = self._process_single_format_multipage(
                file_path,
                format_enum,
                progress_callback
            )
            
            if result["success"]:
                results[format_name] = result["content"]
                if "pages" in result:
                    pages_data = result["pages"]
            else:
                return {
                    "success": False,
                    "error": f"處理 {format_name} 格式失敗: {result.get('error', '未知錯誤')}"
                }
        
        if progress_callback:
            progress_callback("處理完成", 100)
        
        # 提取元數據
        metadata = self._extract_metadata(file_path, results, pages_data)
        
        return {
            "success": True,
            "results": results,
            "metadata": metadata,
            "pages": pages_data
        }
    
    def _process_single_format_multipage(
        self,
        file_path: Path,
        output_format: OCRFormat,
        progress_callback: Optional[Callable[[str, int], None]] = None
    ) -> Dict[str, any]:
        """
        處理單一格式的 OCR（支援多頁）
        
        Args:
            file_path: 檔案路徑
            output_format: 輸出格式
            progress_callback: 進度回調
        
        Returns:
            處理結果 {"success": bool, "content": str, "pages": [...], "error": str}
        """
        try:
            # 如果是圖片檔案，直接處理
            if file_path.suffix.lower() != ".pdf":
                return self._process_single_page(file_path, output_format, 1)
            
            # PDF 檔案：獲取總頁數
            try:
                pdf_reader = PdfReader(str(file_path))
                total_pages = len(pdf_reader.pages)
            except:
                total_pages = None
            
            # 如果無法獲取頁數，嘗試轉換所有頁面
            if total_pages is None:
                images = convert_from_path(str(file_path), dpi=self.dpi)
                total_pages = len(images)
            
            # 限制處理頁數
            if self.max_pages:
                total_pages = min(total_pages, self.max_pages)
            
            if progress_callback:
                progress_callback(f"PDF 共 {total_pages} 頁，開始逐頁處理...", 0)
            
            # 逐頁處理
            pages_results = []
            all_content = []
            
            for page_num in range(1, total_pages + 1):
                if progress_callback:
                    progress = int((page_num / total_pages) * 100)
                    progress_callback(f"正在處理第 {page_num}/{total_pages} 頁...", progress)
                
                # 轉換單頁為圖片
                try:
                    images = convert_from_path(
                        str(file_path),
                        first_page=page_num,
                        last_page=page_num,
                        dpi=self.dpi
                    )
                    
                    if not images:
                        pages_results.append({
                            "page_number": page_num,
                            "text": "[識別失敗]",
                            "success": False
                        })
                        continue
                    
                    # 將圖片轉為 base64
                    img = images[0]
                    buffered = io.BytesIO()
                    img.save(buffered, format="JPEG", quality=95)
                    img_bytes = buffered.getvalue()
                    image_data = base64.b64encode(img_bytes).decode('utf-8')
                    
                    # 調用 OCR API
                    page_result = self._call_ocr_api(image_data, output_format)
                    
                    if page_result["success"]:
                        content = page_result["content"]
                        pages_results.append({
                            "page_number": page_num,
                            "text": content,
                            "success": True
                        })
                        all_content.append(f"\n\n--- 第 {page_num} 頁 ---\n\n{content}")
                    else:
                        pages_results.append({
                            "page_number": page_num,
                            "text": "[識別失敗]",
                            "success": False,
                            "error": page_result.get("error")
                        })
                
                except Exception as e:
                    pages_results.append({
                        "page_number": page_num,
                        "text": "[識別失敗]",
                        "success": False,
                        "error": str(e)
                    })
            
            # 合併所有頁面的內容
            combined_content = "\n".join(all_content)
            
            return {
                "success": True,
                "content": combined_content,
                "pages": pages_results
            }
        
        except Exception as e:
            return {
                "success": False,
                "error": f"多頁處理失敗: {str(e)}"
            }
    
    def _process_single_page(
        self,
        file_path: Path,
        output_format: OCRFormat,
        page_number: int = 1
    ) -> Dict[str, any]:
        """
        處理單一頁面
        
        Args:
            file_path: 檔案路徑
            output_format: 輸出格式
            page_number: 頁碼
        
        Returns:
            處理結果
        """
        for attempt in range(self.max_retries):
            try:
                # 將檔案轉換為 base64
                image_data = self._file_to_base64(file_path)
                
                if not image_data:
                    return {
                        "success": False,
                        "error": "無法讀取檔案或轉換為圖片"
                    }
                
                # 調用 OCR API
                return self._call_ocr_api(image_data, output_format)
            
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
    
    def _call_ocr_api(
        self,
        image_data: str,
        output_format: OCRFormat
    ) -> Dict[str, any]:
        """
        調用 OCR API
        
        Args:
            image_data: base64 編碼的圖片
            output_format: 輸出格式
        
        Returns:
            API 回應結果
        """
        for attempt in range(self.max_retries):
            try:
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
                        error_msg = error_data.get("message", error_msg)
                    except:
                        pass
                    
                    return {
                        "success": False,
                        "error": error_msg
                    }
            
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
                        "error": f"API 調用失敗: {str(e)}"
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
                # PDF 轉圖片（只處理第一頁，用於單頁模式）
                images = convert_from_path(str(file_path), first_page=1, last_page=1, dpi=self.dpi)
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
            OCRFormat.TEXT: "請完整識別這張圖片中的所有文字內容，以純文字格式輸出。保持原有的段落結構和排版。不要遺漏任何內容。",
            OCRFormat.MARKDOWN: "請完整識別這張圖片中的所有文字內容，以 Markdown 格式輸出。包括標題、段落、列表、表格等結構。如果有數學公式，請使用 LaTeX 格式（$...$）。不要遺漏任何內容。",
            OCRFormat.JSON: "請完整識別這張圖片中的所有文字內容，以 JSON 格式輸出。結構應包含：{'content': '文字內容', 'structure': {...}}。不要遺漏任何內容。",
            OCRFormat.LATEX: "請完整識別這張圖片中的所有文字內容，以 LaTeX 格式輸出。特別注意數學公式、表格和特殊符號的正確標記。不要遺漏任何內容。"
        }
        
        return prompts.get(output_format, prompts[OCRFormat.TEXT])
    
    def _extract_metadata(
        self,
        file_path: Path,
        results: Dict[str, str],
        pages_data: List[Dict]
    ) -> Dict[str, any]:
        """
        提取元數據
        
        Args:
            file_path: 檔案路徑
            results: 處理結果
            pages_data: 逐頁資料
        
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
            "total_length": sum(len(content) for content in results.values()),
            "total_pages": len(pages_data),
            "successful_pages": sum(1 for page in pages_data if page.get("success", False)),
            "failed_pages": sum(1 for page in pages_data if not page.get("success", False))
        }
        
        return metadata
