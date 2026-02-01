"""
格式轉換模組
負責將 JSON 格式的 OCR 結果轉換為其他格式（Markdown, LaTeX, Word, Text）
"""

import json
from pathlib import Path
from typing import Dict, List, Optional


class FormatConverter:
    """格式轉換器"""
    
    def __init__(self):
        """初始化格式轉換器"""
        pass
    
    def json_to_markdown(self, json_data: Dict, output_path: str) -> None:
        """
        將 JSON 轉換為 Markdown
        
        Args:
            json_data: OCR JSON 資料
            output_path: 輸出檔案路徑
        """
        try:
            markdown_content = self._convert_json_to_markdown(json_data)
            
            with open(output_path, 'w', encoding='utf-8') as f:
                f.write(markdown_content)
            
            print(f"[INFO] Markdown 轉換成功: {output_path}")
        
        except Exception as e:
            raise Exception(f"Markdown 轉換失敗: {str(e)}")
    
    def json_to_latex(self, json_data: Dict, output_path: str) -> None:
        """
        將 JSON 轉換為 LaTeX
        
        Args:
            json_data: OCR JSON 資料
            output_path: 輸出檔案路徑
        """
        try:
            latex_content = self._convert_json_to_latex(json_data)
            
            with open(output_path, 'w', encoding='utf-8') as f:
                f.write(latex_content)
            
            print(f"[INFO] LaTeX 轉換成功: {output_path}")
        
        except Exception as e:
            raise Exception(f"LaTeX 轉換失敗: {str(e)}")
    
    def json_to_word(self, json_data: Dict, output_path: str) -> None:
        """
        將 JSON 轉換為 Word
        
        Args:
            json_data: OCR JSON 資料
            output_path: 輸出檔案路徑
        """
        try:
            # 需要 python-docx 套件
            try:
                from docx import Document
                from docx.shared import Pt, RGBColor
            except ImportError:
                raise Exception("需要安裝 python-docx 套件: pip install python-docx")
            
            doc = Document()
            
            # 設定標題
            file_name = json_data.get("file_name", "文件")
            doc.add_heading(file_name, 0)
            
            # 添加頁面內容
            pages = json_data.get("pages", [])
            for page_data in pages:
                page_num = page_data.get("page_number", 0)
                text = page_data.get("text", "")
                
                if text.strip():
                    # 添加頁碼標題
                    doc.add_heading(f"第 {page_num} 頁", level=2)
                    
                    # 添加文字內容
                    paragraph = doc.add_paragraph(text)
                    paragraph.style.font.size = Pt(12)
            
            doc.save(output_path)
            print(f"[INFO] Word 轉換成功: {output_path}")
        
        except Exception as e:
            raise Exception(f"Word 轉換失敗: {str(e)}")
    
    def json_to_text(self, json_data: Dict, output_path: str) -> None:
        """
        將 JSON 轉換為純文字
        
        Args:
            json_data: OCR JSON 資料
            output_path: 輸出檔案路徑
        """
        try:
            text_content = self._convert_json_to_text(json_data)
            
            with open(output_path, 'w', encoding='utf-8') as f:
                f.write(text_content)
            
            print(f"[INFO] Text 轉換成功: {output_path}")
        
        except Exception as e:
            raise Exception(f"Text 轉換失敗: {str(e)}")
    
    def _convert_json_to_markdown(self, json_data: Dict) -> str:
        """
        將 JSON 轉換為 Markdown 格式
        
        Args:
            json_data: OCR JSON 資料
        
        Returns:
            Markdown 格式的字串
        """
        lines = []
        
        # 標題
        file_name = json_data.get("file_name", "文件")
        lines.append(f"# {file_name}\n")
        
        # 元資料
        total_pages = json_data.get("total_pages", 0)
        lines.append(f"**總頁數**: {total_pages}\n")
        lines.append("---\n")
        
        # 頁面內容
        pages = json_data.get("pages", [])
        for page_data in pages:
            page_num = page_data.get("page_number", 0)
            text = page_data.get("text", "")
            confidence = page_data.get("confidence", 0)
            
            if text.strip():
                lines.append(f"## 第 {page_num} 頁\n")
                lines.append(f"**信心度**: {confidence:.2%}\n")
                lines.append(f"{text}\n")
                lines.append("---\n")
        
        return "\n".join(lines)
    
    def _convert_json_to_latex(self, json_data: Dict) -> str:
        """
        將 JSON 轉換為 LaTeX 格式
        
        Args:
            json_data: OCR JSON 資料
        
        Returns:
            LaTeX 格式的字串
        """
        lines = []
        
        # LaTeX 文件開頭
        lines.append(r"\documentclass[12pt,a4paper]{article}")
        lines.append(r"\usepackage[utf8]{inputenc}")
        lines.append(r"\usepackage{CJKutf8}")
        lines.append(r"\usepackage{geometry}")
        lines.append(r"\geometry{a4paper,margin=2.5cm}")
        lines.append(r"\begin{document}")
        lines.append(r"\begin{CJK}{UTF8}{bsmi}")
        lines.append("")
        
        # 標題
        file_name = json_data.get("file_name", "文件")
        lines.append(r"\title{" + self._escape_latex(file_name) + "}")
        lines.append(r"\maketitle")
        lines.append("")
        
        # 頁面內容
        pages = json_data.get("pages", [])
        for page_data in pages:
            page_num = page_data.get("page_number", 0)
            text = page_data.get("text", "")
            
            if text.strip():
                lines.append(r"\section*{第 " + str(page_num) + " 頁}")
                lines.append("")
                
                # 轉義特殊字符
                escaped_text = self._escape_latex(text)
                lines.append(escaped_text)
                lines.append("")
                lines.append(r"\vspace{1em}")
                lines.append("")
        
        # LaTeX 文件結尾
        lines.append(r"\end{CJK}")
        lines.append(r"\end{document}")
        
        return "\n".join(lines)
    
    def _convert_json_to_text(self, json_data: Dict) -> str:
        """
        將 JSON 轉換為純文字格式
        
        Args:
            json_data: OCR JSON 資料
        
        Returns:
            純文字格式的字串
        """
        lines = []
        
        # 標題
        file_name = json_data.get("file_name", "文件")
        lines.append(f"{file_name}")
        lines.append("=" * len(file_name))
        lines.append("")
        
        # 元資料
        total_pages = json_data.get("total_pages", 0)
        lines.append(f"總頁數: {total_pages}")
        lines.append("-" * 50)
        lines.append("")
        
        # 頁面內容
        pages = json_data.get("pages", [])
        for page_data in pages:
            page_num = page_data.get("page_number", 0)
            text = page_data.get("text", "")
            
            if text.strip():
                lines.append(f"【第 {page_num} 頁】")
                lines.append("")
                lines.append(text)
                lines.append("")
                lines.append("-" * 50)
                lines.append("")
        
        return "\n".join(lines)
    
    # 別名方法（用於 json_batch_converter.py）
    def convert_to_markdown(self, json_path: str, output_path: str) -> None:
        """別名方法：將 JSON 檔案轉換為 Markdown"""
        with open(json_path, 'r', encoding='utf-8') as f:
            json_data = json.load(f)
        self.json_to_markdown(json_data, output_path)
    
    def convert_to_latex(self, json_path: str, output_path: str) -> None:
        """別名方法：將 JSON 檔案轉換為 LaTeX"""
        with open(json_path, 'r', encoding='utf-8') as f:
            json_data = json.load(f)
        self.json_to_latex(json_data, output_path)
    
    def convert_to_word(self, json_path: str, output_path: str) -> None:
        """別名方法：將 JSON 檔案轉換為 Word"""
        with open(json_path, 'r', encoding='utf-8') as f:
            json_data = json.load(f)
        self.json_to_word(json_data, output_path)
    
    def convert_to_text(self, json_path: str, output_path: str) -> None:
        """別名方法：將 JSON 檔案轉換為 Text"""
        with open(json_path, 'r', encoding='utf-8') as f:
            json_data = json.load(f)
        self.json_to_text(json_data, output_path)
    
    def _escape_latex(self, text: str) -> str:
        """
        轉義 LaTeX 特殊字符
        
        Args:
            text: 原始文字
        
        Returns:
            轉義後的文字
        """
        # LaTeX 特殊字符
        special_chars = {
            '&': r'\&',
            '%': r'\%',
            '$': r'\$',
            '#': r'\#',
            '_': r'\_',
            '{': r'\{',
            '}': r'\}',
            '~': r'\textasciitilde{}',
            '^': r'\textasciicircum{}',
            '\\': r'\textbackslash{}',
        }
        
        for char, escaped in special_chars.items():
            text = text.replace(char, escaped)
        
        return text
