"""
文字切分器模組
支援多種文字切分策略
"""

import re
from typing import List, Dict, Optional, Callable
from enum import Enum


class ChunkStrategy(Enum):
    """切分策略"""
    FIXED = "fixed"  # 固定大小
    RECURSIVE = "recursive"  # 遞迴切分
    SEMANTIC = "semantic"  # 語義切分


class TextChunker:
    """文字切分器"""
    
    def __init__(
        self,
        chunk_size: int = 1000,
        chunk_overlap: int = 200,
        strategy: str = "fixed",
        separators: Optional[List[str]] = None
    ):
        """
        初始化文字切分器
        
        Args:
            chunk_size: 每個 chunk 的字元數
            chunk_overlap: 重疊字元數
            strategy: 切分策略
            separators: 分隔符號列表
        """
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.strategy = strategy
        
        # 預設分隔符號（按優先級排序）
        self.separators = separators or [
            "\n\n",  # 段落
            "\n",    # 行
            "。",    # 句子（中文）
            ".",     # 句子（英文）
            "！",
            "!",
            "？",
            "?",
            "；",
            ";",
            "，",
            ",",
            " ",     # 空格
            ""       # 字元
        ]
    
    def chunk_text(
        self,
        text: str,
        metadata: Optional[Dict] = None
    ) -> List[Dict]:
        """
        切分單個文字
        
        Args:
            text: 輸入文字
            metadata: 元數據
        
        Returns:
            chunks 列表
        """
        if not text or not text.strip():
            return []
        
        # 根據策略選擇方法
        if self.strategy == "fixed":
            chunks = self._chunk_fixed(text)
        elif self.strategy == "recursive":
            chunks = self._chunk_recursive(text)
        else:
            chunks = self._chunk_fixed(text)
        
        # 添加元數據
        result = []
        for i, chunk_text in enumerate(chunks, 1):
            chunk_data = {
                "chunk_id": i,
                "text": chunk_text,
                "char_count": len(chunk_text),
                "metadata": metadata or {}
            }
            result.append(chunk_data)
        
        return result
    
    def chunk_pages(
        self,
        pages: List[Dict],
        progress_callback: Optional[Callable] = None
    ) -> List[Dict]:
        """
        切分多個頁面
        
        Args:
            pages: 頁面列表 [{"page_number": 1, "text": "..."}]
            progress_callback: 進度回調函數
        
        Returns:
            chunks 列表
        """
        all_chunks = []
        chunk_id = 1
        
        for i, page in enumerate(pages, 1):
            page_number = page.get("page_number", i)
            page_text = page.get("text", "")
            
            if not page_text or not page_text.strip():
                continue
            
            # 切分頁面文字
            page_chunks = self._chunk_fixed(page_text)
            
            # 添加元數據
            for chunk_text in page_chunks:
                chunk_data = {
                    "chunk_id": chunk_id,
                    "page_number": page_number,
                    "text": chunk_text,
                    "char_count": len(chunk_text),
                    "metadata": {
                        "source_page": page_number
                    }
                }
                all_chunks.append(chunk_data)
                chunk_id += 1
            
            # 進度回調
            if progress_callback:
                progress_callback(i, len(pages), f"已切分第 {i}/{len(pages)} 頁")
        
        return all_chunks
    
    def chunk_ocr_result(
        self,
        ocr_result: Dict,
        progress_callback: Optional[Callable] = None
    ) -> List[Dict]:
        """
        切分 OCR 結果
        
        Args:
            ocr_result: OCR 結果字典
            progress_callback: 進度回調函數
        
        Returns:
            chunks 列表
        """
        # 檢查格式
        if "pages" in ocr_result:
            # JSON 格式
            return self.chunk_pages(ocr_result["pages"], progress_callback)
        elif "results" in ocr_result:
            # 處理 results 格式
            pages = []
            for format_type, content in ocr_result["results"].items():
                if isinstance(content, str):
                    # 將完整文字視為單頁
                    pages.append({"page_number": 1, "text": content})
                    break
            return self.chunk_pages(pages, progress_callback)
        else:
            # 未知格式，嘗試直接切分
            text = str(ocr_result)
            return self.chunk_text(text)
    
    def _chunk_fixed(self, text: str) -> List[str]:
        """
        固定大小切分
        
        Args:
            text: 輸入文字
        
        Returns:
            chunks 列表
        """
        chunks = []
        start = 0
        text_len = len(text)
        
        while start < text_len:
            # 計算結束位置
            end = start + self.chunk_size
            
            # 如果不是最後一個 chunk，嘗試在分隔符處切分
            if end < text_len:
                # 在 chunk_size 附近尋找最佳分隔點
                best_split = end
                search_start = max(start, end - 100)
                search_end = min(text_len, end + 100)
                
                for sep in self.separators:
                    if not sep:
                        continue
                    
                    # 在範圍內尋找分隔符
                    sep_pos = text.rfind(sep, search_start, search_end)
                    if sep_pos != -1 and sep_pos > start:
                        best_split = sep_pos + len(sep)
                        break
                
                end = best_split
            
            # 提取 chunk
            chunk = text[start:end].strip()
            if chunk:
                chunks.append(chunk)
            
            # 更新起始位置（考慮重疊）
            start = end - self.chunk_overlap if end < text_len else text_len
        
        return chunks
    
    def _chunk_recursive(self, text: str) -> List[str]:
        """
        遞迴切分
        
        Args:
            text: 輸入文字
        
        Returns:
            chunks 列表
        """
        chunks = []
        
        def _split(text: str, separators: List[str]) -> List[str]:
            """遞迴分割函數"""
            if len(text) <= self.chunk_size:
                return [text] if text.strip() else []
            
            if not separators:
                # 沒有分隔符了，使用固定大小切分
                return self._chunk_fixed(text)
            
            # 使用當前分隔符切分
            sep = separators[0]
            if sep:
                parts = text.split(sep)
            else:
                # 空分隔符表示按字元切分
                return self._chunk_fixed(text)
            
            result = []
            current_chunk = ""
            
            for part in parts:
                # 如果當前部分太長，遞迴處理
                if len(part) > self.chunk_size:
                    if current_chunk:
                        result.append(current_chunk.strip())
                        current_chunk = ""
                    result.extend(_split(part, separators[1:]))
                else:
                    # 嘗試添加到當前 chunk
                    test_chunk = current_chunk + sep + part if current_chunk else part
                    if len(test_chunk) <= self.chunk_size:
                        current_chunk = test_chunk
                    else:
                        if current_chunk:
                            result.append(current_chunk.strip())
                        current_chunk = part
            
            if current_chunk:
                result.append(current_chunk.strip())
            
            return result
        
        chunks = _split(text, self.separators)
        return [c for c in chunks if c]
    
    def preview_chunks(
        self,
        text: str,
        max_preview: int = 5
    ) -> List[Dict]:
        """
        預覽切分結果
        
        Args:
            text: 輸入文字
            max_preview: 最大預覽數量
        
        Returns:
            預覽資訊列表
        """
        chunks = self.chunk_text(text)
        
        preview = []
        for chunk in chunks[:max_preview]:
            preview.append({
                "chunk_id": chunk["chunk_id"],
                "char_count": chunk["char_count"],
                "preview": chunk["text"][:200] + "..." if len(chunk["text"]) > 200 else chunk["text"]
            })
        
        return {
            "total_chunks": len(chunks),
            "previewed": len(preview),
            "chunks": preview
        }


# 便利函數
def create_text_chunker(config: Dict) -> TextChunker:
    """
    從配置建立文字切分器
    
    Args:
        config: 配置字典
    
    Returns:
        TextChunker 實例
    """
    chunking_config = config.get("chunking", {})
    
    return TextChunker(
        chunk_size=chunking_config.get("chunk_size", 1000),
        chunk_overlap=chunking_config.get("chunk_overlap", 200),
        strategy=chunking_config.get("strategy", "fixed")
    )
