"""
檔案管理模組
負責智能命名、元數據保存和檔案組織
"""

import json
import hashlib
import re
from pathlib import Path
from datetime import datetime
from typing import Dict, Optional
import unicodedata


class FileManager:
    """檔案管理器"""
    
    def __init__(self, output_dir: str = "output"):
        """
        初始化檔案管理器
        
        Args:
            output_dir: 輸出目錄路徑
        """
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
    
    def generate_filename(
        self,
        content: str,
        original_name: str,
        auto_naming: bool = True,
        max_length: int = 50
    ) -> str:
        """
        生成智能檔案名稱
        
        Args:
            content: 文件內容（用於提取標題）
            original_name: 原始檔案名稱
            auto_naming: 是否使用自動命名
            max_length: 檔案名稱最大長度
        
        Returns:
            生成的檔案名稱（不含副檔名）
        """
        if not auto_naming:
            # 使用原始檔案名稱
            return Path(original_name).stem
        
        # 嘗試從內容提取標題
        title = self._extract_title(content)
        
        if title:
            # 清理標題作為檔案名稱
            filename = self._sanitize_filename(title, max_length)
        else:
            # 使用原始檔案名稱
            filename = Path(original_name).stem
        
        # 添加時間戳避免衝突
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"{filename}_{timestamp}"
        
        return filename
    
    def save_file(
        self,
        content: str,
        filename: str,
        format: str,
        metadata: Optional[Dict] = None
    ) -> str:
        """
        保存檔案
        
        Args:
            content: 檔案內容
            filename: 檔案名稱（不含副檔名）
            format: 檔案格式（text, markdown, json, latex）
            metadata: 元數據（可選）
        
        Returns:
            保存的檔案路徑
        """
        # 確定副檔名
        extensions = {
            "text": ".txt",
            "markdown": ".md",
            "json": ".json",
            "latex": ".tex"
        }
        extension = extensions.get(format, ".txt")
        
        # 建立完整檔案路徑
        file_path = self.output_dir / f"{filename}{extension}"
        
        # 如果檔案已存在，添加序號
        counter = 1
        while file_path.exists():
            file_path = self.output_dir / f"{filename}_{counter}{extension}"
            counter += 1
        
        # 保存檔案
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(content)
        
        # 如果有元數據，保存 sidecar 檔案
        if metadata:
            self.save_metadata(str(file_path), metadata)
        
        return str(file_path)
    
    def save_metadata(self, file_path: str, metadata: Dict) -> str:
        """
        保存元數據到 sidecar 檔案
        
        Args:
            file_path: 主檔案路徑
            metadata: 元數據字典
        
        Returns:
            元數據檔案路徑
        """
        file_path = Path(file_path)
        metadata_path = file_path.with_suffix(file_path.suffix + ".meta.json")
        
        # 添加檔案資訊到元數據
        metadata["mainFile"] = file_path.name
        metadata["mainFilePath"] = str(file_path.absolute())
        metadata["metadataSavedAt"] = datetime.now().isoformat()
        
        # 保存元數據
        with open(metadata_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2, ensure_ascii=False)
        
        return str(metadata_path)
    
    def load_metadata(self, file_path: str) -> Optional[Dict]:
        """
        載入元數據
        
        Args:
            file_path: 主檔案路徑
        
        Returns:
            元數據字典，如果不存在則返回 None
        """
        file_path = Path(file_path)
        metadata_path = file_path.with_suffix(file_path.suffix + ".meta.json")
        
        if not metadata_path.exists():
            return None
        
        try:
            with open(metadata_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"載入元數據失敗: {e}")
            return None
    
    def _extract_title(self, content: str, max_lines: int = 20) -> Optional[str]:
        """
        從內容提取標題
        
        Args:
            content: 文件內容
            max_lines: 最多檢查的行數
        
        Returns:
            提取的標題，如果沒有則返回 None
        """
        lines = content.split("\n")
        
        for line in lines[:max_lines]:
            line = line.strip()
            
            # 跳過空行
            if not line:
                continue
            
            # Markdown 標題
            if line.startswith("# "):
                return line[2:].strip()
            
            # 純文字標題（較短的行，可能是標題）
            if len(line) < 100 and len(line) > 5:
                # 排除看起來像元數據的行
                if not any(char in line for char in [":", "=", "|"]):
                    return line
        
        return None
    
    def _sanitize_filename(self, filename: str, max_length: int = 50) -> str:
        """
        清理檔案名稱，移除非法字元
        
        Args:
            filename: 原始檔案名稱
            max_length: 最大長度
        
        Returns:
            清理後的檔案名稱
        """
        # 移除或替換非法字元
        illegal_chars = r'[<>:"/\\|?*\x00-\x1f]'
        filename = re.sub(illegal_chars, "_", filename)
        
        # 移除前後空白
        filename = filename.strip()
        
        # 移除連續的空白和底線
        filename = re.sub(r"[\s_]+", "_", filename)
        
        # 限制長度
        if len(filename) > max_length:
            filename = filename[:max_length]
        
        # 移除末尾的點和底線
        filename = filename.rstrip("._")
        
        # 如果清理後為空，使用預設名稱
        if not filename:
            filename = "document"
        
        return filename
    
    def calculate_file_hash(self, file_path: str) -> str:
        """
        計算檔案的 SHA256 雜湊值
        
        Args:
            file_path: 檔案路徑
        
        Returns:
            雜湊值（十六進位字串）
        """
        sha256_hash = hashlib.sha256()
        
        with open(file_path, "rb") as f:
            # 分塊讀取以處理大檔案
            for byte_block in iter(lambda: f.read(4096), b""):
                sha256_hash.update(byte_block)
        
        return sha256_hash.hexdigest()
    
    def get_output_files(self, filename_base: str) -> Dict[str, str]:
        """
        取得指定基礎檔名的所有輸出檔案
        
        Args:
            filename_base: 基礎檔名（不含副檔名）
        
        Returns:
            檔案字典 {format: file_path}
        """
        files = {}
        
        # 搜尋所有相關檔案
        for file_path in self.output_dir.glob(f"{filename_base}.*"):
            if file_path.suffix == ".json" and file_path.stem.endswith(".meta"):
                continue  # 跳過元數據檔案
            
            # 判斷格式
            if file_path.suffix == ".txt":
                files["text"] = str(file_path)
            elif file_path.suffix == ".md":
                files["markdown"] = str(file_path)
            elif file_path.suffix == ".json":
                files["json"] = str(file_path)
            elif file_path.suffix == ".tex":
                files["latex"] = str(file_path)
        
        return files
    
    def create_upload_package(
        self,
        files: Dict[str, str],
        metadata: Dict,
        package_name: Optional[str] = None
    ) -> str:
        """
        建立上傳套件（JSON 格式）
        
        Args:
            files: 檔案字典 {format: file_path}
            metadata: 元數據
            package_name: 套件名稱（可選）
        
        Returns:
            套件檔案路徑
        """
        if not package_name:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            package_name = f"upload_package_{timestamp}"
        
        package_path = self.output_dir / f"{package_name}.json"
        
        # 讀取所有檔案內容
        contents = {}
        for format_name, file_path in files.items():
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    contents[format_name] = f.read()
            except Exception as e:
                print(f"讀取檔案 {file_path} 失敗: {e}")
        
        # 建立套件
        package = {
            "metadata": metadata,
            "contents": contents,
            "files": files,
            "createdAt": datetime.now().isoformat()
        }
        
        # 保存套件
        with open(package_path, "w", encoding="utf-8") as f:
            json.dump(package, f, indent=2, ensure_ascii=False)
        
        return str(package_path)
    
    def list_output_files(self, pattern: str = "*") -> list[str]:
        """
        列出輸出目錄中的檔案
        
        Args:
            pattern: 檔案模式（glob 格式）
        
        Returns:
            檔案路徑列表
        """
        files = []
        for file_path in self.output_dir.glob(pattern):
            if file_path.is_file() and not file_path.name.endswith(".meta.json"):
                files.append(str(file_path))
        return sorted(files, key=lambda x: Path(x).stat().st_mtime, reverse=True)


# 測試程式碼
if __name__ == "__main__":
    # 建立檔案管理器
    manager = FileManager("test_output")
    
    # 測試生成檔案名稱
    content = """# 民法總則講義
    
    這是一份關於民法總則的講義內容...
    """
    
    filename = manager.generate_filename(
        content=content,
        original_name="document.pdf",
        auto_naming=True
    )
    print(f"生成的檔案名稱: {filename}")
    
    # 測試保存檔案
    metadata = {
        "title": "民法總則講義",
        "category": "法律",
        "pageCount": 50
    }
    
    saved_path = manager.save_file(
        content=content,
        filename=filename,
        format="markdown",
        metadata=metadata
    )
    print(f"檔案已保存: {saved_path}")
    
    # 測試載入元數據
    loaded_metadata = manager.load_metadata(saved_path)
    print(f"載入的元數據: {loaded_metadata}")
    
    # 測試列出檔案
    files = manager.list_output_files()
    print(f"輸出目錄中的檔案: {files}")
    
    # 清理測試檔案
    import shutil
    if Path("test_output").exists():
        shutil.rmtree("test_output")
    
    print("\n測試完成")
