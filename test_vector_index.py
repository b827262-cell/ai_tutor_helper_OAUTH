#!/usr/bin/env python3
"""
向量索引功能測試腳本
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
        print(f"✗ 測試失敗: {e}")
        return False


def test_embedding_service():
    """測試 Embedding 服務（需要 API Key）"""
    print("\n" + "=" * 60)
    print("測試 2: Embedding 服務")
    print("=" * 60)
    
    # 檢查是否有 API Key
    import os
    api_key = os.environ.get("OPENAI_API_KEY")
    
    if not api_key:
        print("⚠ 跳過測試: 未設定 OPENAI_API_KEY 環境變數")
        print("  提示: 執行 'export OPENAI_API_KEY=sk-...' 來設定")
        return None
    
    try:
        service = EmbeddingService(
            provider="openai",
            model="text-embedding-3-small",
            api_key=api_key
        )
        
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
        print(f"✗ 測試失敗: {e}")
        return False


def test_vector_indexer():
    """測試向量索引器（需要 API Key）"""
    print("\n" + "=" * 60)
    print("測試 3: 向量索引器")
    print("=" * 60)
    
    # 檢查是否有 API Key
    import os
    api_key = os.environ.get("OPENAI_API_KEY")
    
    if not api_key:
        print("⚠ 跳過測試: 未設定 OPENAI_API_KEY 環境變數")
        return None
    
    try:
        indexer = VectorIndexer(
            provider="openai",
            model="text-embedding-3-small",
            api_key=api_key
        )
        
        test_text = """
        人工智慧（Artificial Intelligence, AI）是電腦科學的一個分支。
        它企圖了解智慧的實質，並生產出一種新的能以人類智慧相似的方式做出反應的智慧機器。
        
        機器學習是人工智慧的一個子領域，專注於讓電腦系統從數據中學習和改進。
        深度學習則是機器學習的一個分支，使用神經網路來模擬人腦的運作方式。
        
        自然語言處理（NLP）是人工智慧的另一個重要領域，專注於讓電腦理解和生成人類語言。
        """ * 5
        
        def progress_callback(message, percentage):
            print(f"  [{percentage:3d}%] {message}")
        
        print("正在建立向量索引...")
        result = indexer.create_index(
            text=test_text,
            source_file="test.txt",
            chunk_size=200,
            chunk_overlap=50,
            progress_callback=progress_callback
        )
        
        if result["success"]:
            print(f"\n✓ 向量索引建立成功")
            print(f"✓ 總 chunks 數: {result['total_chunks']}")
            print(f"✓ Embedding 模型: {result['embedding_model']}")
            print(f"✓ Embedding 維度: {result['embedding_dimension']}")
            print(f"✓ Chunk 大小: {result['chunk_size']}")
            print(f"✓ Chunk 重疊: {result['chunk_overlap']}")
            
            # 顯示第一個 chunk 的資訊
            if result['chunks']:
                first_chunk = result['chunks'][0]
                print(f"\n第一個 chunk 資訊:")
                print(f"  - ID: {first_chunk['chunk_id']}")
                print(f"  - 文字: {first_chunk['text'][:100]}...")
                print(f"  - 字元數: {first_chunk['char_count']}")
                print(f"  - Embedding 維度: {first_chunk['embedding_dimension']}")
            
            return True
        else:
            print(f"✗ 向量索引建立失敗: {result.get('error')}")
            return False
    
    except Exception as e:
        print(f"✗ 測試失敗: {e}")
        import traceback
        traceback.print_exc()
        return False


def main():
    """主測試函數"""
    print("\n" + "=" * 60)
    print("AI 課輔助教系統 - 向量索引功能測試")
    print("=" * 60 + "\n")
    
    results = []
    
    # 測試 1: 文字切分
    results.append(("文字切分", test_text_chunker()))
    
    # 測試 2: Embedding 服務
    results.append(("Embedding 服務", test_embedding_service()))
    
    # 測試 3: 向量索引器
    results.append(("向量索引器", test_vector_indexer()))
    
    # 顯示測試結果摘要
    print("\n" + "=" * 60)
    print("測試結果摘要")
    print("=" * 60)
    
    for name, result in results:
        if result is True:
            status = "✓ 通過"
        elif result is False:
            status = "✗ 失敗"
        else:
            status = "⚠ 跳過"
        
        print(f"{name:20s}: {status}")
    
    # 統計
    passed = sum(1 for _, r in results if r is True)
    failed = sum(1 for _, r in results if r is False)
    skipped = sum(1 for _, r in results if r is None)
    
    print(f"\n總計: {passed} 通過, {failed} 失敗, {skipped} 跳過")
    
    if failed > 0:
        print("\n⚠ 部分測試失敗，請檢查錯誤訊息")
        return 1
    elif skipped > 0:
        print("\n⚠ 部分測試被跳過（可能需要設定 API Key）")
        return 0
    else:
        print("\n✓ 所有測試通過！")
        return 0


if __name__ == "__main__":
    sys.exit(main())
