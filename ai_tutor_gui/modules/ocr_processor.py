"""
OCR 處理模組
整合 dots.ocr API 進行文件識別
"""

import requests
import time
from pathlib import Path
from typing import Dict, List, Optional, Callable
from enum import Enum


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
                # 準備請求
                with open(file_path, "rb") as f:
                    files = {"file": (file_path.name, f, self._get_mime_type(file_path))}
                    data = {"output_format": output_format.value}
                    
                    # 發送請求
                    response = requests.post(
                        f"{self.ocr_url}/ocr",
                        files=files,
                        data=data,
                        timeout=self.timeout
                    )
                
                # 檢查回應
                if response.status_code == 200:
                    result = response.json()
                    
                    if result.get("success"):
                        return {
                            "success": True,
                            "content": result.get("content", "")
                        }
                    else:
                        return {
                            "success": False,
                            "error": result.get("error", "OCR 處理失敗")
                        }
                else:
                    error_msg = f"HTTP {response.status_code}"
                    try:
                        error_data = response.json()
                        error_msg = error_data.get("error", error_msg)
                    except:
                        pass
                    
                    if attempt < self.max_retries - 1:
                        time.sleep(self.retry_delay)
                        continue
                    else:
                        return {
                            "success": False,
                            "error": error_msg
                        }
            
            except requests.exceptions.Timeout:
                if attempt < self.max_retries - 1:
                    time.sleep(self.retry_delay)
                    continue
                else:
                    return {
                        "success": False,
                        "error": "請求超時"
                    }
            
            except requests.exceptions.ConnectionError:
                if attempt < self.max_retries - 1:
                    time.sleep(self.retry_delay)
                    continue
                else:
                    return {
                        "success": False,
                        "error": "無法連接到 OCR 服務"
                    }
            
            except Exception as e:
                return {
                    "success": False,
                    "error": f"處理錯誤: {str(e)}"
                }
        
        return {
            "success": False,
            "error": "達到最大重試次數"
        }
    
    def _get_mime_type(self, file_path: Path) -> str:
        """取得檔案 MIME 類型"""
        extension = file_path.suffix.lower()
        mime_types = {
            ".pdf": "application/pdf",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".tiff": "image/tiff",
            ".bmp": "image/bmp"
        }
        return mime_types.get(extension, "application/octet-stream")
    
    def _extract_metadata(
        self,
        file_path: Path,
        results: Dict[str, str]
    ) -> Dict[str, any]:
        """
        提取文件元數據
        
        Args:
            file_path: 檔案路徑
            results: OCR 結果
        
        Returns:
            元數據字典
        """
        # 基本檔案資訊
        file_stat = file_path.stat()
        
        metadata = {
            "fileName": file_path.name,
            "fileSize": file_stat.st_size,
            "filePath": str(file_path.absolute()),
            "mimeType": self._get_mime_type(file_path),
            "processedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
            "ocrEngine": "dots.ocr",
            "formats": list(results.keys())
        }
        
        # 嘗試估算頁數（基於內容長度）
        if "text" in results:
            text_content = results["text"]
            # 粗略估算：每 2000 字元約為一頁
            estimated_pages = max(1, len(text_content) // 2000)
            metadata["estimatedPageCount"] = estimated_pages
            metadata["characterCount"] = len(text_content)
        
        # 嘗試提取標題（從 markdown 或 text）
        if "markdown" in results:
            title = self._extract_title_from_markdown(results["markdown"])
            if title:
                metadata["extractedTitle"] = title
        elif "text" in results:
            title = self._extract_title_from_text(results["text"])
            if title:
                metadata["extractedTitle"] = title
        
        return metadata
    
    def _extract_title_from_markdown(self, content: str) -> Optional[str]:
        """從 Markdown 內容提取標題"""
        lines = content.split("\n")
        for line in lines[:20]:  # 只檢查前 20 行
            line = line.strip()
            if line.startswith("# "):
                return line[2:].strip()
        return None
    
    def _extract_title_from_text(self, content: str) -> Optional[str]:
        """從純文字內容提取標題"""
        lines = content.split("\n")
        for line in lines[:10]:  # 只檢查前 10 行
            line = line.strip()
            if line and len(line) < 100:  # 標題通常較短
                return line
        return None


# 測試程式碼
if __name__ == "__main__":
    def progress_callback(message: str, percentage: int):
        print(f"[{percentage}%] {message}")
    
    # 建立 OCR 處理器
    processor = OCRProcessor(
        ocr_url="http://localhost:8000",
        timeout=300,
        max_retries=3
    )
    
    # 檢查服務
    print("檢查 OCR 服務...")
    if processor.check_service():
        print("✓ OCR 服務正常")
    else:
        print("✗ OCR 服務離線")
    
    # 測試處理檔案（需要實際檔案）
    # test_file = "test.pdf"
    # if Path(test_file).exists():
    #     print(f"\n處理檔案: {test_file}")
    #     result = processor.process_file(
    #         file_path=test_file,
    #         output_formats=[OCRFormat.TEXT, OCRFormat.MARKDOWN],
    #         progress_callback=progress_callback
    #     )
    #     
    #     if result["success"]:
    #         print("\n✓ 處理成功")
    #         print(f"格式: {list(result['results'].keys())}")
    #         print(f"元數據: {result['metadata']}")
    #     else:
    #         print(f"\n✗ 處理失敗: {result['error']}")
    
    print("\n測試完成")
