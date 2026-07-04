"""
批次處理器增強功能測試腳本
測試 JSON 保存和格式轉換功能，同時驗證現有功能不受影響
"""

import sys
import os
from pathlib import Path

# 添加模組路徑
sys.path.insert(0, str(Path(__file__).parent))

from ai_tutor_gui.modules.batch_processor_enhanced import (
    BatchProcessor, BatchConfig, BatchFile, FileStatus
)
from ai_tutor_gui.modules.format_converter import FormatConverter


class MockOCRProcessor:
    """模擬 OCR 處理器"""
    def process_file(self, file_path, output_formats, progress_callback=None):
        """模擬 OCR 處理"""
        if progress_callback:
            progress_callback("Processing...", 50)
        
        return {
            "success": True,
            "results": {
                "text": "這是測試文字內容",
                "markdown": "# 測試文件\n\n這是測試文字內容",
                "json": '{"file_name": "test.pdf", "total_pages": 2, "pages": [{"page_number": 1, "text": "第一頁內容", "confidence": 0.95}, {"page_number": 2, "text": "第二頁內容", "confidence": 0.92}]}'
            },
            "metadata": {
                "total_pages": 2,
                "processing_time": 1.5
            },
            "pages": [
                {"page_number": 1, "text": "第一頁內容"},
                {"page_number": 2, "text": "第二頁內容"}
            ],
            "text": "這是測試文字內容"
        }


class MockFileManager:
    """模擬檔案管理器"""
    def __init__(self, output_dir):
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
    
    def generate_filename(self, content, original_name, auto_naming=True):
        """生成檔案名稱"""
        if auto_naming:
            return "test_output"
        return Path(original_name).stem
    
    def save_file(self, content, filename, format, metadata):
        """保存檔案"""
        output_path = self.output_dir / f"{filename}.{format}"
        with open(output_path, 'w', encoding='utf-8') as f:
            f.write(content)
        return str(output_path)


class MockVectorIndexer:
    """模擬向量索引器"""
    def create_index(self, text, source_file, progress_callback=None):
        """模擬建立向量索引"""
        if progress_callback:
            progress_callback("Indexing...", 50)
        
        return {
            "success": True,
            "chunks": [
                {"text": "chunk1", "embedding": [0.1, 0.2, 0.3]},
                {"text": "chunk2", "embedding": [0.4, 0.5, 0.6]}
            ],
            "embedding_model": "test-model",
            "embedding_dimension": 3,
            "total_chunks": 2
        }


class MockCloudUploader:
    """模擬雲端上傳器"""
    def upload_knowledge(self, data, progress_callback=None):
        """模擬雲端上傳"""
        if progress_callback:
            progress_callback("Uploading...", 50)
        
        return {
            "success": True,
            "pdf_id": 12345
        }


def test_backward_compatibility():
    """測試 1：向後相容性測試（現有功能不受影響）"""
    print("\n" + "=" * 60)
    print("測試 1：向後相容性測試")
    print("=" * 60)
    
    # 創建測試目錄
    test_dir = Path("test_output/backward_compatibility")
    test_dir.mkdir(parents=True, exist_ok=True)
    
    # 創建模擬物件
    ocr_processor = MockOCRProcessor()
    file_manager = MockFileManager(test_dir)
    vector_indexer = MockVectorIndexer()
    cloud_uploader = MockCloudUploader()
    
    # 創建批次處理器（不使用新功能）
    processor = BatchProcessor(
        ocr_processor=ocr_processor,
        file_manager=file_manager,
        vector_indexer=vector_indexer,
        cloud_uploader=cloud_uploader
    )
    
    # 設定配置（使用預設值，新功能關閉）
    config = BatchConfig(
        output_format="markdown",
        enable_vector_index=True,
        enable_cloud_upload=True,
        # save_json_intermediate=False  # 預設關閉
        # export_additional_formats=[]  # 預設空列表
    )
    processor.set_config(config)
    
    # 添加測試檔案
    processor.add_files(["test_file_1.pdf"])
    
    # 處理檔案
    print("\n開始處理（使用現有功能）...")
    processor.start_processing()
    
    # 等待處理完成
    import time
    while processor.is_processing():
        time.sleep(0.1)
    
    # 檢查結果
    stats = processor.get_stats()
    print(f"\n處理結果:")
    print(f"  總檔案數: {stats.total_files}")
    print(f"  完成檔案數: {stats.completed_files}")
    print(f"  失敗檔案數: {stats.failed_files}")
    
    # 驗證
    assert stats.completed_files == 1, "應該有 1 個檔案完成"
    assert stats.failed_files == 0, "不應該有失敗的檔案"
    
    # 檢查檔案
    file = processor.files[0]
    assert file.status == FileStatus.COMPLETED, "檔案狀態應該是 COMPLETED"
    assert file.output_file, "應該有輸出檔案"
    assert not file.json_file, "不應該有 JSON 檔案（功能未啟用）"
    assert len(file.exported_files) == 0, "不應該有匯出檔案（功能未啟用）"
    
    print("\n✅ 測試 1 通過：現有功能正常運作，新功能未啟用時不影響")


def test_json_save_feature():
    """測試 2：JSON 保存功能"""
    print("\n" + "=" * 60)
    print("測試 2：JSON 保存功能")
    print("=" * 60)
    
    # 創建測試目錄
    test_dir = Path("test_output/json_save")
    test_dir.mkdir(parents=True, exist_ok=True)
    
    # 創建模擬物件
    ocr_processor = MockOCRProcessor()
    file_manager = MockFileManager(test_dir)
    
    # 創建批次處理器
    processor = BatchProcessor(
        ocr_processor=ocr_processor,
        file_manager=file_manager
    )
    
    # 設定配置（啟用 JSON 保存）
    config = BatchConfig(
        output_format="markdown",
        save_json_intermediate=True,  # 啟用 JSON 保存
        json_output_dir=str(test_dir / "json_output")
    )
    processor.set_config(config)
    
    # 添加測試檔案
    processor.add_files(["test_file_2.pdf"])
    
    # 處理檔案
    print("\n開始處理（啟用 JSON 保存）...")
    processor.start_processing()
    
    # 等待處理完成
    import time
    while processor.is_processing():
        time.sleep(0.1)
    
    # 檢查結果
    stats = processor.get_stats()
    print(f"\n處理結果:")
    print(f"  總檔案數: {stats.total_files}")
    print(f"  完成檔案數: {stats.completed_files}")
    
    # 驗證
    file = processor.files[0]
    assert file.status == FileStatus.COMPLETED, "檔案狀態應該是 COMPLETED"
    assert file.json_file, "應該有 JSON 檔案"
    assert Path(file.json_file).exists(), "JSON 檔案應該存在"
    
    print(f"\n✅ 測試 2 通過：JSON 檔案已保存到 {file.json_file}")


def test_format_export_feature():
    """測試 3：格式匯出功能"""
    print("\n" + "=" * 60)
    print("測試 3：格式匯出功能")
    print("=" * 60)
    
    # 創建測試目錄
    test_dir = Path("test_output/format_export")
    test_dir.mkdir(parents=True, exist_ok=True)
    
    # 創建模擬物件
    ocr_processor = MockOCRProcessor()
    file_manager = MockFileManager(test_dir)
    format_converter = FormatConverter()
    
    # 創建批次處理器
    processor = BatchProcessor(
        ocr_processor=ocr_processor,
        file_manager=file_manager,
        format_converter=format_converter
    )
    
    # 設定配置（啟用格式匯出）
    config = BatchConfig(
        output_format="markdown",
        export_additional_formats=["latex", "text"],  # 匯出 LaTeX 和 Text
        export_output_dir=str(test_dir / "exports")
    )
    processor.set_config(config)
    
    # 添加測試檔案
    processor.add_files(["test_file_3.pdf"])
    
    # 處理檔案
    print("\n開始處理（啟用格式匯出）...")
    processor.start_processing()
    
    # 等待處理完成
    import time
    while processor.is_processing():
        time.sleep(0.1)
    
    # 檢查結果
    stats = processor.get_stats()
    print(f"\n處理結果:")
    print(f"  總檔案數: {stats.total_files}")
    print(f"  完成檔案數: {stats.completed_files}")
    
    # 驗證
    file = processor.files[0]
    assert file.status == FileStatus.COMPLETED, "檔案狀態應該是 COMPLETED"
    assert "latex" in file.exported_files, "應該有 LaTeX 檔案"
    assert "text" in file.exported_files, "應該有 Text 檔案"
    assert Path(file.exported_files["latex"]).exists(), "LaTeX 檔案應該存在"
    assert Path(file.exported_files["text"]).exists(), "Text 檔案應該存在"
    
    print(f"\n✅ 測試 3 通過：格式已匯出")
    print(f"  LaTeX: {file.exported_files['latex']}")
    print(f"  Text: {file.exported_files['text']}")


def test_all_features_combined():
    """測試 4：所有功能組合測試"""
    print("\n" + "=" * 60)
    print("測試 4：所有功能組合測試")
    print("=" * 60)
    
    # 創建測試目錄
    test_dir = Path("test_output/all_features")
    test_dir.mkdir(parents=True, exist_ok=True)
    
    # 創建模擬物件
    ocr_processor = MockOCRProcessor()
    file_manager = MockFileManager(test_dir)
    vector_indexer = MockVectorIndexer()
    cloud_uploader = MockCloudUploader()
    format_converter = FormatConverter()
    
    # 創建批次處理器
    processor = BatchProcessor(
        ocr_processor=ocr_processor,
        file_manager=file_manager,
        vector_indexer=vector_indexer,
        cloud_uploader=cloud_uploader,
        format_converter=format_converter
    )
    
    # 設定配置（啟用所有功能）
    config = BatchConfig(
        output_format="markdown",
        enable_vector_index=True,
        enable_cloud_upload=True,
        save_json_intermediate=True,  # 新功能
        export_additional_formats=["latex", "text", "markdown"],  # 新功能
        json_output_dir=str(test_dir / "json"),
        export_output_dir=str(test_dir / "exports")
    )
    processor.set_config(config)
    
    # 添加測試檔案
    processor.add_files(["test_file_4.pdf"])
    
    # 處理檔案
    print("\n開始處理（啟用所有功能）...")
    processor.start_processing()
    
    # 等待處理完成
    import time
    while processor.is_processing():
        time.sleep(0.1)
    
    # 檢查結果
    stats = processor.get_stats()
    print(f"\n處理結果:")
    print(f"  總檔案數: {stats.total_files}")
    print(f"  完成檔案數: {stats.completed_files}")
    
    # 驗證
    file = processor.files[0]
    assert file.status == FileStatus.COMPLETED, "檔案狀態應該是 COMPLETED"
    assert file.output_file, "應該有主輸出檔案"
    assert file.json_file, "應該有 JSON 檔案"
    assert len(file.exported_files) == 3, "應該有 3 個匯出檔案"
    assert file.pdf_id, "應該有雲端 PDF ID"
    
    print(f"\n✅ 測試 4 通過：所有功能正常運作")
    print(f"  主輸出: {file.output_file}")
    print(f"  JSON: {file.json_file}")
    print(f"  匯出檔案: {list(file.exported_files.keys())}")
    print(f"  雲端 ID: {file.pdf_id}")


def main():
    """執行所有測試"""
    print("\n" + "=" * 60)
    print("批次處理器增強功能測試")
    print("=" * 60)
    
    try:
        # 測試 1：向後相容性
        test_backward_compatibility()
        
        # 測試 2：JSON 保存
        test_json_save_feature()
        
        # 測試 3：格式匯出
        test_format_export_feature()
        
        # 測試 4：所有功能組合
        test_all_features_combined()
        
        print("\n" + "=" * 60)
        print("✅ 所有測試通過！")
        print("=" * 60)
        print("\n總結:")
        print("  ✅ 現有功能不受影響（向後相容）")
        print("  ✅ JSON 保存功能正常")
        print("  ✅ 格式匯出功能正常")
        print("  ✅ 所有功能可以組合使用")
        print("\n新功能已成功整合，不會破壞現有機制！")
        
    except AssertionError as e:
        print(f"\n❌ 測試失敗: {e}")
        return 1
    except Exception as e:
        print(f"\n❌ 測試錯誤: {e}")
        import traceback
        traceback.print_exc()
        return 1
    
    return 0


if __name__ == "__main__":
    sys.exit(main())
