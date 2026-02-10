#!/usr/bin/env python3
"""
生成對話 PDF 檔案的 Python 腳本
使用 fpdf2 庫生成 PDF
"""

import sys
import json
from fpdf import FPDF
from datetime import datetime

class ConversationPDF(FPDF):
    def header(self):
        # 標題
        self.set_font('Arial', 'B', 16)
        self.cell(0, 10, 'iBrain Conversation Export', 0, 1, 'C')
        self.ln(5)

    def footer(self):
        # 頁碼
        self.set_y(-15)
        self.set_font('Arial', 'I', 8)
        self.cell(0, 10, f'Page {self.page_no()}', 0, 0, 'C')

def generate_conversation_pdf(data, output_path):
    """
    生成對話 PDF
    
    Args:
        data: dict with keys: title, createdAt, messages (list of {role, content})
        output_path: PDF 輸出路徑
    """
    pdf = ConversationPDF()
    pdf.add_page()
    pdf.set_auto_page_break(auto=True, margin=15)
    
    # 對話標題
    pdf.set_font('Arial', 'B', 14)
    pdf.cell(0, 10, f"Title: {data.get('title', 'Untitled')}", 0, 1)
    
    # 創建時間
    pdf.set_font('Arial', '', 10)
    created_at = data.get('createdAt', '')
    if created_at:
        try:
            dt = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
            created_at = dt.strftime('%Y-%m-%d %H:%M:%S')
        except:
            pass
    pdf.cell(0, 10, f"Created: {created_at}", 0, 1)
    pdf.ln(5)
    
    # 對話內容
    messages = data.get('messages', [])
    for msg in messages:
        role = msg.get('role', '')
        content = msg.get('content', '')
        
        # 角色標籤
        if role == 'user':
            pdf.set_font('Arial', 'B', 12)
            pdf.set_text_color(0, 102, 204)  # 藍色
            pdf.cell(0, 10, 'User:', 0, 1)
        else:
            pdf.set_font('Arial', 'B', 12)
            pdf.set_text_color(34, 139, 34)  # 綠色
            pdf.cell(0, 10, 'AI:', 0, 1)
        
        # 訊息內容
        pdf.set_font('Arial', '', 10)
        pdf.set_text_color(0, 0, 0)  # 黑色
        
        # 處理多行文字（簡單的換行處理）
        # fpdf2 不支援 UTF-8，需要使用 multi_cell
        try:
            # 嘗試使用 Latin-1 編碼
            pdf.multi_cell(0, 6, content.encode('latin-1', 'replace').decode('latin-1'))
        except:
            # 如果失敗，使用 ASCII 替代
            pdf.multi_cell(0, 6, content.encode('ascii', 'replace').decode('ascii'))
        
        pdf.ln(3)
    
    # 保存 PDF
    pdf.output(output_path)

if __name__ == '__main__':
    if len(sys.argv) != 3:
        print('Usage: generate_pdf.py <json_data> <output_path>')
        sys.exit(1)
    
    json_data = sys.argv[1]
    output_path = sys.argv[2]
    
    try:
        data = json.loads(json_data)
        generate_conversation_pdf(data, output_path)
        print(f'PDF generated successfully: {output_path}')
    except Exception as e:
        print(f'Error generating PDF: {str(e)}', file=sys.stderr)
        sys.exit(1)
