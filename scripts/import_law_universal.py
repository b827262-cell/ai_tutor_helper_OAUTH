#!/usr/bin/env python3
"""
通用法律資料導入腳本
支援導入民法、憲法、增修條文、刑事訴訟法等
"""

import json
import os
import sys
import mysql.connector
from mysql.connector import Error

def get_database_connection():
    """
    從環境變數獲取資料庫連接
    """
    database_url = os.getenv('DATABASE_URL')
    if not database_url:
        raise ValueError("DATABASE_URL environment variable not found")
    
    # 解析 DATABASE_URL
    # 格式: mysql://user:password@host:port/database?ssl={...}
    import re
    # 移除 SSL 參數
    database_url_clean = database_url.split('?')[0]
    match = re.match(r'mysql://([^:]+):([^@]+)@([^:]+):(\d+)/(.+)', database_url_clean)
    if not match:
        raise ValueError(f"Invalid DATABASE_URL format: {database_url}")
    
    user, password, host, port, database = match.groups()
    
    return mysql.connector.connect(
        host=host,
        port=int(port),
        user=user,
        password=password,
        database=database,
        charset='utf8mb4',
        collation='utf8mb4_unicode_ci'
    )

def import_law_articles(json_file, clear_existing=False):
    """
    將法條資料導入資料庫
    
    Args:
        json_file: JSON 資料檔案路徑
        clear_existing: 是否清空現有同名法律資料
    """
    # 讀取 JSON 資料
    with open(json_file, 'r', encoding='utf-8') as f:
        articles = json.load(f)
    
    if not articles:
        print("❌ JSON 資料為空")
        return
    
    law_name = articles[0]['law_name']
    print(f"📖 準備導入：{law_name}")
    print(f"📊 法條數量：{len(articles)} 條")
    
    # 連接資料庫
    try:
        connection = get_database_connection()
        cursor = connection.cursor()
        
        # 清空現有資料（如果需要）
        if clear_existing:
            cursor.execute("DELETE FROM law_articles WHERE lawName = %s", (law_name,))
            print(f"✅ 清空現有 {law_name} 資料")
        
        # 插入新資料
        insert_query = """
        INSERT INTO law_articles (lawName, book, chapter, section, articleNo, content)
        VALUES (%s, %s, %s, %s, %s, %s)
        """
        
        inserted_count = 0
        for article in articles:
            try:
                cursor.execute(insert_query, (
                    article['law_name'],
                    article['book'],
                    article['chapter'],
                    article['section'],
                    article['article_no'],
                    article['content']
                ))
                inserted_count += 1
                
                if inserted_count % 100 == 0:
                    print(f"⏳ 已插入 {inserted_count} 條法條...")
            
            except Error as e:
                print(f"❌ 插入失敗：{article['article_no']} - {e}")
        
        # 提交事務
        connection.commit()
        print(f"\n✅ 成功導入 {inserted_count} 條法條到資料庫！")
        
        # 驗證資料
        cursor.execute("SELECT COUNT(*) FROM law_articles WHERE lawName = %s", (law_name,))
        count = cursor.fetchone()[0]
        print(f"✅ 資料庫中現有 {count} 條 {law_name} 法條")
        
    except Error as e:
        print(f"❌ 資料庫錯誤：{e}")
        raise
    
    finally:
        if 'connection' in locals() and connection.is_connected():
            cursor.close()
            connection.close()
            print("✅ 資料庫連接已關閉")

def main():
    if len(sys.argv) < 2:
        print("用法：python import_law_universal.py <json_file> [--clear]")
        print("  --clear: 清空現有同名法律資料")
        sys.exit(1)
    
    json_file = sys.argv[1]
    clear_existing = '--clear' in sys.argv
    
    if not os.path.exists(json_file):
        print(f"❌ 找不到檔案：{json_file}")
        sys.exit(1)
    
    import_law_articles(json_file, clear_existing)

if __name__ == "__main__":
    main()
