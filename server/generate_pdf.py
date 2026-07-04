#!/usr/bin/env python3
"""
生成對話 PDF 檔案的 Python 腳本
使用 reportlab 庫生成 PDF，支援中文字體
"""

import sys
import json
from datetime import datetime
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.enums import TA_LEFT

def generate_conversation_pdf(data, output_path):
    """
    生成對話 PDF
    
    Args:
        data: dict with keys: title, createdAt, messages (list of {role, content})
        output_path: PDF 輸出路徑
    """
    # 註冊中文字體（使用 DroidSansFallbackFull - 支援中文的 TTF 字體）
    try:
        # DroidSansFallbackFull 是 TTF 格式，支援繁體中文
        pdfmetrics.registerFont(TTFont('ChineseFont', '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf'))
        # 使用同一字體作為粗體（DroidSansFallbackFull 沒有獨立的粗體版本）
        pdfmetrics.registerFont(TTFont('ChineseFont-Bold', '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf'))
    except Exception as e:
        # 如果註冊失敗，使用預設字體
        print(f"Warning: Failed to register font: {e}", file=sys.stderr)
        raise
    
    # 創建 PDF 文件
    doc = SimpleDocTemplate(output_path, pagesize=A4,
                           rightMargin=72, leftMargin=72,
                           topMargin=72, bottomMargin=18)
    
    # 定義樣式
    styles = getSampleStyleSheet()
    
    # 標題樣式
    title_style = ParagraphStyle(
        'CustomTitle',
        parent=styles['Heading1'],
        fontName='ChineseFont-Bold',
        fontSize=16,
        textColor='#000000',
        spaceAfter=12,
        alignment=TA_LEFT
    )
    
    # 元資訊樣式
    meta_style = ParagraphStyle(
        'CustomMeta',
        parent=styles['Normal'],
        fontName='ChineseFont',
        fontSize=10,
        textColor='#666666',
        spaceAfter=20
    )
    
    # 用戶訊息樣式
    user_style = ParagraphStyle(
        'UserMessage',
        parent=styles['Normal'],
        fontName='ChineseFont-Bold',
        fontSize=12,
        textColor='#0066CC',
        spaceAfter=6
    )
    
    # AI 訊息樣式
    ai_style = ParagraphStyle(
        'AIMessage',
        parent=styles['Normal'],
        fontName='ChineseFont-Bold',
        fontSize=12,
        textColor='#228B22',
        spaceAfter=6
    )
    
    # 內容樣式
    content_style = ParagraphStyle(
        'Content',
        parent=styles['Normal'],
        fontName='ChineseFont',
        fontSize=10,
        textColor='#000000',
        spaceAfter=12,
        leading=14
    )
    
    # 構建 PDF 內容
    story = []
    
    # 添加標題
    story.append(Paragraph('iBrain 對話匯出', title_style))
    story.append(Spacer(1, 0.2*inch))
    
    # 添加對話標題
    title = data.get('title', '無標題')
    story.append(Paragraph(f'標題：{title}', meta_style))
    
    # 添加創建時間
    created_at = data.get('createdAt', '')
    if created_at:
        try:
            dt = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
            created_at = dt.strftime('%Y-%m-%d %H:%M:%S')
        except:
            pass
    story.append(Paragraph(f'時間：{created_at}', meta_style))
    
    story.append(Spacer(1, 0.3*inch))
    
    # 添加對話內容
    messages = data.get('messages', [])
    for msg in messages:
        role = msg.get('role', '')
        content = msg.get('content', '')
        
        # 轉義 HTML 特殊字元
        content = content.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
        # 保留換行符
        content = content.replace('\n', '<br/>')
        
        # 添加角色標籤
        if role == 'user':
            story.append(Paragraph('用戶：', user_style))
        else:
            story.append(Paragraph('AI：', ai_style))
        
        # 添加訊息內容
        story.append(Paragraph(content, content_style))
        story.append(Spacer(1, 0.1*inch))
    
    # 生成 PDF
    doc.build(story)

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
