#!/usr/bin/env python3
"""
向量索引功能測試腳本（本地 Sentence Transformers 模型）
測試 embedding_service, text_chunker, vector_indexer 模組
"""

import sys
from pathlib import Path

# 添加 modules 目錄到路徑
sys.path.insert(0, str(Path(__file__).parent / "ai_tutor_gui"))

from modules.embedding_service import EmbeddingService
from modules.text_chunker import TextChunker
from modules.vector_indexer import VectorIndexer


def test_text_chunker():
    """測試文字切分功能"""
    print("=" * 60)
    print("測試 1: 文字切分功能")
    print("=" * 60)
    
    # 準備測試文字
    test_text = """
    這是一段測試文字。我們將測試文字切分功能是否正常運作。
    
    文字切分是向量索引的第一步，它將長文本切分成較小的片段（chunks）。
    每個片段應該保持語義完整性，並且相鄰片段之間應該有一定的重疊。
    
    這樣可以確保在檢索時不會因為切分點而遺失重要資訊。
    """ * 10  # 重複 10 次以產生足夠長的文字
    
    try:
        chunker = TextChunker(
            chunk_size=200,
            chunk_overlap=50,
            strategy="fixed"
        )
        
        chunks = chunker.chunk_text(test_text)
        
        print(f"✓ 原始文字長度: {len(test_text)} 字元")
        print(f"✓ 切分後 chunks 數量: {len(chunks)}")
        print(f"✓ 第一個 chunk: {chunks[0]['text'][:100]}...")
        print(f"✓ 第一個 chunk 長度: {chunks[0]['char_count']} 字元")
        
        return True
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def test_embedding_service():
    """測試 Embedding 服務（本地模型）"""
    try:
        print("\n" + "=" * 60)
        print("測試 2: Embedding 服務（本地 Sentence Transformers）")
        print("=" * 60)
        
        # 建立服務（使用本地模型）
        print("正在初始化本地 Embedding 模型...")
        service = EmbeddingService(
            provider="local",
            model="paraphrase-multilingual-MiniLM-L12-v2"
        )
        
        # 測試文字
        test_texts = [
            "這是第一段測試文字",
            "這是第二段測試文字"
        ]
        
        print(f"正在生成 {len(test_texts)} 個文字的 embeddings...")
        embeddings = service.embed_batch(test_texts)
        
        print(f"✓ 成功生成 {len(embeddings)} 個 embeddings")
        print(f"✓ Embedding 維度: {len(embeddings[0])}")
        print(f"✓ 第一個 embedding 前 5 個值: {embeddings[0][:5]}")
        
        return True
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def test_vector_indexer():
    """測試向量索引器"""
    try:
        print("\n" + "=" * 60)
        print("測試 3: 向量索引器（本地模型）")
        print("=" * 60)
        
        # 讀取配置（使用本地模型）
        config = {
            "embedding": {
                "provider": "local",
                "model": "paraphrase-multilingual-MiniLM-L12-v2"
            },
            "chunking": {
                "chunk_size": 200,
                "chunk_overlap": 50,
                "strategy": "fixed"
            }
        }
        
        # 建立索引器
        print("正在初始化向量索引器...")
        indexer = VectorIndexer(
            provider=config["embedding"]["provider"],
            model=config["embedding"]["model"],
            chunk_size=config["chunking"]["chunk_size"],
            chunk_overlap=config["chunking"]["chunk_overlap"]
        )
        
        # 測試文字
        test_text = """
        這是一段較長的測試文字，用於測試向量索引器的完整功能。
        
        向量索引器會先將文字切分成多個片段，然後對每個片段生成向量嵌入。
        這些向量可以用於後續的語義搜尋和 RAG 問答系統。
        
        本系統使用完全免費的 Sentence Transformers 模型，
        不需要任何 API 金鑰，可以完全離線運作。
        """ * 5
        
        # 進度回調
        def progress_callback(message, percentage):
            print(f"  [{percentage:3d}%] {message}")
        
        print("正在建立向量索引...")
        result = indexer.create_index(
            text=test_text,
            source_file="test.txt",
            progress_callback=progress_callback
        )
        
        if result.get("success"):
            print(f"✓ 向量索引建立成功")
            print(f"✓ 總 chunks 數: {result['total_chunks']}")
            print(f"✓ Embedding 維度: {result['embedding_dimension']}")
            print(f"✓ 使用模型: {result['model']}")
            return True
        else:
            print(f"✗ 向量索引建立失敗: {result.get('error')}")
            return False
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def main():
    """主測試函數"""
    print("=" * 60)
    print("AI 課輔助教系統 - 向量索引功能測試（本地模型）")
    print("=" * 60)
    
    results = {
        "文字切分": test_text_chunker(),
        "Embedding 服務": test_embedding_service(),
        "向量索引器": test_vector_indexer()
    }
    
    # 輸出測試結果摘要
    print("\n" + "=" * 60)
    print("測試結果摘要")
    print("=" * 60)
    
    for test_name, result in results.items():
        status = "✓ 通過" if result else "✗ 失敗"
        print(f"{test_name:20s}: {status}")
    
    # 統計
    passed = sum(1 for r in results.values() if r)
    failed = len(results) - passed
    
    print(f"\n總計: {passed} 通過, {failed} 失敗")
    
    if failed == 0:
        print("✓ 所有測試通過！")
        return 0
    else:
        print("⚠ 部分測試失敗，請檢查錯誤訊息")
        return 1


if __name__ == "__main__":
    exit(main())
