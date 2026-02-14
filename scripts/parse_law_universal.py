#!/usr/bin/env python3
"""
通用法律文本解析腳本
支援民法、憲法、增修條文、刑事訴訟法等不同格式
"""

import json
import re
import sys

def parse_constitution(text_file, output_file):
    """
    解析憲法（章節結構）
    格式：第 X 章 標題 → 第 X 條 → 內容
    """
    with open(text_file, 'r', encoding='utf-8') as f:
        lines = [line.strip() for line in f.readlines()]
    
    articles = []
    current_chapter = ""
    current_article_no = ""
    current_content = []
    
    for line in lines:
        if not line:
            continue
        
        # 檢查是否為章節標題（第 X 章）
        chapter_match = re.match(r'^第\s*([一二三四五六七八九十百]+)\s*章\s*(.*)$', line)
        if chapter_match:
            current_chapter = line
            continue
        
        # 檢查是否為條號（第 X 條）
        article_match = re.match(r'^第\s*(\d+)\s*條$', line)
        if article_match:
            # 保存前一條法條
            if current_article_no and current_content:
                articles.append({
                    'law_name': '中華民國憲法',
                    'book': '',
                    'chapter': current_chapter,
                    'section': '',
                    'article_no': current_article_no,
                    'content': '\n'.join(current_content)
                })
            
            # 開始新的法條
            current_article_no = f"第{article_match.group(1)}條"
            current_content = []
            continue
        
        # 累積法條內容
        if current_article_no:
            current_content.append(line)
    
    # 保存最後一條法條
    if current_article_no and current_content:
        articles.append({
            'law_name': '中華民國憲法',
            'book': '',
            'chapter': current_chapter,
            'section': '',
            'article_no': current_article_no,
            'content': '\n'.join(current_content)
        })
    
    # 寫入 JSON
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(articles, f, ensure_ascii=False, indent=2)
    
    print(f"✅ 成功解析 {len(articles)} 條憲法法條")
    print(f"✅ 輸出到：{output_file}")
    return articles

def parse_criminal_law(text_file, output_file):
    """
    解析刑法（編章節結構）
    格式：第 X 編 標題 → 第 X 章 標題 → 第 X 條 → 內容
    """
    with open(text_file, 'r', encoding='utf-8') as f:
        lines = [line.strip() for line in f.readlines()]
    
    articles = []
    current_book = ""
    current_chapter = ""
    current_article_no = ""
    current_content = []
    
    for line in lines:
        if not line:
            continue
        
        # 檢查是否為編標題（第 X 編）
        book_match = re.match(r'^第\s*([\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e]+)\s*編\s*(.*)$', line)
        if book_match:
            current_book = line
            continue
        
        # 檢查是否為章節標題（第 X 章）
        chapter_match = re.match(r'^第\s*([\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e]+)\s*章\s*(.*)$', line)
        if chapter_match:
            current_chapter = line
            continue
        
        # 檢查是否為條號（第 X 條）
        article_match = re.match(r'^第\s*(\d+)\s*條$', line)
        if article_match:
            # 保存前一條法條
            if current_article_no and current_content:
                articles.append({
                    'law_name': '刑法',
                    'book': current_book,
                    'chapter': current_chapter,
                    'section': '',
                    'article_no': current_article_no,
                    'content': '\n'.join(current_content)
                })
            
            # 開始新的法條
            current_article_no = f"第{article_match.group(1)}條"
            current_content = []
            continue
        
        # 累積法條內容
        if current_article_no:
            current_content.append(line)
    
    # 保存最後一條法條
    if current_article_no and current_content:
        articles.append({
            'law_name': '刑法',
            'book': current_book,
            'chapter': current_chapter,
            'section': '',
            'article_no': current_article_no,
            'content': '\n'.join(current_content)
        })
    
    # 寫入 JSON
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(articles, f, ensure_ascii=False, indent=2)
    
    print(f"✅ 成功解析 {len(articles)} 條刑法法條")
    print(f"✅ 輸出到：{output_file}")
    return articles

def parse_amendments(text_file, output_file):
    """
    解析增修條文（條號結構）
    格式：第 X 條 → 內容
    """
    with open(text_file, 'r', encoding='utf-8') as f:
        lines = [line.strip() for line in f.readlines()]
    
    articles = []
    current_article_no = ""
    current_content = []
    
    for line in lines:
        if not line:
            continue
        
        # 檢查是否為條號（第 X 條）
        article_match = re.match(r'^第\s*(\d+)\s*條$', line)
        if article_match:
            # 保存前一條法條
            if current_article_no and current_content:
                articles.append({
                    'law_name': '中華民國憲法增修條文',
                    'book': '',
                    'chapter': '',
                    'section': '',
                    'article_no': current_article_no,
                    'content': '\n'.join(current_content)
                })
            
            # 開始新的法條
            current_article_no = f"第{article_match.group(1)}條"
            current_content = []
            continue
        
        # 累積法條內容
        if current_article_no:
            current_content.append(line)
    
    # 保存最後一條法條
    if current_article_no and current_content:
        articles.append({
            'law_name': '中華民國憲法增修條文',
            'book': '',
            'chapter': '',
            'section': '',
            'article_no': current_article_no,
            'content': '\n'.join(current_content)
        })
    
    # 寫入 JSON
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(articles, f, ensure_ascii=False, indent=2)
    
    print(f"✅ 成功解析 {len(articles)} 條增修條文")
    print(f"✅ 輸出到：{output_file}")
    return articles

def parse_criminal_procedure(text_file, output_file):
    """
    解析刑事訴訟法（編章節結構）
    格式：第 X 編 標題 → 第 X 章 標題 → 第 X 條 → 內容
    """
    with open(text_file, 'r', encoding='utf-8') as f:
        lines = [line.strip() for line in f.readlines()]
    
    articles = []
    current_book = ""
    current_chapter = ""
    current_article_no = ""
    current_content = []
    
    for line in lines:
        if not line:
            continue
        
        # 檢查是否為編（第 X 編）
        book_match = re.match(r'^第\s*([一二三四五六七八九十百]+)\s*編\s*(.*)$', line)
        if book_match:
            current_book = line
            continue
        
        # 檢查是否為章節標題（第 X 章）
        chapter_match = re.match(r'^第\s*([一二三四五六七八九十百]+)\s*章\s*(.*)$', line)
        if chapter_match:
            current_chapter = line
            continue
        
        # 檢查是否為條號（第 X 條）
        article_match = re.match(r'^第\s*(\d+(?:-\d+)?)\s*條$', line)
        if article_match:
            # 保存前一條法條
            if current_article_no and current_content:
                articles.append({
                    'law_name': '刑事訴訟法',
                    'book': current_book,
                    'chapter': current_chapter,
                    'section': '',
                    'article_no': current_article_no,
                    'content': '\n'.join(current_content)
                })
            
            # 開始新的法條
            current_article_no = f"第{article_match.group(1)}條"
            current_content = []
            continue
        
        # 累積法條內容
        if current_article_no:
            current_content.append(line)
    
    # 保存最後一條法條
    if current_article_no and current_content:
        articles.append({
            'law_name': '刑事訴訟法',
            'book': current_book,
            'chapter': current_chapter,
            'section': '',
            'article_no': current_article_no,
            'content': '\n'.join(current_content)
        })
    
    # 寫入 JSON
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(articles, f, ensure_ascii=False, indent=2)
    
    print(f"✅ 成功解析 {len(articles)} 條刑事訴訟法法條")
    print(f"✅ 輸出到：{output_file}")
    return articles

def parse_company_law(text_file, output_file):
    """
    解析公司法（章節結構）
    格式：第 X 章 標題 → 第 X 節 標題 → 第 X 條 → 內容
    """
    with open(text_file, 'r', encoding='utf-8') as f:
        lines = [line.strip() for line in f.readlines()]
    
    articles = []
    current_chapter = ""
    current_section = ""
    current_article_no = ""
    current_content = []
    
    for line in lines:
        if not line:
            continue
        
        # 跳過標題行（法規名稱、修正日期等）
        if '法規名稱：' in line or '修正日期：' in line or '生效狀態：' in line or '法規類別：' in line:
            continue
        
        # 檢查是否為章節標題（第 X 章）
        chapter_match = re.match(r'^第\s*([\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e]+)\s*章\s*(.*)$', line)
        if chapter_match:
            current_chapter = line
            current_section = ""  # 重置節
            continue
        
        # 檢查是否為節標題（第 X 節）
        section_match = re.match(r'^第\s*([\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e]+)\s*節\s*(.*)$', line)
        if section_match:
            current_section = line
            continue
        
        # 檢查是否為條號（第 X 條）
        article_match = re.match(r'^第\s*(\d+(?:-\d+)?)\s*條$', line)
        if article_match:
            # 保存前一條法條
            if current_article_no and current_content:
                articles.append({
                    'law_name': '公司法',
                    'book': '',
                    'chapter': current_chapter,
                    'section': current_section,
                    'article_no': current_article_no,
                    'content': '\n'.join(current_content)
                })
            
            # 開始新的法條
            current_article_no = f"第{article_match.group(1)}條"
            current_content = []
            continue
        
        # 累積法條內容
        if current_article_no:
            current_content.append(line)
    
    # 保存最後一條法條
    if current_article_no and current_content:
        articles.append({
            'law_name': '公司法',
            'book': '',
            'chapter': current_chapter,
            'section': current_section,
            'article_no': current_article_no,
            'content': '\n'.join(current_content)
        })
    
    # 寫入 JSON
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(articles, f, ensure_ascii=False, indent=2)
    
    print(f"✅ 成功解析 {len(articles)} 條公司法法條")
    print(f"✅ 輸出到：{output_file}")
    return articles

def main():
    if len(sys.argv) < 4:
        print("用法：python parse_law_universal.py <law_type> <input_file> <output_file>")
        print("law_type: constitution | amendments | criminal_procedure | criminal_law | company_law")
        sys.exit(1)
    
    law_type = sys.argv[1]
    input_file = sys.argv[2]
    output_file = sys.argv[3]
    
    if law_type == "constitution":
        parse_constitution(input_file, output_file)
    elif law_type == "amendments":
        parse_amendments(input_file, output_file)
    elif law_type == "criminal_procedure":
        parse_criminal_procedure(input_file, output_file)
    elif law_type == "criminal_law":
        parse_criminal_law(input_file, output_file)
    elif law_type == "company_law":
        parse_company_law(input_file, output_file)
    else:
        print(f"❌ 不支援的法律類型：{law_type}")
        sys.exit(1)

if __name__ == "__main__":
    main()
