#!/usr/bin/env python3
"""
台大考古題爬蟲
爬取台大圖書館考古題網站的考古題資訊
"""

import requests
from bs4 import BeautifulSoup
import mysql.connector
import os
import sys
from dotenv import load_dotenv
import time
from urllib.parse import urljoin

# 載入環境變數
load_dotenv()

# 資料庫連線資訊
def get_db_config():
    """從 DATABASE_URL 解析資料庫連線資訊"""
    database_url = os.getenv('DATABASE_URL')
    if not database_url:
        raise ValueError('找不到 DATABASE_URL 環境變數')
    
    # 解析 DATABASE_URL
    # 格式：mysql://user:password@host:port/database?ssl-mode=REQUIRED
    import re
    match = re.match(r'mysql://([^:]+):([^@]+)@([^:]+):(\d+)/([^?]+)', database_url)
    if not match:
        raise ValueError(f'無法解析 DATABASE_URL：{database_url}')
    
    user, password, host, port, database = match.groups()
    
    return {
        'host': host,
        'port': int(port),
        'user': user,
        'password': password,
        'database': database,
        'ssl_ca': '/etc/ssl/certs/ca-certificates.crt'
    }

BASE_URL = 'https://exam.lib.ntu.edu.tw'
GRADUATE_URL = f'{BASE_URL}/graduate'

def get_db_connection():
    """建立資料庫連線"""
    config = get_db_config()
    return mysql.connector.connect(**config)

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
                'pdf_url': pdf_link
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

def crawl_year(year):
    """爬取指定年度的所有考古題"""
    print(f"\n{'='*60}")
    print(f"開始爬取 {year} 年度考古題")
    print(f"{'='*60}")
    
    all_exams = []
    
    # 第一頁
    params = {'year': year}
    html = fetch_page(GRADUATE_URL, params)
    if not html:
        return all_exams
    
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
    return all_exams

def save_to_database(exams, school_id):
    """將考古題存入資料庫"""
    if not exams:
        print("⚠️  沒有考古題需要存入")
        return
    
    conn = get_db_connection()
    cursor = conn.cursor()
    
    insert_count = 0
    skip_count = 0
    
    for exam in exams:
        try:
            # 檢查是否已存在
            cursor.execute("""
                SELECT id FROM graduate_exams 
                WHERE schoolId = %s AND year = %s AND department = %s AND subject = %s
            """, (school_id, exam['year'], exam['department'], exam['subject']))
            
            if cursor.fetchone():
                skip_count += 1
                continue
            
            # 插入新記錄
            cursor.execute("""
                INSERT INTO graduate_exams 
                (schoolId, year, department, subject, pdfUrl, createdAt, updatedAt)
                VALUES (%s, %s, %s, %s, %s, NOW(), NOW())
            """, (school_id, exam['year'], exam['department'], exam['subject'], exam['pdf_url']))
            
            insert_count += 1
        
        except Exception as e:
            print(f"❌ 插入失敗：{exam['year']} - {exam['department']} - {exam['subject']}")
            print(f"   錯誤：{e}")
    
    conn.commit()
    cursor.close()
    conn.close()
    
    print(f"\n{'='*60}")
    print(f"✅ 成功插入 {insert_count} 筆")
    print(f"⏭️  跳過 {skip_count} 筆（已存在）")
    print(f"{'='*60}")

def get_ntu_school_id():
    """獲取台大的 school_id"""
    conn = get_db_connection()
    cursor = conn.cursor()
    
    cursor.execute("""
        SELECT id FROM graduate_schools 
        WHERE schoolName LIKE '%臺灣大學%' AND examType = 'master'
        LIMIT 1
    """)
    
    result = cursor.fetchone()
    cursor.close()
    conn.close()
    
    if result:
        return result[0]
    else:
        print("❌ 找不到台大的學校記錄")
        return None

def main():
    """主程式"""
    print("🚀 台大考古題爬蟲啟動")
    
    # 獲取台大的 school_id
    school_id = get_ntu_school_id()
    if not school_id:
        sys.exit(1)
    
    print(f"✅ 找到台大學校 ID：{school_id}")
    
    # 爬取年度（從 114 往前爬到 111）
    years = ['114', '113', '112', '111']
    
    all_exams = []
    for year in years:
        exams = crawl_year(year)
        all_exams.extend(exams)
        time.sleep(2)  # 避免請求過快
    
    print(f"\n{'='*60}")
    print(f"📊 總共爬取 {len(all_exams)} 筆考古題")
    print(f"{'='*60}")
    
    # 存入資料庫
    if all_exams:
        save_to_database(all_exams, school_id)
    
    print("\n✅ 爬蟲完成！")

if __name__ == '__main__':
    main()
