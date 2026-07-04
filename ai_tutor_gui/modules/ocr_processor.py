"""
OCR 處理模組
整合 dots.ocr API 進行文件識別
支援完整的多頁 PDF 處理
"""

import requests
import time
import base64
import json
import os
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Callable, Tuple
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
    """OCR 處理器 - 支援完整多頁處理"""
    
    def __init__(
        self,
        ocr_url: str = "http://localhost:8000",
        timeout: int = 300,
        max_retries: int = 3,
        retry_delay: int = 5,
        dpi: int = 200,
        max_tokens: int = 2048
    ):
        """
        初始化 OCR 處理器
        
        Args:
            ocr_url: dots.ocr 服務 URL
            timeout: 請求超時時間（秒）
            max_retries: 最大重試次數
            retry_delay: 重試延遲（秒）
            dpi: PDF 轉圖片的 DPI（解析度）
        """
        self.ocr_url = ocr_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max_retries
        self.retry_delay = retry_delay
        self.dpi = dpi
        self.max_tokens = max_tokens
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
        progress_callback: Optional[Callable[[str, int], None]] = None,
        page_range: Optional[Tuple[int, int]] = None
    ) -> Dict[str, any]:
        """
        處理檔案進行 OCR 識別（支援完整多頁 PDF）
        
        Args:
            file_path: 檔案路徑
            output_formats: 輸出格式列表
            progress_callback: 進度回調函數，接收 (message, percentage)
        
        Returns:
            處理結果字典 {
                "success": bool,
                "results": {format: content},
                "metadata": {...},
                "pages": [{page_number, text}],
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
                base_progress = int((idx / total_formats) * 100)
                progress_callback(f"正在處理 {format_name} 格式...", base_progress)
            
            # 處理單一格式（支援多頁）
            result = self._process_multipage_pdf(
                file_path,
                format_enum,
                lambda msg, prog: progress_callback(
                    msg,
                    base_progress + int(prog * (100 / total_formats) / 100)
                ) if progress_callback else None,
                page_range=page_range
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
    
    def _process_multipage_pdf(
        self,
        file_path: Path,
        output_format: OCRFormat,
        progress_callback: Optional[Callable[[str, int], None]] = None,
        page_range: Optional[Tuple[int, int]] = None
    ) -> Dict[str, any]:
        """
        處理多頁 PDF（核心邏輯）
        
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
                if page_range and page_range != (1, 1):
                    return {
                        "success": False,
                        "error": "Page range is only supported for PDF files"
                    }
                result = self._process_single_image(file_path, output_format, 1)
                if result["success"]:
                    return {
                        "success": True,
                        "content": result["content"],
                        "pages": [{"page_number": 1, "text": result["content"], "success": True}]
                    }
                else:
                    return result
            
            # PDF 檔案：轉換為圖片
            if progress_callback:
                progress_callback("正在轉換 PDF 為圖片...", 0)
            
            try:
                convert_kwargs = {"dpi": self.dpi}
                first_page = 1
                if page_range:
                    start_page, end_page = page_range
                    if start_page < 1 or end_page < start_page:
                        return {
                            "success": False,
                            "error": f"Invalid page range: {start_page}-{end_page}"
                        }
                    first_page = start_page
                    convert_kwargs["first_page"] = start_page
                    convert_kwargs["last_page"] = end_page

                images = convert_from_path(str(file_path), **convert_kwargs)
                total_pages = len(images)
            except Exception as e:
                return {
                    "success": False,
                    "error": f"PDF 轉換失敗: {str(e)}"
                }
            
            if progress_callback:
                progress_callback(f"PDF 共 {total_pages} 頁，開始逐頁識別...", 5)
            
            # 逐頁處理
            pages_results = []
            all_content = []
            temp_files = []
            
            for processed_index, image in enumerate(images, 1):
                page_num = first_page + processed_index - 1
                if progress_callback:
                    progress = 5 + int((processed_index / total_pages) * 90)
                    progress_callback(f"OCR PDF page {page_num} ({processed_index}/{total_pages})...", progress)
                
                try:
                    # 保存臨時圖片
                    with tempfile.NamedTemporaryFile(
                        suffix=".png",
                        delete=False,
                        dir=tempfile.gettempdir()
                    ) as temp_file:
                        temp_path = temp_file.name
                        image.save(temp_path, "PNG")
                        temp_files.append(temp_path)
                    
                    # OCR 識別
                    page_result = self._process_single_image(
                        Path(temp_path),
                        output_format,
                        page_num
                    )
                    
                    if page_result["success"]:
                        content = page_result["content"]
                        pages_results.append({
                            "page_number": page_num,
                            "text": content,
                            "success": True
                        })
                        
                        # 根據格式添加頁碼標記
                        if output_format == OCRFormat.MARKDOWN:
                            all_content.append(f"\n\n---\n\n# 第 {page_num} 頁\n\n{content}")
                        elif output_format == OCRFormat.JSON:
                            all_content.append(content)
                        else:
                            all_content.append(f"\n\n--- 第 {page_num} 頁 ---\n\n{content}")
                    else:
                        pages_results.append({
                            "page_number": page_num,
                            "text": "[識別失敗]",
                            "success": False,
                            "error": page_result.get("error")
                        })
                        all_content.append(f"\n\n--- 第 {page_num} 頁 ---\n\n[識別失敗]")
                
                except Exception as e:
                    pages_results.append({
                        "page_number": page_num,
                        "text": "[識別失敗]",
                        "success": False,
                        "error": str(e)
                    })
                    all_content.append(f"\n\n--- 第 {page_num} 頁 ---\n\n[識別失敗: {str(e)}]")
            
            # 清理臨時檔案
            for temp_file in temp_files:
                try:
                    os.unlink(temp_file)
                except:
                    pass
            
            # 合併所有頁面的內容
            if output_format == OCRFormat.JSON:
                # JSON 格式：構建結構化輸出
                combined_content = json.dumps({
                    "file_name": file_path.name,
                    "total_pages": total_pages,
                    "pages": pages_results
                }, ensure_ascii=False, indent=2)
            else:
                combined_content = "\n".join(all_content)
            
            if progress_callback:
                progress_callback("識別完成，正在整理結果...", 95)
            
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
    
    def _process_single_image(
        self,
        image_path: Path,
        output_format: OCRFormat,
        page_number: int = 1
    ) -> Dict[str, any]:
        """
        處理單張圖片
        
        Args:
            image_path: 圖片路徑
            output_format: 輸出格式
            page_number: 頁碼
        
        Returns:
            處理結果
        """
        for attempt in range(self.max_retries):
            try:
                # 將圖片轉換為 base64
                with open(image_path, "rb") as f:
                    img_bytes = f.read()
                image_data = base64.b64encode(img_bytes).decode('utf-8')
                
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
                                    "type": "image_url",
                                    "image_url": {
                                        "url": f"data:image/png;base64,{image_data}"
                                    }
                                },
                                {
                                    "type": "text",
                                    "text": prompt
                                }
                            ]
                        }
                    ],
                    "max_tokens": self.max_tokens,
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
                        content = result["choices"][0]["message"].get("content") or ""
                        if not content.strip():
                            return {
                                "success": False,
                                "error": (
                                    "OCR returned empty content. "
                                    "Try another page, lower the PDF DPI, or switch output format to text."
                                )
                            }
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
                        detail = (
                            error_data.get("message")
                            or error_data.get("error")
                            or error_data.get("detail")
                        )
                        if detail:
                            error_msg = f"HTTP {response.status_code}: {detail}"
                    except Exception:
                        body = response.text.strip()
                        if body:
                            error_msg = f"HTTP {response.status_code}: {body[:1000]}"
                    
                    return {
                        "success": False,
                        "error": error_msg
                    }
            
            except requests.exceptions.Timeout:
                if attempt == self.max_retries - 1:
                    return {
                        "success": False,
                        "error": (
                            f"請求超時（等待 {self.timeout} 秒）。"
                            "請先只跑 1 頁、降低 PDF DPI，或把 Timeout 調高後再試。"
                        )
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
    
    def _build_prompt(self, output_format: OCRFormat) -> str:
        clean_prompts = {
            OCRFormat.TEXT: (
                "Transcribe all visible text in this image. Return only the text."
            ),
            OCRFormat.MARKDOWN: (
                "Transcribe all visible text in this image as Markdown. Return only the Markdown."
            ),
            OCRFormat.JSON: (
                "You are an OCR engine. Return valid JSON only.\n"
                "Schema: {\"text\":\"all visible text\", \"lines\":[\"line 1\", \"line 2\"]}.\n"
                "Preserve Chinese text, numbers, punctuation, page numbers, and line order.\n"
                "Do not summarize, explain, translate, or add extra comments."
            ),
            OCRFormat.LATEX: (
                "You are an OCR engine. Transcribe all visible text in LaTeX-friendly text.\n"
                "Keep Chinese text and normal prose as plain text. Use LaTeX only for formulas.\n"
                "Do not summarize, explain, translate, or add extra comments."
            ),
        }
        return clean_prompts.get(output_format, clean_prompts[OCRFormat.TEXT])

        """
        根據輸出格式構建提示詞
        
        Args:
            output_format: 輸出格式
        
        Returns:
            提示詞字串
        """
        prompts = {
            OCRFormat.TEXT: (
                "請完整識別這張圖片中的所有文字內容，以純文字格式輸出。"
                "保持原有的段落結構和排版。包括標題、正文、表格、公式等所有內容。"
                "不要遺漏任何內容。"
            ),
            OCRFormat.MARKDOWN: (
                "請完整識別這張圖片中的所有文字內容，以 Markdown 格式輸出。"
                "包括標題（使用 # ## ### 等）、段落、列表、表格（使用 Markdown 表格格式）等結構。"
                "如果有數學公式，請使用 LaTeX 格式（$...$）。"
                "保持原有的排版和層次結構。不要遺漏任何內容。"
            ),
            OCRFormat.JSON: (
                "請完整識別這張圖片中的所有文字內容，以純文字格式輸出。"
                "保持原有的段落結構和排版。不要遺漏任何內容。"
            ),
            OCRFormat.LATEX: (
                "請完整識別這張圖片中的所有文字內容，以 LaTeX 格式輸出。"
                "特別注意數學公式、表格和特殊符號的正確標記。"
                "不要遺漏任何內容。"
            )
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
