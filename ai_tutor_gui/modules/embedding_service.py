"""
Embedding 服務模組
支援多種 embedding 模型
"""

import os
import time
from typing import List, Dict, Optional
from enum import Enum
import requests


class EmbeddingProvider(Enum):
    """Embedding 提供者"""
    OPENAI = "openai"
    LOCAL = "local"


class EmbeddingService:
    """Embedding 服務"""
    
    def __init__(
        self,
        provider: str = "openai",
        model: str = "text-embedding-3-small",
        api_key: Optional[str] = None,
        api_base: str = "https://api.openai.com/v1",
        max_retries: int = 3,
        retry_delay: int = 2
    ):
        """
        初始化 Embedding 服務
        
        Args:
            provider: 提供者 ("openai" 或 "local")
            model: 模型名稱
            api_key: API 金鑰（OpenAI 需要）
            api_base: API 基礎 URL
            max_retries: 最大重試次數
            retry_delay: 重試延遲（秒）
        """
        self.provider = provider
        self.model = model
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")
        self.api_base = api_base
        self.max_retries = max_retries
        self.retry_delay = retry_delay
        
        # 模型維度映射
        self.dimension_map = {
            # OpenAI 模型
            "text-embedding-3-small": 1536,
            "text-embedding-3-large": 3072,
            "text-embedding-ada-002": 1536,
            # Sentence Transformers 模型
            "paraphrase-multilingual-MiniLM-L12-v2": 384,
            "distiluse-base-multilingual-cased-v2": 512,
            "all-MiniLM-L6-v2": 384,
        }
        
        # 驗證配置
        if provider == "openai" and not self.api_key:
            raise ValueError("OpenAI provider requires api_key")
        
        # 本地模型不需要 API key
        if provider == "local":
            self.api_key = None
    
    def get_dimension(self) -> int:
        """
        獲取 embedding 維度
        
        Returns:
            維度數
        """
        # 如果是本地模型且已載入，直接從模型獲取維度
        if self.provider == "local" and hasattr(self, '_local_model'):
            return self._local_model.get_sentence_embedding_dimension()
        
        # 否則從映射表獲取
        return self.dimension_map.get(self.model, 384)
    
    def embed_text(self, text: str) -> List[float]:
        """
        對單個文字生成 embedding
        
        Args:
            text: 輸入文字
        
        Returns:
            embedding 向量
        """
        if not text or not text.strip():
            raise ValueError("輸入文字不能為空")
        
        result = self.embed_batch([text])
        return result[0] if result else []
    
    def embed_batch(
        self,
        texts: List[str],
        batch_size: int = 100
    ) -> List[List[float]]:
        """
        批次生成 embeddings
        
        Args:
            texts: 文字列表
            batch_size: 批次大小
        
        Returns:
            embeddings 列表
        """
        if not texts:
            return []
        
        # 過濾空文字
        valid_texts = [t for t in texts if t and t.strip()]
        if not valid_texts:
            return []
        
        # 根據提供者選擇方法
        if self.provider == "openai":
            return self._embed_batch_openai(valid_texts, batch_size)
        elif self.provider == "local":
            return self._embed_batch_local(valid_texts, batch_size)
        else:
            raise ValueError(f"不支援的提供者: {self.provider}")
    
    def _embed_batch_openai(
        self,
        texts: List[str],
        batch_size: int
    ) -> List[List[float]]:
        """
        使用 OpenAI API 批次生成 embeddings
        
        Args:
            texts: 文字列表
            batch_size: 批次大小
        
        Returns:
            embeddings 列表
        """
        all_embeddings = []
        
        # 分批處理
        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            
            # 重試邏輯
            for attempt in range(self.max_retries):
                try:
                    # 調用 OpenAI API
                    response = requests.post(
                        f"{self.api_base}/embeddings",
                        headers={
                            "Authorization": f"Bearer {self.api_key}",
                            "Content-Type": "application/json"
                        },
                        json={
                            "model": self.model,
                            "input": batch
                        },
                        timeout=60
                    )
                    
                    if response.status_code == 200:
                        result = response.json()
                        
                        # 提取 embeddings
                        embeddings = [
                            item["embedding"]
                            for item in sorted(result["data"], key=lambda x: x["index"])
                        ]
                        
                        all_embeddings.extend(embeddings)
                        break
                    else:
                        error_msg = f"API 錯誤: {response.status_code}"
                        try:
                            error_data = response.json()
                            error_msg = error_data.get("error", {}).get("message", error_msg)
                        except:
                            pass
                        
                        if attempt == self.max_retries - 1:
                            raise Exception(error_msg)
                        
                        time.sleep(self.retry_delay)
                
                except requests.exceptions.Timeout:
                    if attempt == self.max_retries - 1:
                        raise Exception("API 請求超時")
                    time.sleep(self.retry_delay)
                
                except Exception as e:
                    if attempt == self.max_retries - 1:
                        raise Exception(f"生成 embedding 失敗: {str(e)}")
                    time.sleep(self.retry_delay)
        
        return all_embeddings
    
    def _embed_batch_local(
        self,
        texts: List[str],
        batch_size: int
    ) -> List[List[float]]:
        """
        使用本地 Sentence Transformers 模型批次生成 embeddings
        
        Args:
            texts: 文字列表
            batch_size: 批次大小
        
        Returns:
            embeddings 列表
        """
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError:
            raise ImportError(
                "請安裝 sentence-transformers: pip install sentence-transformers"
            )
        
        # 懶載入模型（只在第一次呼叫時載入）
        if not hasattr(self, '_local_model'):
            print(f"正在載入本地 Embedding 模型: {self.model}...")
            self._local_model = SentenceTransformer(self.model)
            print("✓ 模型載入完成")
        
        # 生成 embeddings
        embeddings = self._local_model.encode(
            texts,
            batch_size=batch_size,
            show_progress_bar=False,
            convert_to_numpy=True
        )
        
        # 轉換為 list 格式
        return [emb.tolist() for emb in embeddings]
    
    def test_connection(self) -> Dict[str, any]:
        """
        測試服務連接
        
        Returns:
            測試結果
        """
        try:
            # 測試簡單的 embedding
            test_text = "測試連接"
            embedding = self.embed_text(test_text)
            
            return {
                "success": True,
                "provider": self.provider,
                "model": self.model,
                "dimension": len(embedding),
                "message": "連接成功"
            }
        
        except Exception as e:
            return {
                "success": False,
                "provider": self.provider,
                "model": self.model,
                "error": str(e)
            }


# 便利函數
def create_embedding_service(config: Dict) -> EmbeddingService:
    """
    從配置建立 embedding 服務
    
    Args:
        config: 配置字典
    
    Returns:
        EmbeddingService 實例
    """
    embedding_config = config.get("embedding", {})
    
    return EmbeddingService(
        provider=embedding_config.get("provider", "openai"),
        model=embedding_config.get("model", "text-embedding-3-small"),
        api_key=embedding_config.get("api_key"),
        api_base=embedding_config.get("api_base", "https://api.openai.com/v1")
    )
