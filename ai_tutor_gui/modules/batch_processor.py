"""
批次處理模組
負責管理多個 PDF 檔案的批次 OCR 處理和雲端上傳
"""

import threading
import json
from pathlib import Path
from typing import List, Dict, Optional, Callable
from dataclasses import dataclass, field
from enum import Enum
import time

from .ocr_processor import OCRFormat


class FileStatus(Enum):
    """檔案處理狀態"""
    PENDING = "pending"  # 等待處理
    PROCESSING_OCR = "processing_ocr"  # OCR 處理中
    PROCESSING_INDEX = "processing_index"  # 向量索引中
    UPLOADING = "uploading"  # 上傳中
    COMPLETED = "completed"  # 已完成
    FAILED = "failed"  # 失敗
    SKIPPED = "skipped"  # 已跳過


@dataclass
class BatchFile:
    """批次處理檔案資訊"""
    file_path: str
    file_name: str
    file_size: int
    page_count: int = 0
    status: FileStatus = FileStatus.PENDING
    progress: float = 0.0  # 0-100
    error_message: str = ""
    output_file: str = ""
    pdf_id: Optional[int] = None
    start_time: Optional[float] = None
    end_time: Optional[float] = None
    
    def get_duration(self) -> float:
        """取得處理時間（秒）"""
        if self.start_time and self.end_time:
            return self.end_time - self.start_time
        return 0.0


@dataclass
class BatchConfig:
    """批次處理設定"""
    output_format: str = "json"  # text, markdown, json, latex
    enable_vector_index: bool = False
    enable_cloud_upload: bool = False
    save_vector_local: bool = False  # 儲存向量索引到本地端
    auto_extract_title: bool = True
    
    # 雲端上傳設定
    upload_type: str = "knowledge"  # exam, knowledge
    category: str = ""
    source: str = ""
    subject: str = ""
    
    # 向量索引設定
    embedding_model: str = "paraphrase-multilingual-MiniLM-L12-v2"
    chunk_size: int = 1000
    chunk_overlap: int = 200
    
    # 圖片提取設定
    extract_images: bool = False  # 是否提取 PDF 中的圖片
    min_image_size: int = 100  # 最小圖片尺寸（像素）


@dataclass
class BatchStats:
    """批次處理統計"""
    total_files: int = 0
    pending_files: int = 0
    processing_files: int = 0
    completed_files: int = 0
    failed_files: int = 0
    skipped_files: int = 0
    total_pages: int = 0
    total_duration: float = 0.0


class BatchProcessor:
    """批次處理器"""
    
    def __init__(self, 
                 ocr_processor,
                 file_manager,
                 vector_indexer=None,
                 cloud_uploader=None,
                 image_extractor=None):
        """
        初始化批次處理器
        
        Args:
            ocr_processor: OCR 處理器實例
            file_manager: 檔案管理器實例
            vector_indexer: 向量索引器實例（可選）
            cloud_uploader: 雲端上傳器實例（可選）
            image_extractor: 圖片提取器實例（可選）
        """
        self.ocr_processor = ocr_processor
        self.file_manager = file_manager
        self.vector_indexer = vector_indexer
        self.cloud_uploader = cloud_uploader
        self.image_extractor = image_extractor
        
        self.files: List[BatchFile] = []
        self.config: BatchConfig = BatchConfig()
        
        self._processing = False
        self._paused = False
        self._stop_requested = False
        self._current_file_index = -1
        
        # 回調函數
        self._progress_callback: Optional[Callable] = None
        self._status_callback: Optional[Callable] = None
        self._complete_callback: Optional[Callable] = None
    
    def add_files(self, file_paths: List[str]) -> None:
        """
        添加檔案到批次處理清單
        
        Args:
            file_paths: 檔案路徑列表
        """
        for file_path in file_paths:
            path = Path(file_path)
            
            # 檢查是否已存在
            if any(f.file_path == file_path for f in self.files):
                continue
            
            # 如果檔案存在，讀取實際大小；否則使用 0
            if path.exists():
                file_size = path.stat().st_size
            else:
                file_size = 0
            
            batch_file = BatchFile(
                file_path=file_path,
                file_name=path.name,
                file_size=file_size
            )
            self.files.append(batch_file)
    
    def remove_file(self, index: int) -> None:
        """移除指定索引的檔案"""
        if 0 <= index < len(self.files):
            self.files.pop(index)
    
    def clear_files(self) -> None:
        """清空檔案清單"""
        self.files.clear()
    
    def set_config(self, config: BatchConfig) -> None:
        """設定批次處理參數"""
        self.config = config
    
    def set_progress_callback(self, callback: Callable) -> None:
        """設定進度更新回調"""
        self._progress_callback = callback
    
    def set_status_callback(self, callback: Callable) -> None:
        """設定狀態更新回調"""
        self._status_callback = callback
    
    def set_complete_callback(self, callback: Callable) -> None:
        """設定完成回調"""
        self._complete_callback = callback
    
    def get_stats(self) -> BatchStats:
        """取得統計資訊"""
        stats = BatchStats()
        stats.total_files = len(self.files)
        
        for file in self.files:
            if file.status == FileStatus.PENDING:
                stats.pending_files += 1
            elif file.status in [FileStatus.PROCESSING_OCR, FileStatus.PROCESSING_INDEX, FileStatus.UPLOADING]:
                stats.processing_files += 1
            elif file.status == FileStatus.COMPLETED:
                stats.completed_files += 1
                stats.total_duration += file.get_duration()
            elif file.status == FileStatus.FAILED:
                stats.failed_files += 1
            elif file.status == FileStatus.SKIPPED:
                stats.skipped_files += 1
            
            stats.total_pages += file.page_count
        
        return stats
    
    def start_processing(self) -> None:
        """開始批次處理"""
        if self._processing:
            return
        
        self._processing = True
        self._paused = False
        self._stop_requested = False
        
        # 在新執行緒中執行
        thread = threading.Thread(target=self._process_files, daemon=True)
        thread.start()
    
    def pause_processing(self) -> None:
        """暫停處理"""
        self._paused = True
    
    def resume_processing(self) -> None:
        """繼續處理"""
        self._paused = False
    
    def stop_processing(self) -> None:
        """停止處理"""
        self._stop_requested = True
    
    def is_processing(self) -> bool:
        """是否正在處理"""
        return self._processing
    
    def is_paused(self) -> bool:
        """是否已暫停"""
        return self._paused
    
    def _process_files(self) -> None:
        """處理所有檔案（在背景執行緒中執行）"""
        try:
            for index, file in enumerate(self.files):
                # 檢查是否停止
                if self._stop_requested:
                    break
                
                # 檢查是否暫停
                while self._paused and not self._stop_requested:
                    time.sleep(0.1)
                
                # 跳過已完成或失敗的檔案
                if file.status in [FileStatus.COMPLETED, FileStatus.FAILED, FileStatus.SKIPPED]:
                    continue
                
                self._current_file_index = index
                self._process_single_file(file)
            
        finally:
            self._processing = False
            self._current_file_index = -1
            
            # 呼叫完成回調
            if self._complete_callback:
                self._complete_callback(self.get_stats())
    
    def _process_single_file(self, file: BatchFile) -> None:
        """
        處理單個檔案
        
        Args:
            file: 批次檔案物件
        """
        file.start_time = time.time()
        
        try:
            # 步驟 1: OCR 處理
            self._update_file_status(file, FileStatus.PROCESSING_OCR, 0)
            ocr_result = self._do_ocr(file)
            
            if not ocr_result:
                raise Exception("OCR 處理失敗")
            
            # 步驟 1.5: 圖片提取（如果啟用）
            if self.config.extract_images and self.image_extractor:
                self._do_image_extraction(file)
            
            # 步驟 2: 向量索引（如果啟用）
            vector_index_data = None
            if self.config.enable_vector_index and self.vector_indexer:
                self._update_file_status(file, FileStatus.PROCESSING_INDEX, 40)
                vector_index_data = self._do_vector_index(file, ocr_result)
            
            # 步驟 3: 雲端上傳（如果啟用）
            if self.config.enable_cloud_upload and self.cloud_uploader:
                self._update_file_status(file, FileStatus.UPLOADING, 70)
                self._do_cloud_upload(file, ocr_result, vector_index_data)
            
            # 完成
            file.end_time = time.time()
            self._update_file_status(file, FileStatus.COMPLETED, 100)
            
        except Exception as e:
            file.error_message = str(e)
            file.end_time = time.time()
            self._update_file_status(file, FileStatus.FAILED, file.progress)
    
    def _do_ocr(self, file: BatchFile) -> Optional[Dict]:
        """執行 OCR 處理"""
        try:
            # 執行 OCR
            result = self.ocr_processor.process_file(
                file_path=file.file_path,
                output_formats=[OCRFormat(self.config.output_format)],
                progress_callback=lambda msg, pct: self._update_file_progress(file, pct)
            )
            
            if not result.get("success"):
                raise Exception(result.get("error", "OCR 處理失敗"))
            
            # 更新頁數
            metadata = result.get("metadata", {})
            file.page_count = metadata.get("total_pages", 0)
            
            # 儲存檔案
            results = result.get("results", {})
            content_for_naming = results.get("markdown") or results.get("text") or ""
            
            filename = self.file_manager.generate_filename(
                content=content_for_naming,
                original_name=Path(file.file_path).name,
                auto_naming=self.config.auto_extract_title
            )
            
            output_file = self.file_manager.save_file(
                content=results.get(self.config.output_format, ""),
                filename=filename,
                format=self.config.output_format,
                metadata=metadata
            )
            
            file.output_file = output_file
            
            return result
            
        except Exception as e:
            raise Exception(f"OCR 處理失敗: {str(e)}")
    
    def _do_vector_index(self, file: BatchFile, ocr_result: Dict) -> Optional[Dict]:
        """建立向量索引"""
        try:
            # 詳細除錯：檢查 OCR 結果結構
            print(f"[DEBUG] OCR result keys: {list(ocr_result.keys())}")
            
            # 嘗試多種方式提取文字內容
            content = None
            
            # 方法1: 從 results 中提取
            if "results" in ocr_result:
                results = ocr_result["results"]
                print(f"[DEBUG] Results keys: {list(results.keys())}")
                
                # 優先使用 text 或 markdown（純文字格式）
                content = results.get("text") or results.get("markdown")
                
                # 如果是 JSON 格式，需要解析並提取文字
                if not content and "json" in results:
                    json_content = results.get("json")
                    print(f"[DEBUG] JSON content type: {type(json_content)}")
                    print(f"[DEBUG] JSON content length: {len(json_content) if json_content else 0}")
                    
                    if json_content:
                        try:
                            json_data = json.loads(json_content) if isinstance(json_content, str) else json_content
                            print(f"[DEBUG] JSON data keys: {list(json_data.keys())}")
                            
                            # 從 pages 中提取所有文字
                            if "pages" in json_data:
                                all_pages = json_data["pages"]
                                print(f"[DEBUG] Total pages in JSON: {len(all_pages)}")
                                
                                texts = [page.get("text", "") for page in all_pages if page.get("success")]
                                print(f"[DEBUG] Successful pages: {len(texts)}")
                                
                                if texts:
                                    content = "\n\n".join(texts)
                                    print(f"[DEBUG] 從 JSON 格式中提取到 {len(texts)} 頁文字，總長度: {len(content)}")
                                else:
                                    print(f"[WARNING] JSON 中沒有成功識別的頁面")
                            else:
                                print(f"[WARNING] JSON data 中沒有 pages 欄位")
                        except Exception as e:
                            print(f"[WARNING] 解析 JSON 格式失敗: {e}")
                            import traceback
                            print(f"[WARNING] Traceback: {traceback.format_exc()}")
                
                if content:
                    print(f"[DEBUG] 從 results 中提取到文字，長度: {len(content)}")
                else:
                    print(f"[DEBUG] results 中所有格式都為空: {results}")
            
            # 方法2: 直接從 ocr_result 提取
            if not content:
                if "text" in ocr_result:
                    content = ocr_result["text"]
                    if content:
                        print(f"[DEBUG] 從 ocr_result 直接提取到 text，長度: {len(content)}")
            
            # 方法3: 從 extractedContent 提取
            if not content:
                if "extractedContent" in ocr_result:
                    content = ocr_result["extractedContent"]
                    if content:
                        print(f"[DEBUG] 從 extractedContent 提取到文字，長度: {len(content)}")
            
            if not content:
                print("[ERROR] 無法從 OCR 結果中提取文字內容")
                # 只顯示 keys 和 metadata，不顯示完整內容以避免日誌過長
                print(f"[ERROR] OCR result keys: {list(ocr_result.keys())}")
                if "results" in ocr_result:
                    print(f"[ERROR] Results keys: {list(ocr_result['results'].keys())}")
                    for key in ocr_result['results'].keys():
                        val = ocr_result['results'][key]
                        val_type = type(val).__name__
                        val_len = len(val) if val and hasattr(val, '__len__') else 0
                        print(f"[ERROR] results['{key}'] type: {val_type}, length: {val_len}")
                return None
            
            # 建立向量索引
            print(f"[DEBUG] 正在呼叫 vector_indexer.create_index...")
            print(f"[DEBUG] 文字長度: {len(content)}")
            print(f"[DEBUG] 來源檔案: {file.file_name}")
            
            result = self.vector_indexer.create_index(
                text=content,
                source_file=file.file_name,
                progress_callback=lambda msg, pct: self._update_file_progress(file, 40 + pct * 0.3)
            )
            
            print(f"[DEBUG] vector_indexer.create_index 返回結果: {result}")
            
            if not result.get("success"):
                error_msg = result.get("error", "向量索引建立失敗")
                print(f"[ERROR] 向量索引建立失敗: {error_msg}")
                raise Exception(error_msg)
            
            print(f"[DEBUG] 向量索引建立成功，chunks 數量: {len(result.get('chunks', []))}")
            
            # 儲存到本地端（如果啟用）
            if self.config.save_vector_local:
                self._save_vector_index_local(file, result)
            
            return result
            
        except Exception as e:
            # 向量索引失敗不影響整體流程
            import traceback
            error_detail = traceback.format_exc()
            print(f"[ERROR] 向量索引異常: {str(e)}")
            print(f"[ERROR] Traceback:\n{error_detail}")
            file.error_message += f"; 向量索引失敗: {str(e)}"
            return None
    
    def _do_cloud_upload(self, file: BatchFile, ocr_result: Dict, vector_index_data: Optional[Dict]) -> None:
        """上傳到雲端"""
        try:
            content = ocr_result.get("text", "")
            metadata = ocr_result.get("metadata", {})
            
            # 準備上傳資料
            title = file.file_name
            if self.config.auto_extract_title:
                title = metadata.get("extractedTitle", Path(file.file_name).stem)
            
            upload_data = {
                "title": title,
                "type": self.config.upload_type,
                "category": self.config.category,
                "subject": self.config.subject,
                "fileName": file.file_name,
                "extractedContent": content,
                "pageCount": file.page_count,
                "uploadMetadata": {
                    "ocrEngine": metadata.get("ocrEngine", "dots.ocr"),
                    "processingTime": metadata.get("processingTime", 0),
                    "source": self.config.source
                }
            }
            
            # 添加向量索引資料
            print(f"[DEBUG] vector_index_data 是否存在: {vector_index_data is not None}")
            if vector_index_data:
                print(f"[DEBUG] vector_index_data keys: {list(vector_index_data.keys())}")
                print(f"[DEBUG] vector_index_data.get('chunks') length: {len(vector_index_data.get('chunks', []))}")
                
                upload_data["hasVectorIndex"] = True
                upload_data["vectorIndexMetadata"] = {
                    "model": vector_index_data.get("model"),
                    "dimension": vector_index_data.get("embedding_dimension"),
                    "totalChunks": vector_index_data.get("total_chunks")
                }
                upload_data["vectorIndexData"] = vector_index_data.get("chunks", [])
                
                print(f"[DEBUG] upload_data['vectorIndexData'] length: {len(upload_data['vectorIndexData'])}")
            else:
                print(f"[DEBUG] vector_index_data 為 None，跳過向量索引資料")
            
            # 執行上傳
            result = self.cloud_uploader.upload_knowledge(upload_data)
            
            if not result.get("success"):
                raise Exception(result.get("error", "上傳失敗"))
            
            file.pdf_id = result.get("pdfId")
            
        except Exception as e:
            raise Exception(f"雲端上傳失敗: {str(e)}")
    
    def _do_image_extraction(self, file: BatchFile) -> None:
        """提取 PDF 中的圖片"""
        try:
            from pathlib import Path
            
            # 設定圖片輸出目錄
            file_stem = Path(file.file_name).stem
            output_dir = Path("output") / f"{file_stem}_images"
            
            print(f"[INFO] 開始提取圖片: {file.file_name}")
            
            # 設定最小圖片尺寸
            self.image_extractor.min_width = self.config.min_image_size
            self.image_extractor.min_height = self.config.min_image_size
            
            # 提取圖片
            result = self.image_extractor.extract_images(
                pdf_path=file.file_path,
                output_dir=str(output_dir),
                save_info=True
            )
            
            if result["success"]:
                print(f"[INFO] 圖片提取成功: {result['total_images']} 張圖片")
                print(f"[INFO] 輸出目錄: {result['output_dir']}")
            else:
                print(f"[WARNING] 圖片提取失敗: {result.get('error', '未知錯誤')}")
                
        except Exception as e:
            print(f"[WARNING] 圖片提取異常: {str(e)}")
            # 不拋出異常，繼續處理
    
    def _save_vector_index_local(self, file: BatchFile, vector_index_data: Dict) -> None:
        """
        儲存向量索引到本地端
        
        Args:
            file: 批次檔案物件
            vector_index_data: 向量索引資料
        """
        try:
            from pathlib import Path
            import json
            
            # 設定輸出目錄
            output_dir = Path("output") / "vector_indexes"
            output_dir.mkdir(parents=True, exist_ok=True)
            
            # 設定檔案名稱
            file_stem = Path(file.file_name).stem
            output_file = output_dir / f"{file_stem}_vector_index.json"
            
            print(f"[INFO] 正在儲存向量索引到: {output_file}")
            
            # 儲存 JSON 檔案
            with open(output_file, 'w', encoding='utf-8') as f:
                json.dump(vector_index_data, f, ensure_ascii=False, indent=2)
            
            print(f"[INFO] 向量索引已儲存: {output_file}")
            print(f"[INFO] 檔案大小: {output_file.stat().st_size / 1024:.2f} KB")
            print(f"[INFO] Chunks 數量: {len(vector_index_data.get('chunks', []))}")
            print(f"[INFO] Embedding 維度: {vector_index_data.get('embedding_dimension', 'N/A')}")
            
        except Exception as e:
            print(f"[WARNING] 儲存向量索引失敗: {str(e)}")
            import traceback
            print(f"[WARNING] Traceback: {traceback.format_exc()}")
            # 不拋出異常，繼續處理
    
    def _update_file_status(self, file: BatchFile, status: FileStatus, progress: float) -> None:
        """更新檔案狀態"""
        file.status = status
        file.progress = progress
        
        if self._status_callback:
            self._status_callback(file, self.get_stats())
    
    def _update_file_progress(self, file: BatchFile, progress: float) -> None:
        """更新檔案進度"""
        file.progress = progress
        
        if self._progress_callback:
            self._progress_callback(file, progress)
