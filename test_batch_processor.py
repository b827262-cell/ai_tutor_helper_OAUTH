#!/usr/bin/env python3
"""
批次處理功能測試腳本
測試 BatchProcessor 模組的核心功能
"""

import sys
from pathlib import Path

# 添加 modules 目錄到路徑
sys.path.insert(0, str(Path(__file__).parent / "ai_tutor_gui"))

from modules.batch_processor import BatchProcessor, BatchConfig, BatchFile, FileStatus


def test_batch_file():
    """測試 BatchFile 資料結構"""
    print("=" * 60)
    print("測試 1: BatchFile 資料結構")
    print("=" * 60)
    
    try:
        file = BatchFile(
            file_path="/test/example.pdf",
            file_name="example.pdf",
            file_size=1024000,
            page_count=10
        )
        
        print(f"✓ 檔案路徑: {file.file_path}")
        print(f"✓ 檔案名稱: {file.file_name}")
        print(f"✓ 檔案大小: {file.file_size} bytes")
        print(f"✓ 頁數: {file.page_count}")
        print(f"✓ 狀態: {file.status}")
        print(f"✓ 進度: {file.progress}%")
        
        return True
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def test_batch_config():
    """測試 BatchConfig 設定"""
    print("\n" + "=" * 60)
    print("測試 2: BatchConfig 設定")
    print("=" * 60)
    
    try:
        config = BatchConfig(
            output_format="markdown",
            enable_vector_index=True,
            enable_cloud_upload=True,
            auto_extract_title=True,
            category="講義",
            source="考選部",
            subject="國文"
        )
        
        print(f"✓ 輸出格式: {config.output_format}")
        print(f"✓ 向量索引: {config.enable_vector_index}")
        print(f"✓ 雲端上傳: {config.enable_cloud_upload}")
        print(f"✓ 自動標題: {config.auto_extract_title}")
        print(f"✓ 分類: {config.category}")
        print(f"✓ 來源: {config.source}")
        print(f"✓ 科目: {config.subject}")
        
        return True
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def test_batch_processor_init():
    """測試 BatchProcessor 初始化"""
    print("\n" + "=" * 60)
    print("測試 3: BatchProcessor 初始化")
    print("=" * 60)
    
    try:
        # 建立 Mock 物件
        class MockOCRProcessor:
            pass
        
        class MockFileManager:
            pass
        
        processor = BatchProcessor(
            ocr_processor=MockOCRProcessor(),
            file_manager=MockFileManager()
        )
        
        print(f"✓ 批次處理器已初始化")
        print(f"✓ 檔案清單: {len(processor.files)} 個")
        print(f"✓ 處理狀態: {'處理中' if processor.is_processing() else '未處理'}")
        
        return True
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def test_file_management():
    """測試檔案管理功能"""
    print("\n" + "=" * 60)
    print("測試 4: 檔案管理功能")
    print("=" * 60)
    
    try:
        class MockOCRProcessor:
            pass
        
        class MockFileManager:
            pass
        
        processor = BatchProcessor(
            ocr_processor=MockOCRProcessor(),
            file_manager=MockFileManager()
        )
        
        # 添加檔案
        test_files = [
            "/test/file1.pdf",
            "/test/file2.pdf",
            "/test/file3.pdf"
        ]
        processor.add_files(test_files)
        
        print(f"✓ 已添加 {len(processor.files)} 個檔案")
        
        # 檢查檔案
        for i, file in enumerate(processor.files):
            print(f"  檔案 {i+1}: {file.file_name}")
        
        # 移除檔案
        processor.remove_file(1)
        print(f"✓ 移除後剩餘 {len(processor.files)} 個檔案")
        
        # 清空檔案
        processor.clear_files()
        print(f"✓ 清空後剩餘 {len(processor.files)} 個檔案")
        
        return True
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def test_stats():
    """測試統計功能"""
    print("\n" + "=" * 60)
    print("測試 5: 統計功能")
    print("=" * 60)
    
    try:
        class MockOCRProcessor:
            pass
        
        class MockFileManager:
            pass
        
        processor = BatchProcessor(
            ocr_processor=MockOCRProcessor(),
            file_manager=MockFileManager()
        )
        
        # 添加測試檔案
        test_files = [
            "/test/file1.pdf",
            "/test/file2.pdf",
            "/test/file3.pdf"
        ]
        processor.add_files(test_files)
        
        # 設定不同狀態
        processor.files[0].status = FileStatus.COMPLETED
        processor.files[0].page_count = 10
        processor.files[1].status = FileStatus.PROCESSING_OCR
        processor.files[1].page_count = 8
        processor.files[2].status = FileStatus.PENDING
        processor.files[2].page_count = 12
        
        # 取得統計
        stats = processor.get_stats()
        
        print(f"✓ 總檔案數: {stats.total_files}")
        print(f"✓ 完成: {stats.completed_files}")
        print(f"✓ 處理中: {stats.processing_files}")
        print(f"✓ 等待: {stats.pending_files}")
        print(f"✓ 失敗: {stats.failed_files}")
        print(f"✓ 總頁數: {stats.total_pages}")
        
        return True
    
    except Exception as e:
        print(f"✗ 測試失敗: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def main():
    """主測試函數"""
    print("=" * 60)
    print("AI 課輔助教系統 - 批次處理功能測試")
    print("=" * 60)
    
    results = {
        "BatchFile 資料結構": test_batch_file(),
        "BatchConfig 設定": test_batch_config(),
        "BatchProcessor 初始化": test_batch_processor_init(),
        "檔案管理功能": test_file_management(),
        "統計功能": test_stats()
    }
    
    # 輸出測試結果摘要
    print("\n" + "=" * 60)
    print("測試結果摘要")
    print("=" * 60)
    
    for test_name, result in results.items():
        status = "✓ 通過" if result else "✗ 失敗"
        print(f"{test_name:30s}: {status}")
    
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
