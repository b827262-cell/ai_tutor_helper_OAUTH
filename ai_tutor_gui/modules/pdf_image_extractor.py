"""
PDF 圖片提取模組
使用 PyMuPDF (fitz) 從 PDF 中提取嵌入的圖片
"""

import fitz  # PyMuPDF
import json
from pathlib import Path
from typing import List, Dict, Optional
from dataclasses import dataclass


@dataclass
class ImageInfo:
    """圖片資訊"""
    filename: str
    page: int
    index: int
    width: int
    height: int
    format: str
    size_bytes: int
    position: Dict[str, float]


class PDFImageExtractor:
    """PDF 圖片提取器"""
    
    def __init__(self, min_width: int = 100, min_height: int = 100):
        """
        初始化圖片提取器
        
        Args:
            min_width: 最小圖片寬度（像素），用於過濾小圖示
            min_height: 最小圖片高度（像素）
        """
        self.min_width = min_width
        self.min_height = min_height
    
    def extract_images(
        self,
        pdf_path: str,
        output_dir: str,
        save_info: bool = True
    ) -> Dict[str, any]:
        """
        從 PDF 提取所有圖片
        
        Args:
            pdf_path: PDF 檔案路徑
            output_dir: 輸出目錄
            save_info: 是否保存圖片資訊 JSON
        
        Returns:
            提取結果 {
                "success": bool,
                "total_images": int,
                "images": List[ImageInfo],
                "output_dir": str,
                "error": str (如果失敗)
            }
        """
        pdf_path = Path(pdf_path)
        output_dir = Path(output_dir)
        
        # 驗證 PDF 檔案
        if not pdf_path.exists():
            return {
                "success": False,
                "error": f"PDF 檔案不存在: {pdf_path}"
            }
        
        # 創建輸出目錄
        output_dir.mkdir(parents=True, exist_ok=True)
        
        try:
            # 開啟 PDF
            doc = fitz.open(str(pdf_path))
            images_info = []
            image_count = 0
            
            # 遍歷每一頁
            for page_num in range(len(doc)):
                page = doc[page_num]
                
                # 獲取頁面中的所有圖片
                image_list = page.get_images(full=True)
                
                for img_index, img in enumerate(image_list):
                    try:
                        # 提取圖片
                        xref = img[0]
                        base_image = doc.extract_image(xref)
                        image_bytes = base_image["image"]
                        image_ext = base_image["ext"]
                        image_width = base_image["width"]
                        image_height = base_image["height"]
                        
                        # 過濾小圖片
                        if image_width < self.min_width or image_height < self.min_height:
                            continue
                        
                        # 生成檔名
                        image_filename = f"page{page_num+1}_img{img_index+1}.{image_ext}"
                        image_path = output_dir / image_filename
                        
                        # 保存圖片
                        with open(image_path, "wb") as f:
                            f.write(image_bytes)
                        
                        # 獲取圖片在頁面上的位置
                        rects = page.get_image_rects(xref)
                        position = {}
                        if rects:
                            rect = rects[0]  # 取第一個位置
                            position = {
                                "x": rect.x0,
                                "y": rect.y0,
                                "width": rect.width,
                                "height": rect.height
                            }
                        
                        # 記錄圖片資訊
                        img_info = ImageInfo(
                            filename=image_filename,
                            page=page_num + 1,
                            index=img_index + 1,
                            width=image_width,
                            height=image_height,
                            format=image_ext,
                            size_bytes=len(image_bytes),
                            position=position
                        )
                        images_info.append(img_info)
                        image_count += 1
                        
                    except Exception as e:
                        print(f"[WARNING] 提取圖片失敗 (頁 {page_num+1}, 圖 {img_index+1}): {e}")
                        continue
            
            doc.close()
            
            # 保存圖片資訊 JSON
            if save_info and image_count > 0:
                info_path = output_dir.parent / f"{output_dir.name}_info.json"
                self._save_images_info(images_info, info_path)
            
            return {
                "success": True,
                "total_images": image_count,
                "images": [vars(img) for img in images_info],
                "output_dir": str(output_dir)
            }
            
        except Exception as e:
            return {
                "success": False,
                "error": f"提取圖片失敗: {str(e)}"
            }
    
    def _save_images_info(self, images_info: List[ImageInfo], output_path: Path) -> None:
        """
        保存圖片資訊到 JSON 檔案
        
        Args:
            images_info: 圖片資訊列表
            output_path: 輸出檔案路徑
        """
        info_dict = {
            "total_images": len(images_info),
            "images": [vars(img) for img in images_info]
        }
        
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(info_dict, f, ensure_ascii=False, indent=2)
    
    def get_image_count(self, pdf_path: str) -> int:
        """
        快速獲取 PDF 中的圖片數量（不提取）
        
        Args:
            pdf_path: PDF 檔案路徑
        
        Returns:
            圖片數量
        """
        try:
            doc = fitz.open(str(pdf_path))
            count = 0
            
            for page_num in range(len(doc)):
                page = doc[page_num]
                image_list = page.get_images(full=True)
                
                for img in image_list:
                    xref = img[0]
                    base_image = doc.extract_image(xref)
                    if (base_image["width"] >= self.min_width and 
                        base_image["height"] >= self.min_height):
                        count += 1
            
            doc.close()
            return count
            
        except Exception:
            return 0


# 測試程式碼
if __name__ == "__main__":
    # 測試圖片提取
    extractor = PDFImageExtractor(min_width=100, min_height=100)
    
    # 示例用法
    result = extractor.extract_images(
        pdf_path="test.pdf",
        output_dir="output/test_images",
        save_info=True
    )
    
    if result["success"]:
        print(f"成功提取 {result['total_images']} 張圖片")
        print(f"輸出目錄: {result['output_dir']}")
    else:
        print(f"提取失敗: {result['error']}")
