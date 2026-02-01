"""
批次處理模組（增強版）
負責管理多個 PDF 檔案的批次 OCR 處理、格式轉換和雲端上傳
"""

import json
import threading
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
    PROCESSING_EXPORT = "processing_export"  # 格式匯出中（新增）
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
    json_file: str = ""  # 新增：JSON 檔案路徑
    exported_files: Dict[str, str] = field(default_factory=dict)  # 新增：匯出的檔案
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
    # === 現有設定（完全不變）===
    output_format: str = "markdown"  # text, markdown, json, latex
    enable_vector_index: bool = False
    enable_cloud_upload: bool = False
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
    
    # === 新增設定（預設關閉，不影響現有功能）===
    save_json_intermediate: bool = False  # 是否保存中間 JSON
    export_additional_formats: List[str] = field(default_factory=list)  # 額外匯出格式
    json_output_dir: str = ""  # JSON 輸出目錄（空則使用預設）
    export_output_dir: str = ""  # 匯出檔案輸出目錄（空則使用預設）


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
    """批次處理器（增強版）"""
    
    def __init__(self, 
                 ocr_processor,
                 file_manager,
                 vector_indexer=None,
                 cloud_uploader=None,
                 format_converter=None):  # 新增：格式轉換器
        """
        初始化批次處理器
        
        Args:
            ocr_processor: OCR 處理器實例
            file_manager: 檔案管理器實例
            vector_indexer: 向量索引器實例（可選）
            cloud_uploader: 雲端上傳器實例（可選）
            format_converter: 格式轉換器實例（可選，新增）
        """
        self.ocr_processor = ocr_processor
        self.file_manager = file_manager
        self.vector_indexer = vector_indexer
        self.cloud_uploader = cloud_uploader
        self.format_converter = format_converter  # 新增
        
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
            elif file.status in [FileStatus.PROCESSING_OCR, FileStatus.PROCESSING_INDEX, 
                                FileStatus.PROCESSING_EXPORT, FileStatus.UPLOADING]:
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
            # 步驟 1: OCR 處理（完全不變）
            self._update_file_status(file, FileStatus.PROCESSING_OCR, 0)
            ocr_result = self._do_ocr(file)
            
            if not ocr_result:
                raise Exception("OCR 處理失敗")
            
            # === 步驟 1.5: 保存 JSON（新增，可選）===
            if self.config.save_json_intermediate:
                try:
                    self._save_json_intermediate(file, ocr_result)
                except Exception as e:
                    # JSON 保存失敗不影響主流程
                    print(f"[WARNING] JSON 保存失敗: {e}")
                    file.error_message += f"; JSON保存失敗: {str(e)}"
            
            # === 步驟 1.6: 匯出額外格式（新增，可選）===
            if self.config.export_additional_formats:
                try:
                    self._update_file_status(file, FileStatus.PROCESSING_EXPORT, 35)
                    self._export_additional_formats(file, ocr_result)
                except Exception as e:
                    # 格式匯出失敗不影響主流程
                    print(f"[WARNING] 格式匯出失敗: {e}")
                    file.error_message += f"; 格式匯出失敗: {str(e)}"
            
            # 步驟 2: 向量索引（完全不變）
            vector_index_data = None
            print(f"[DEBUG] enable_vector_index: {self.config.enable_vector_index}")
            print(f"[DEBUG] vector_indexer exists: {self.vector_indexer is not None}")
            if self.config.enable_vector_index and self.vector_indexer:
                print(f"[INFO] 開始建立向量索引...")
                self._update_file_status(file, FileStatus.PROCESSING_INDEX, 40)
                vector_index_data = self._do_vector_index(file, ocr_result)
                print(f"[DEBUG] vector_index_data result: {vector_index_data is not None}")
                if vector_index_data:
                    chunks_count = len(vector_index_data.get('chunks', []))
                    print(f"[INFO] 向量索引建立成功，chunks 數量: {chunks_count}")
            else:
                print(f"[WARNING] 向量索引建立被跳過！")
            
            # 步驟 3: 雲端上傳（完全不變）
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
        """執行 OCR 處理（完全不變）"""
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
    
    def _save_json_intermediate(self, file: BatchFile, ocr_result: Dict) -> None:
        """
        保存中間 JSON 檔案（新增方法）
        
        Args:
            file: 批次檔案物件
            ocr_result: OCR 處理結果
        """
        try:
            # 確定輸出目錄
            if self.config.json_output_dir:
                output_dir = Path(self.config.json_output_dir)
            else:
                # 使用與主輸出檔案相同的目錄
                output_dir = Path(file.output_file).parent if file.output_file else Path("output")
            
            output_dir.mkdir(parents=True, exist_ok=True)
            
            # 生成 JSON 檔案名稱
            base_name = Path(file.file_name).stem
            json_filename = f"{base_name}.json"
            json_path = output_dir / json_filename
            
            # 保存 JSON
            with open(json_path, 'w', encoding='utf-8') as f:
                json.dump(ocr_result, f, ensure_ascii=False, indent=2)
            
            file.json_file = str(json_path)
            print(f"[INFO] JSON 已保存: {json_path}")
            
        except Exception as e:
            raise Exception(f"JSON 保存失敗: {str(e)}")
    
    def _export_additional_formats(self, file: BatchFile, ocr_result: Dict) -> None:
        """
        匯出額外格式（新增方法）
        
        Args:
            file: 批次檔案物件
            ocr_result: OCR 處理結果
        """
        if not self.format_converter:
            print("[WARNING] 格式轉換器未初始化，跳過格式匯出")
            return
        
        try:
            # 確定輸出目錄
            if self.config.export_output_dir:
                output_dir = Path(self.config.export_output_dir)
            else:
                # 使用與主輸出檔案相同的目錄
                output_dir = Path(file.output_file).parent if file.output_file else Path("output")
            
            output_dir.mkdir(parents=True, exist_ok=True)
            
            base_name = Path(file.file_name).stem
            
            # 從 OCR 結果中提取 JSON 資料
            # OCR 結果包含 'results' 字典，其中有 'json' 鍵
            results = ocr_result.get("results", {})
            json_str = results.get("json", "")
            
            if not json_str:
                print("[WARNING] OCR 結果中沒有 JSON 資料，跳過格式匯出")
                return
            
            # 解析 JSON 字串
            try:
                json_data = json.loads(json_str) if isinstance(json_str, str) else json_str
            except json.JSONDecodeError:
                print("[WARNING] JSON 解析失敗，跳過格式匯出")
                return
            
            # 匯出每種格式
            for format_name in self.config.export_additional_formats:
                try:
                    if format_name.lower() == "markdown" or format_name.lower() == "md":
                        output_path = output_dir / f"{base_name}_from_json.md"
                        self.format_converter.json_to_markdown(json_data, str(output_path))
                        file.exported_files["markdown"] = str(output_path)
                        print(f"[INFO] Markdown 已匯出: {output_path}")
                    
                    elif format_name.lower() == "latex" or format_name.lower() == "tex":
                        output_path = output_dir / f"{base_name}_from_json.tex"
                        self.format_converter.json_to_latex(json_data, str(output_path))
                        file.exported_files["latex"] = str(output_path)
                        print(f"[INFO] LaTeX 已匯出: {output_path}")
                    
                    elif format_name.lower() == "word" or format_name.lower() == "docx":
                        output_path = output_dir / f"{base_name}_from_json.docx"
                        self.format_converter.json_to_word(json_data, str(output_path))
                        file.exported_files["word"] = str(output_path)
                        print(f"[INFO] Word 已匯出: {output_path}")
                    
                    elif format_name.lower() == "text" or format_name.lower() == "txt":
                        output_path = output_dir / f"{base_name}_from_json.txt"
                        self.format_converter.json_to_text(json_data, str(output_path))
                        file.exported_files["text"] = str(output_path)
                        print(f"[INFO] Text 已匯出: {output_path}")
                    
                    else:
                        print(f"[WARNING] 不支援的格式: {format_name}")
                
                except Exception as e:
                    print(f"[WARNING] {format_name} 匯出失敗: {e}")
                    file.error_message += f"; {format_name}匯出失敗: {str(e)}"
        
        except Exception as e:
            raise Exception(f"格式匯出失敗: {str(e)}")
    
    def _do_vector_index(self, file: BatchFile, ocr_result: Dict) -> Optional[Dict]:
        """建立向量索引"""
        try:
            # 從 OCR 結果中提取文字內容
            results = ocr_result.get("results", {})
            content = results.get("text", "") or results.get("markdown", "")
            if not content:
                return None
            
            # 建立向量索引
            result = self.vector_indexer.create_index(
                text=content,
                source_file=file.file_name,
                progress_callback=lambda msg, pct: self._update_file_progress(file, 40 + pct * 0.3)
            )
            
            if not result.get("success"):
                raise Exception(result.get("error", "向量索引建立失敗"))
            
            return result
            
        except Exception as e:
            # 向量索引失敗不影響整體流程
            file.error_message += f"; 向量索引失敗: {str(e)}"
            return None
    
    def _do_cloud_upload(self, file: BatchFile, ocr_result: Dict, vector_index_data: Optional[Dict]) -> None:
        """雲端上傳（完全不變）"""
        try:
            # 準備上傳資料
            upload_data = self._prepare_upload_data(file, ocr_result, vector_index_data)
            
            # 執行上傳
            result = self.cloud_uploader.upload_knowledge(
                data=upload_data,
                progress_callback=lambda msg, pct: self._update_file_progress(file, 70 + pct * 0.3)
            )
            
            if not result.get("success"):
                raise Exception(result.get("error", "雲端上傳失敗"))
            
            file.pdf_id = result.get("pdf_id")
            
        except Exception as e:
            raise Exception(f"雲端上傳失敗: {str(e)}")
    
    def _prepare_upload_data(self, file: BatchFile, ocr_result: Dict, vector_index_data: Optional[Dict]) -> Dict:
        """準備上傳資料（完全不變）"""
        results = ocr_result.get("results", {})
        metadata = ocr_result.get("metadata", {})
        
        # 基本資訊
        upload_data = {
            "title": Path(file.file_name).stem,
            "type": self.config.upload_type,
            "source": self.config.source or "manual_upload",
            "category": self.config.category,
            "subject": self.config.subject,
            "fileName": file.file_name,
            "extractedContent": results.get("text", ""),
            "pageCount": metadata.get("total_pages", 0),
            "uploadSource": "local_gui",
            "uploadMetadata": metadata,
            "pages": ocr_result.get("pages", []),
            "vectorIndexMetadata": {}
        }
        
        # 添加向量索引資料
        if vector_index_data:
            upload_data["vectorIndexData"] = vector_index_data.get("chunks", [])
            upload_data["vectorIndexMetadata"] = {
                "embedding_model": vector_index_data.get("embedding_model", ""),
                "embedding_dimension": vector_index_data.get("embedding_dimension", 0),
                "chunk_size": self.config.chunk_size,
                "chunk_overlap": self.config.chunk_overlap,
                "total_chunks": vector_index_data.get("total_chunks", 0)
            }
        
        return upload_data
    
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
