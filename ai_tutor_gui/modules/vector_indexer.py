"""
向量索引器模組
整合文字切分和 embedding 生成
"""

import json
import uuid
from pathlib import Path
from typing import Dict, List, Optional, Callable
from datetime import datetime

from .embedding_service import EmbeddingService
from .text_chunker import TextChunker


class VectorIndexer:
    """向量索引器"""
    
    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        text_chunker: Optional[TextChunker] = None,
        provider: str = "openai",
        model: str = "text-embedding-3-small",
        api_key: Optional[str] = None,
        api_base: Optional[str] = None,
        chunk_size: int = 1000,
        chunk_overlap: int = 200
    ):
        """
        初始化向量索引器
        
        Args:
            embedding_service: Embedding 服務（可選，如未提供則自動建立）
            text_chunker: 文字切分器（可選，如未提供則自動建立）
            provider: Embedding 提供者
            model: Embedding 模型
            api_key: API 金鑰
            api_base: API 基礎 URL
            chunk_size: 切分大小
            chunk_overlap: 重疊大小
        """
        # 如果沒有提供 embedding_service，則建立一個
        if embedding_service is None:
            self.embedding_service = EmbeddingService(
                provider=provider,
                model=model,
                api_key=api_key,
                api_base=api_base if api_base else "https://api.openai.com/v1"
            )
        else:
            self.embedding_service = embedding_service
        
        # 如果沒有提供 text_chunker，則建立一個
        if text_chunker is None:
            self.text_chunker = TextChunker(
                chunk_size=chunk_size,
                chunk_overlap=chunk_overlap,
                strategy="fixed"
            )
        else:
            self.text_chunker = text_chunker
    
    def index_file(
        self,
        file_path: str,
        progress_callback: Optional[Callable] = None
    ) -> Dict:
        """
        為檔案建立向量索引
        
        Args:
            file_path: 檔案路徑（MD 或 JSON）
            progress_callback: 進度回調函數
        
        Returns:
            向量索引結果
        """
        file_path = Path(file_path)
        
        if not file_path.exists():
            raise FileNotFoundError(f"檔案不存在: {file_path}")
        
        # 讀取檔案
        if progress_callback:
            progress_callback(0, 100, "正在讀取檔案...")
        
        with open(file_path, 'r', encoding='utf-8') as f:
            if file_path.suffix == '.json':
                data = json.load(f)
            else:
                # Markdown 或純文字
                text = f.read()
                data = {"text": text}
        
        # 處理資料
        return self.index_data(
            data,
            source_file=file_path.name,
            progress_callback=progress_callback
        )
    
    def index_ocr_result(
        self,
        ocr_result: Dict,
        source_file: str,
        progress_callback: Optional[Callable] = None
    ) -> Dict:
        """
        為 OCR 結果建立向量索引
        
        Args:
            ocr_result: OCR 結果字典
            source_file: 來源檔案名稱
            progress_callback: 進度回調函數
        
        Returns:
            向量索引結果
        """
        return self.index_data(
            ocr_result,
            source_file=source_file,
            progress_callback=progress_callback
        )
    
    def index_data(
        self,
        data: Dict,
        source_file: str,
        progress_callback: Optional[Callable] = None
    ) -> Dict:
        """
        為資料建立向量索引
        
        Args:
            data: 資料字典
            source_file: 來源檔案名稱
            progress_callback: 進度回調函數
        
        Returns:
            向量索引結果
        """
        try:
            # 1. 切分文字
            if progress_callback:
                progress_callback(10, 100, "正在切分文字...")
            
            chunks = self._extract_and_chunk(data, progress_callback)
            
            if not chunks:
                raise ValueError("沒有可索引的內容")
            
            # 2. 生成 embeddings
            if progress_callback:
                progress_callback(50, 100, f"正在生成向量 (共 {len(chunks)} 個 chunks)...")
            
            embeddings = self._generate_embeddings(chunks, progress_callback)
            
            # 3. 組合結果
            if progress_callback:
                progress_callback(90, 100, "正在整理結果...")
            
            result = self._build_index_result(
                chunks,
                embeddings,
                source_file,
                data
            )
            
            if progress_callback:
                progress_callback(100, 100, "向量索引建立完成")
            
            return result
        
        except Exception as e:
            raise Exception(f"建立向量索引失敗: {str(e)}")
    
    def _extract_and_chunk(
        self,
        data: Dict,
        progress_callback: Optional[Callable] = None
    ) -> List[Dict]:
        """
        提取並切分資料
        
        Args:
            data: 資料字典
            progress_callback: 進度回調函數
        
        Returns:
            chunks 列表
        """
        # 檢查資料格式
        if "pages" in data:
            # OCR JSON 格式
            return self.text_chunker.chunk_pages(
                data["pages"],
                progress_callback
            )
        elif "results" in data:
            # OCR results 格式
            # 提取 markdown 或 text
            text = None
            for format_type in ["markdown", "text", "json"]:
                if format_type in data["results"]:
                    content = data["results"][format_type]
                    if isinstance(content, str):
                        text = content
                        break
            
            if text:
                return self.text_chunker.chunk_text(text)
            else:
                raise ValueError("無法從 results 中提取文字")
        elif "text" in data:
            # 純文字格式
            return self.text_chunker.chunk_text(data["text"])
        else:
            # 嘗試將整個資料轉為字串
            text = json.dumps(data, ensure_ascii=False)
            return self.text_chunker.chunk_text(text)
    
    def _generate_embeddings(
        self,
        chunks: List[Dict],
        progress_callback: Optional[Callable] = None
    ) -> List[List[float]]:
        """
        生成 embeddings
        
        Args:
            chunks: chunks 列表
            progress_callback: 進度回調函數
        
        Returns:
            embeddings 列表
        """
        # 提取文字
        texts = [chunk["text"] for chunk in chunks]
        
        # 批次生成 embeddings
        batch_size = 100
        all_embeddings = []
        
        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            
            if progress_callback:
                progress = 50 + int((i / len(texts)) * 40)
                progress_callback(
                    progress,
                    100,
                    f"正在生成向量 ({i + 1}-{min(i + batch_size, len(texts))}/{len(texts)})..."
                )
            
            batch_embeddings = self.embedding_service.embed_batch(batch)
            all_embeddings.extend(batch_embeddings)
        
        return all_embeddings
    
    def _build_index_result(
        self,
        chunks: List[Dict],
        embeddings: List[List[float]],
        source_file: str,
        original_data: Dict
    ) -> Dict:
        """
        構建索引結果
        
        Args:
            chunks: chunks 列表
            embeddings: embeddings 列表
            source_file: 來源檔案名稱
            original_data: 原始資料
        
        Returns:
            索引結果字典
        """
        # 合併 chunks 和 embeddings
        indexed_chunks = []
        for chunk, embedding in zip(chunks, embeddings):
            indexed_chunk = {
                **chunk,
                "embedding": embedding,
                "embedding_dimension": len(embedding)
            }
            indexed_chunks.append(indexed_chunk)
        
        # 構建完整結果
        result = {
            "success": True,
            "document_id": str(uuid.uuid4()),
            "source_file": source_file,
            "total_chunks": len(indexed_chunks),
            "embedding_model": self.embedding_service.model,
            "embedding_dimension": self.embedding_service.get_dimension(),
            "embedding_provider": self.embedding_service.provider,
            "chunk_size": self.text_chunker.chunk_size,
            "chunk_overlap": self.text_chunker.chunk_overlap,
            "chunks": indexed_chunks,
            "metadata": {
                "created_at": datetime.now().isoformat(),
                "total_pages": original_data.get("total_pages", 0),
                "source_format": self._detect_format(original_data)
            }
        }
        
        return result
    
    def _detect_format(self, data: Dict) -> str:
        """
        檢測資料格式
        
        Args:
            data: 資料字典
        
        Returns:
            格式名稱
        """
        if "pages" in data:
            return "ocr_json"
        elif "results" in data:
            return "ocr_results"
        elif "text" in data:
            return "plain_text"
        else:
            return "unknown"
    
    def save_index(
        self,
        index_result: Dict,
        output_path: str
    ) -> str:
        """
        儲存索引結果
        
        Args:
            index_result: 索引結果
            output_path: 輸出路徑
        
        Returns:
            儲存的檔案路徑
        """
        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(index_result, f, ensure_ascii=False, indent=2)
        
        return str(output_path)
    
    def load_index(self, index_path: str) -> Dict:
        """
        載入索引結果
        
        Args:
            index_path: 索引檔案路徑
        
        Returns:
            索引結果字典
        """
        with open(index_path, 'r', encoding='utf-8') as f:
            return json.load(f)
    
    def create_index(
        self,
        text: str,
        source_file: str = "unknown",
        chunk_size: Optional[int] = None,
        chunk_overlap: Optional[int] = None,
        progress_callback: Optional[Callable[[str, int], None]] = None
    ) -> Dict:
        """
        為文字建立向量索引（便捷方法）
        
        Args:
            text: 輸入文字
            source_file: 來源檔案名稱
            chunk_size: 切分大小（可選，覆蓋預設值）
            chunk_overlap: 重疊大小（可選，覆蓋預設值）
            progress_callback: 進度回調函數 (message, percentage)
        
        Returns:
            向量索引結果
        """
        try:
            # 更新 chunker 參數（如果提供）
            if chunk_size is not None:
                self.text_chunker.chunk_size = chunk_size
            if chunk_overlap is not None:
                self.text_chunker.chunk_overlap = chunk_overlap
            
            # 包裝進度回調函數以適應內部格式
            def internal_callback(pct, total, msg):
                if progress_callback:
                    progress_callback(msg, pct)
            
            # 建立索引
            data = {"text": text}
            result = self.index_data(
                data,
                source_file=source_file,
                progress_callback=internal_callback if progress_callback else None
            )
            
            return result
        
        except Exception as e:
            return {
                "success": False,
                "error": str(e)
            }


# 便利函數
def create_vector_indexer(config: Dict) -> VectorIndexer:
    """
    從配置建立向量索引器
    
    Args:
        config: 配置字典
    
    Returns:
        VectorIndexer 實例
    """
    from .embedding_service import create_embedding_service
    from .text_chunker import create_text_chunker
    
    embedding_service = create_embedding_service(config)
    text_chunker = create_text_chunker(config)
    
    return VectorIndexer(embedding_service, text_chunker)
