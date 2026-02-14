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

def main():
    if len(sys.argv) < 4:
        print("用法：python parse_law_universal.py <law_type> <input_file> <output_file>")
        print("law_type: constitution | amendments | criminal_procedure")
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
    else:
        print(f"❌ 不支援的法律類型：{law_type}")
        sys.exit(1)

if __name__ == "__main__":
    main()
