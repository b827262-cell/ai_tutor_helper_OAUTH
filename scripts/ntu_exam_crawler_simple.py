#!/usr/bin/env python3
"""
台大考古題爬蟲（簡化版）
爬取台大圖書館考古題網站的考古題資訊，輸出為 JSON 文件
"""

import requests
from bs4 import BeautifulSoup
import json
import time
from urllib.parse import urljoin

BASE_URL = 'https://exam.lib.ntu.edu.tw'
GRADUATE_URL = f'{BASE_URL}/graduate'

def fetch_page(url, params=None):
    """獲取網頁內容"""
    try:
        response = requests.get(url, params=params, timeout=30)
        response.raise_for_status()
        return response.text
    except Exception as e:
        print(f"❌ 獲取網頁失敗：{url}")
        print(f"   錯誤：{e}")
        return None

def parse_exam_table(html):
    """解析考古題表格"""
    soup = BeautifulSoup(html, 'html.parser')
    
    # 找到表格
    table = soup.find('table')
    if not table:
        print("⚠️  找不到表格")
        return []
    
    exams = []
    rows = table.find('tbody').find_all('tr') if table.find('tbody') else []
    
    for row in rows:
        cells = row.find_all('td')
        if len(cells) < 4:
            continue
        
        year = cells[0].get_text(strip=True)
        department = cells[1].get_text(strip=True)
        subject = cells[2].get_text(strip=True)
        
        # 提取 PDF 連結
        pdf_link = None
        pdf_cell = cells[3]
        link = pdf_cell.find('a')
        if link and link.get('href'):
            pdf_link = urljoin(BASE_URL, link['href'])
        
        if year and department and subject:
            exams.append({
                'year': year,
                'department': department,
                'subject': subject,
                'pdfUrl': pdf_link
            })
    
    return exams

def get_total_pages(html):
    """獲取總頁數"""
    soup = BeautifulSoup(html, 'html.parser')
    
    # 找到分頁連結
    pager = soup.find('ul', class_='pager')
    if not pager:
        return 1
    
    # 找到最後一頁的連結
    last_page_link = pager.find('a', title='到最後一頁')
    if last_page_link and last_page_link.get('href'):
        # 從 URL 中提取頁數（例如：?page=123）
        href = last_page_link['href']
        if 'page=' in href:
            try:
                page_num = int(href.split('page=')[1].split('&')[0])
                return page_num + 1  # 頁數從 0 開始，所以要加 1
            except:
                pass
    
    # 如果找不到最後一頁，嘗試找所有數字頁碼
    page_links = pager.find_all('a')
    max_page = 1
    for link in page_links:
        text = link.get_text(strip=True)
        if text.isdigit():
            max_page = max(max_page, int(text))
    
    return max_page

def crawl_all_exams(years=['114', '113', '112', '111']):
    """爬取指定年度的所有考古題"""
    all_exams = []
    
    for year in years:
        print(f"\n{'='*60}")
        print(f"開始爬取 {year} 年度考古題")
        print(f"{'='*60}")
        
        # 第一頁
        params = {'year': year}
        html = fetch_page(GRADUATE_URL, params)
        if not html:
            continue
        
        # 解析第一頁
        exams = parse_exam_table(html)
        all_exams.extend(exams)
        print(f"✅ 第 1 頁：找到 {len(exams)} 筆考古題")
        
        # 獲取總頁數
        total_pages = get_total_pages(html)
        print(f"📄 總共 {total_pages} 頁")
        
        # 爬取其他頁
        for page in range(1, total_pages):
            time.sleep(1)  # 避免請求過快
            
            params = {'year': year, 'page': page}
            html = fetch_page(GRADUATE_URL, params)
            if not html:
                continue
            
            exams = parse_exam_table(html)
            all_exams.extend(exams)
            print(f"✅ 第 {page + 1} 頁：找到 {len(exams)} 筆考古題")
        
        print(f"\n📊 {year} 年度總共找到 {len(all_exams)} 筆考古題")
        time.sleep(2)  # 避免請求過快
    
    return all_exams

def main():
    """主程式"""
    print("🚀 台大考古題爬蟲啟動")
    
    # 爬取年度（從 114 往前爬到 111）
    years = ['114', '113', '112', '111']
    all_exams = crawl_all_exams(years)
    
    print(f"\n{'='*60}")
    print(f"📊 總共爬取 {len(all_exams)} 筆考古題")
    print(f"{'='*60}")
    
    # 輸出 JSON
    output_file = '/home/ubuntu/ai_tutor_helper/scripts/ntu_exams.json'
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(all_exams, f, ensure_ascii=False, indent=2)
    
    print(f"\n✅ 數據已儲存到：{output_file}")
    
    # 顯示前 5 筆數據
    print("\n📋 前 5 筆數據：")
    for i, exam in enumerate(all_exams[:5], 1):
        print(f"{i}. {exam['year']} - {exam['department']} - {exam['subject']}")
        if exam['pdfUrl']:
            print(f"   PDF: {exam['pdfUrl']}")
    
    print("\n✅ 爬蟲完成！")

if __name__ == '__main__':
    main()
