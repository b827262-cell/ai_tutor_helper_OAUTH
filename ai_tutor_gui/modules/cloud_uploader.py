"""
雲端上傳模組
負責將 OCR 結果上傳到 Manus Web App
"""

import requests
import time
import json
from typing import Dict, Optional, Callable, List
from pathlib import Path


class CloudUploader:
    """雲端上傳器"""
    
    def __init__(
        self,
        api_endpoint: str,
        api_key: str,
        timeout: int = 60,
        max_retries: int = 3,
        chunk_size: int = 5 * 1024 * 1024  # 5MB
    ):
        """
        初始化雲端上傳器
        
        Args:
            api_endpoint: API 端點 URL
            api_key: API 金鑰
            timeout: 請求超時時間（秒）
            max_retries: 最大重試次數
            chunk_size: 分塊上傳大小（位元組）
        """
        self.api_endpoint = api_endpoint.rstrip("/")
        self.api_key = api_key
        self.timeout = timeout
        self.max_retries = max_retries
        self.chunk_size = chunk_size
    
    def test_connection(self) -> Dict[str, any]:
        """
        測試 API 連線
        
        Returns:
            測試結果 {"success": bool, "message": str}
        """
        try:
            # 嘗試呼叫健康檢查端點
            response = requests.get(
                f"{self.api_endpoint}/health",
                headers=self._get_headers(),
                timeout=10
            )
            
            if response.status_code == 200:
                return {
                    "success": True,
                    "message": "連線成功"
                }
            else:
                return {
                    "success": False,
                    "message": f"HTTP {response.status_code}"
                }
        
        except requests.exceptions.Timeout:
            return {
                "success": False,
                "message": "連線超時"
            }
        except requests.exceptions.ConnectionError:
            return {
                "success": False,
                "message": "無法連接到伺服器"
            }
        except Exception as e:
            return {
                "success": False,
                "message": f"連線錯誤: {str(e)}"
            }
    
    def upload_knowledge(
        self,
        data: Dict,
        progress_callback: Optional[Callable[[str, int], None]] = None
    ) -> Dict[str, any]:
        """
        上傳知識庫內容
        
        Args:
            data: 上傳資料字典 {
                "title": str,
                "type": "exam" | "knowledge",
                "source": str,
                "category": str,
                "subject": str (optional),
                "fileName": str,
                "extractedContent": str,
                "pageCount": int,
                "uploadMetadata": dict (optional),
                "vectorIndex": dict (optional) - 向量索引資料,
                "pages": list (optional),
                "vectorIndexMetadata": dict (optional)
            }
            progress_callback: 進度回調函數，接收 (message, percentage)
        
        Returns:
            上傳結果 {
                "success": bool,
                "pdfId": int (if success),
                "message": str,
                "error": str (if failed)
            }
        """
        # 驗證必要欄位
        required_fields = ["title", "type", "category", "fileName", "extractedContent"]
        for field in required_fields:
            if field not in data:
                return {
                    "success": False,
                    "error": f"缺少必要欄位: {field}"
                }
        
        # 準備上傳資料
        upload_data = {
            "title": data["title"],
            "type": data["type"],
            "source": data.get("source", "manual_upload_knowledge"),
            "category": data["category"],
            "subject": data.get("subject", ""),
            "fileName": data["fileName"],
            "extractedContent": data["extractedContent"],
            "pageCount": data.get("pageCount", 1),
            "uploadSource": "local_gui",
            "uploadMetadata": data.get("uploadMetadata", {}),
            "pages": data.get("pages", []),
            "vectorIndexMetadata": data.get("vectorIndexMetadata", {}),
            "vectorIndexData": data.get("vectorIndexData", [])  # 添加向量索引資料
        }
        
        # 添加客戶端版本資訊
        if "uploadMetadata" not in upload_data or not upload_data["uploadMetadata"]:
            upload_data["uploadMetadata"] = {}
        upload_data["uploadMetadata"]["clientVersion"] = "1.0.0"
        
        # 檢查內容大小
        content_size = len(upload_data["extractedContent"].encode("utf-8"))
        
        if progress_callback:
            progress_callback("準備上傳...", 0)
        
        # 如果內容較小，直接上傳
        if content_size < self.chunk_size:
            return self._upload_direct(upload_data, progress_callback)
        else:
            # 分塊上傳
            return self._upload_chunked(upload_data, progress_callback)
    
    def _upload_direct(
        self,
        data: Dict,
        progress_callback: Optional[Callable[[str, int], None]] = None
    ) -> Dict[str, any]:
        """直接上傳（不分塊）"""
        for attempt in range(self.max_retries):
            try:
                if progress_callback:
                    progress_callback(f"上傳中... (嘗試 {attempt + 1}/{self.max_retries})", 50)
                
                # 轉換資料格式以符合雲端 API
                print(f"[DEBUG] Original data keys: {list(data.keys())}")
                print(f"[DEBUG] vectorIndexData exists: {'vectorIndexData' in data}")
                if 'vectorIndexData' in data:
                    print(f"[DEBUG] vectorIndexData length: {len(data['vectorIndexData'])}")
                
                api_data = self._convert_to_api_format(data)
                
                # 調試：顯示 documentType 的實際值
                print(f"[DEBUG] documentType value: {repr(api_data.get('documentType'))}")
                print(f"[DEBUG] documentType type: {type(api_data.get('documentType'))}")
                
                # 使用簡單的 REST API（不是 tRPC）
                # 提取 base URL（去除所有 /api 之後的路徑）
                if '/api/' in self.api_endpoint:
                    base_url = self.api_endpoint.split('/api/')[0]
                else:
                    base_url = self.api_endpoint
                
                upload_url = f"{base_url}/api/gui/knowledge/upload"
                print(f"[DEBUG] Upload URL: {upload_url}")
                print(f"[DEBUG] API data keys: {list(api_data.keys())}")
                print(f"[DEBUG] Chunks count: {len(api_data.get('chunks', []))}")
                
                response = requests.post(
                    upload_url,
                    json=api_data,
                    headers=self._get_headers(),
                    timeout=self.timeout
                )
                
                if progress_callback:
                    progress_callback("處理回應...", 90)
                
                print(f"[DEBUG] Response status: {response.status_code}")
                print(f"[DEBUG] Response headers: {dict(response.headers)}")
                print(f"[DEBUG] Response text (first 500 chars): {response.text[:500]}")
                
                # 檢查回應
                if response.status_code == 200:
                    result = response.json()
                    
                    if progress_callback:
                        progress_callback("上傳完成", 100)
                    
                    if result.get("success"):
                        return {
                            "success": True,
                            "pdfId": result.get("uploadBatchId"),
                            "message": result.get("message", "上傳成功")
                        }
                    else:
                        return {
                            "success": False,
                            "error": result.get("error", "上傳失敗")
                        }
                
                elif response.status_code == 401:
                    return {
                        "success": False,
                        "error": "認證失敗，請檢查 API 金鑰"
                    }
                
                elif response.status_code == 413:
                    return {
                        "success": False,
                        "error": "檔案過大，請聯絡管理員"
                    }
                
                else:
                    error_msg = f"HTTP {response.status_code}"
                    try:
                        error_data = response.json()
                        error_msg = error_data.get("error", error_msg)
                    except:
                        pass
                    
                    if attempt < self.max_retries - 1:
                        time.sleep(5 * (attempt + 1))  # 指數退避
                        continue
                    else:
                        return {
                            "success": False,
                            "error": error_msg
                        }
            
            except requests.exceptions.Timeout:
                if attempt < self.max_retries - 1:
                    if progress_callback:
                        progress_callback(f"請求超時，重試中... ({attempt + 2}/{self.max_retries})", 30)
                    time.sleep(5 * (attempt + 1))
                    continue
                else:
                    return {
                        "success": False,
                        "error": "請求超時"
                    }
            
            except requests.exceptions.ConnectionError:
                if attempt < self.max_retries - 1:
                    if progress_callback:
                        progress_callback(f"連線失敗，重試中... ({attempt + 2}/{self.max_retries})", 30)
                    time.sleep(5 * (attempt + 1))
                    continue
                else:
                    return {
                        "success": False,
                        "error": "無法連接到伺服器"
                    }
            
            except Exception as e:
                return {
                    "success": False,
                    "error": f"上傳錯誤: {str(e)}"
                }
        
        return {
            "success": False,
            "error": "達到最大重試次數"
        }
    
    def _upload_chunked(
        self,
        data: Dict,
        progress_callback: Optional[Callable[[str, int], None]] = None
    ) -> Dict[str, any]:
        """分塊上傳（大檔案）"""
        # 目前簡化實作，直接呼叫 _upload_direct
        # 未來可以實作真正的分塊上傳邏輯
        if progress_callback:
            progress_callback("檔案較大，正在上傳...", 10)
        
        return self._upload_direct(data, progress_callback)
    
    def _convert_to_api_format(self, data: Dict) -> Dict:
        """
        轉換資料格式以符合雲端 API
        
        從舊格式：
        {
            "title": str,
            "type": str,
            "category": str,
            "vectorIndexData": [{"chunk_id": int, "text": str, "embedding": list, ...}]
        }
        
        轉換為新格式：
        {
            "apiKey": str,
            "documentId": str,
            "documentTitle": str,
            "documentType": str,
            "chunks": [{"text": str, "embedding": list, "index": int, "metadata": dict}]
        }
        """
        # 基本資訊
        api_data = {
            "apiKey": self.api_key,
            "documentId": data.get("fileName", "").replace(".pdf", ""),
            "documentTitle": data.get("title", ""),
            "documentType": data.get("category") or None,  # 空字串轉換為 None
            "embeddingModel": "paraphrase-multilingual-MiniLM-L12-v2",
        }
        
        # 轉換向量索引資料
        chunks = []
        vector_index_data = data.get("vectorIndexData", [])
        
        if vector_index_data:
            for chunk_data in vector_index_data:
                chunk = {
                    "text": chunk_data.get("text", ""),
                    "embedding": chunk_data.get("embedding", []),
                    "index": chunk_data.get("chunk_id", 0),
                    "metadata": {
                        "page_number": chunk_data.get("metadata", {}).get("page_number"),
                        "char_count": chunk_data.get("char_count"),
                    }
                }
                chunks.append(chunk)
        
        api_data["chunks"] = chunks
        
        return api_data
    
    def _get_headers(self) -> Dict[str, str]:
        """取得請求標頭"""
        return {
            "Content-Type": "application/json",
            "User-Agent": "AITutorGUI/1.0"
        }
    
    def list_knowledge(
        self,
        type: Optional[str] = None,
        category: Optional[str] = None,
        limit: int = 50,
        offset: int = 0
    ) -> Dict[str, any]:
        """
        列出知識庫項目
        
        Args:
            type: 類型過濾
            category: 分類過濾
            limit: 限制數量
            offset: 偏移量
        
        Returns:
            查詢結果 {
                "success": bool,
                "items": list,
                "total": int,
                "error": str (if failed)
            }
        """
        try:
            params = {
                "limit": limit,
                "offset": offset
            }
            
            if type:
                params["type"] = type
            if category:
                params["category"] = category
            
            response = requests.get(
                f"{self.api_endpoint}/knowledge.list",
                params=params,
                headers=self._get_headers(),
                timeout=self.timeout
            )
            
            if response.status_code == 200:
                result = response.json()
                return {
                    "success": True,
                    "items": result.get("items", []),
                    "total": result.get("total", 0)
                }
            else:
                return {
                    "success": False,
                    "error": f"HTTP {response.status_code}"
                }
        
        except Exception as e:
            return {
                "success": False,
                "error": f"查詢錯誤: {str(e)}"
            }
    
    def delete_knowledge(self, pdf_id: int) -> Dict[str, any]:
        """
        刪除知識庫項目
        
        Args:
            pdf_id: PDF ID
        
        Returns:
            刪除結果 {"success": bool, "message": str, "error": str}
        """
        try:
            response = requests.delete(
                f"{self.api_endpoint}/knowledge.delete",
                json={"id": pdf_id},
                headers=self._get_headers(),
                timeout=self.timeout
            )
            
            if response.status_code == 200:
                result = response.json()
                return {
                    "success": result.get("success", False),
                    "message": result.get("message", "刪除成功")
                }
            else:
                return {
                    "success": False,
                    "error": f"HTTP {response.status_code}"
                }
        
        except Exception as e:
            return {
                "success": False,
                "error": f"刪除錯誤: {str(e)}"
            }


# 測試程式碼
if __name__ == "__main__":
    def progress_callback(message: str, percentage: int):
        print(f"[{percentage}%] {message}")
    
    # 建立上傳器（需要實際的 API 端點和金鑰）
    uploader = CloudUploader(
        api_endpoint="https://your-app.com/api/trpc",
        api_key="your-api-key",
        timeout=60
    )
    
    # 測試連線
    print("測試連線...")
    result = uploader.test_connection()
    if result["success"]:
        print(f"✓ {result['message']}")
    else:
        print(f"✗ {result['message']}")
    
    # 測試上傳（需要實際資料）
    # test_data = {
    #     "title": "測試文件",
    #     "type": "knowledge",
    #     "category": "測試",
    #     "fileName": "test.pdf",
    #     "extractedContent": "這是測試內容...",
    #     "pageCount": 1
    # }
    # 
    # print("\n上傳測試...")
    # result = uploader.upload_knowledge(test_data, progress_callback)
    # if result["success"]:
    #     print(f"✓ 上傳成功，PDF ID: {result['pdfId']}")
    # else:
    #     print(f"✗ 上傳失敗: {result['error']}")
    
    print("\n測試完成")

    def upload_with_vector_index(
        self,
        data: Dict,
        vector_index: Dict,
        progress_callback: Optional[Callable[[str, int], None]] = None
    ) -> Dict[str, any]:
        """
        上傳知識庫內容（包含向量索引）
        
        Args:
            data: 基本資料字典
            vector_index: 向量索引資料
            progress_callback: 進度回調函數
        
        Returns:
            上傳結果
        """
        # 合併資料
        upload_data = {
            **data,
            "hasVectorIndex": True,
            "vectorIndexMetadata": {
                "embeddingModel": vector_index.get("embedding_model"),
                "embeddingDimension": vector_index.get("embedding_dimension"),
                "totalChunks": vector_index.get("total_chunks"),
                "chunkSize": vector_index.get("chunk_size"),
                "chunkOverlap": vector_index.get("chunk_overlap")
            }
        }
        
        # 提取 chunks 資料
        chunks = vector_index.get("chunks", [])
        if chunks:
            # 將 chunks 轉換為頁面格式
            pages = []
            for chunk in chunks:
                page_data = {
                    "pageNumber": chunk.get("page_number", chunk.get("chunk_id")),
                    "content": chunk.get("text", ""),
                    "embedding": chunk.get("embedding", []),
                    "metadata": chunk.get("metadata", {})
                }
                pages.append(page_data)
            
            upload_data["pages"] = pages
        
        # 上傳
        return self.upload_knowledge(upload_data, progress_callback)
