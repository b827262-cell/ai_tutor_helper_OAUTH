#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
研究所考古題學校資料匯入腳本
從 Excel 文件讀取學校資訊並匯入資料庫
"""

import pandas as pd
import mysql.connector
import os
from dotenv import load_dotenv
from urllib.parse import urlparse

# 載入環境變數
load_dotenv()

# 解析 DATABASE_URL
database_url = os.getenv('DATABASE_URL')
if not database_url:
    raise ValueError('DATABASE_URL 環境變數未設定')

# 解析 MySQL 連接字串
# 格式：mysql://username:password@host:port/database
parsed = urlparse(database_url)
db_config = {
    'host': parsed.hostname,
    'port': parsed.port or 3306,
    'user': parsed.username,
    'password': parsed.password,
    'database': parsed.path[1:],  # 移除開頭的 '/'
    'charset': 'utf8mb4',
    'collation': 'utf8mb4_unicode_ci'
}

print(f"連接資料庫：{db_config['host']}:{db_config['port']}/{db_config['database']}")

# 連接資料庫
conn = mysql.connector.connect(**db_config)
cursor = conn.cursor()

# 讀取 Excel 文件
excel_path = '/home/ubuntu/upload/114碩士班／轉學考_學校清單（考古題已上架）.xlsx'
print(f"\n讀取 Excel 文件：{excel_path}")
df = pd.read_excel(excel_path, sheet_name='114考古題_學校清單')

print(f"總共 {len(df)} 筆資料")
print(f"欄位：{list(df.columns)}")

# 統計資料
master_count = 0
transfer_count = 0
inserted_count = 0
skipped_count = 0

# 遍歷每一行資料
for index, row in df.iterrows():
    exam_type_str = str(row['考試']).strip()
    school_name = str(row['學校']).strip()
    website_url = str(row['網址']).strip()
    display_method = str(row['網頁呈現方式']).strip() if pd.notna(row['網頁呈現方式']) else None
    notes = str(row['備註']).strip() if pd.notna(row['備註']) else None
    
    # 轉換考試類型
    if '碩士班' in exam_type_str:
        exam_type = 'master'
        master_count += 1
    elif '轉學考' in exam_type_str:
        exam_type = 'transfer'
        transfer_count += 1
    else:
        print(f"⚠️  第 {index + 2} 行：未知的考試類型「{exam_type_str}」，跳過")
        skipped_count += 1
        continue
    
    # 檢查是否已存在
    cursor.execute(
        "SELECT id FROM graduate_schools WHERE schoolName = %s AND examType = %s",
        (school_name, exam_type)
    )
    existing = cursor.fetchone()
    
    if existing:
        print(f"⏭️  第 {index + 2} 行：{exam_type_str} - {school_name} 已存在，跳過")
        skipped_count += 1
        continue
    
    # 插入資料
    try:
        cursor.execute(
            """
            INSERT INTO graduate_schools 
            (examType, schoolName, websiteUrl, displayMethod, notes)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (exam_type, school_name, website_url, display_method, notes)
        )
        conn.commit()
        inserted_count += 1
        print(f"✅ 第 {index + 2} 行：{exam_type_str} - {school_name} 已匯入")
    except Exception as e:
        print(f"❌ 第 {index + 2} 行：{exam_type_str} - {school_name} 匯入失敗：{e}")
        conn.rollback()
        skipped_count += 1

# 關閉連接
cursor.close()
conn.close()

# 輸出統計
print(f"\n" + "=" * 60)
print(f"匯入完成！")
print(f"總共：{len(df)} 筆資料")
print(f"碩士班：{master_count} 筆")
print(f"轉學考：{transfer_count} 筆")
print(f"已匯入：{inserted_count} 筆")
print(f"已跳過：{skipped_count} 筆")
print(f"=" * 60)
