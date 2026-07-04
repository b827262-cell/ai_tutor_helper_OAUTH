#!/usr/bin/env python3
"""
考選部考古題爬蟲
自動下載考選部歷年考古題 PDF，並上傳到知識庫

使用方法：
    python moex_crawler.py --year 2025 --output ./downloads
    python moex_crawler.py --year 2025 --exam-code 114010
    python moex_crawler.py --year-range 2023-2025
"""

import argparse
import os
import time
import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin
import logging
from typing import List, Dict, Optional
from pathlib import Path
import re

# 設置日誌
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


class MoexCrawler:
    """考選部考古題爬蟲"""
    
    BASE_URL = "https://wwwq.moex.gov.tw"
    QUERY_URL = f"{BASE_URL}/exam/wFrmExamQandASearch.aspx"
    DOWNLOAD_URL = f"{BASE_URL}/exam/wHandExamQandA_File.ashx"
    
    def __init__(self, output_dir: str = "./downloads", delay: float = 1.5):
        """
        初始化爬蟲
        
        Args:
            output_dir: 下載文件保存目錄
            delay: 請求間隔時間（秒），避免對服務器造成壓力
        """
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.delay = delay
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        })
        # 禁用 SSL 證書驗證（考選部網站證書可能有問題）
        self.session.verify = False
        # 禁用 SSL 警告
        import urllib3
        urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
    
    def get_exam_list(self, year: int) -> List[Dict]:
        """
        獲取指定年度的考試列表
        
        Args:
            year: 西元年（如 2025 表示 114 年度）
        
        Returns:
            考試列表，每個考試包含：
            - exam_name: 考試名稱
            - exam_code: 考試代碼
            - categories: 類科列表
        """
        logger.info(f"正在獲取 {year} 年度（民國 {year - 1911} 年）的考試列表...")
        
        try:
            url = f"{self.QUERY_URL}?y={year}"
            response = self.session.get(url, timeout=30, verify=False)
            response.raise_for_status()
            response.encoding = 'utf-8'
            
            soup = BeautifulSoup(response.text, 'html.parser')
            
            # 解析考試結構
            exams = self._parse_exam_structure(soup)
            
            logger.info(f"找到 {len(exams)} 個考試")
            return exams
            
        except Exception as e:
            logger.error(f"獲取考試列表失敗: {e}")
            return []
    
    def _parse_exam_structure(self, soup: BeautifulSoup) -> List[Dict]:
        """
        解析考試結構
        
        從 HTML 中提取考試、類科、科目的層級結構
        """
        exams = []
        
        # 查找所有試題連結，從中提取考試結構
        question_links = soup.find_all('a', href=re.compile(r'wHandExamQandA_File\.ashx\?t=Q'))
        
        # 用於去重和組織數據
        exam_dict = {}
        
        for link in question_links:
            href = link.get('href', '')
            # 解析 URL 參數
            params = self._parse_url_params(href)
            
            if not params:
                continue
            
            code = params.get('code')
            category_code = params.get('c')
            subject_code = params.get('s')
            
            # 查找考試名稱、類科名稱、科目名稱
            # 通過向上查找 DOM 結構來獲取文本
            exam_name = self._find_exam_name(link, soup)
            category_name = self._find_category_name(link)
            subject_name = self._find_subject_name(link)
            
            if not all([code, category_code, subject_code, exam_name, category_name, subject_name]):
                continue
            
            # 組織數據結構
            if code not in exam_dict:
                exam_dict[code] = {
                    'exam_code': code,
                    'exam_name': exam_name,
                    'categories': {}
                }
            
            if category_code not in exam_dict[code]['categories']:
                exam_dict[code]['categories'][category_code] = {
                    'category_code': category_code,
                    'category_name': category_name,
                    'subjects': []
                }
            
            # 檢查科目是否已存在
            subjects = exam_dict[code]['categories'][category_code]['subjects']
            if not any(s['subject_code'] == subject_code for s in subjects):
                subjects.append({
                    'subject_code': subject_code,
                    'subject_name': subject_name
                })
        
        # 轉換為列表格式
        for exam_code, exam_data in exam_dict.items():
            exam_data['categories'] = list(exam_data['categories'].values())
            exams.append(exam_data)
        
        return exams
    
    def _parse_url_params(self, url: str) -> Dict[str, str]:
        """解析 URL 參數"""
        params = {}
        if '?' in url:
            query_string = url.split('?')[1]
            for param in query_string.split('&'):
                if '=' in param:
                    key, value = param.split('=', 1)
                    params[key] = value
        return params
    
    def _find_exam_name(self, link, soup: BeautifulSoup) -> str:
        """查找考試名稱"""
        # 查找包含考試名稱的標題元素
        # 通常在表格的標題行或前面的標題中
        parent = link.find_parent('table')
        if parent:
            # 查找表格前面的標題
            prev_elements = parent.find_all_previous(['h3', 'h4', 'strong'])
            for elem in prev_elements:
                text = elem.get_text(strip=True)
                if '考試' in text or '考' in text:
                    return text
        
        # 備用方案：從連結的 hint 屬性中提取
        hint = link.get('hint', '')
        if hint:
            # 例如："另開視窗，開啓國文試題(Pdf檔)"
            return ""
        
        return ""
    
    def _find_category_name(self, link) -> str:
        """查找類科名稱"""
        # 查找同一行的 label 元素
        parent_tr = link.find_parent('tr')
        if parent_tr:
            labels = parent_tr.find_all('label')
            for label in labels:
                text = label.get_text(strip=True)
                if text and text not in ['試題', '答案', '更正答案']:
                    # 檢查是否為類科名稱（通常包含底線）
                    if '_' in text:
                        return text
        
        return ""
    
    def _find_subject_name(self, link) -> str:
        """查找科目名稱"""
        # 查找同一行的 label 元素
        parent_tr = link.find_parent('tr')
        if parent_tr:
            labels = parent_tr.find_all('label')
            for label in labels:
                text = label.get_text(strip=True)
                if text and text not in ['試題', '答案', '更正答案'] and '_' not in text:
                    return text
        
        return ""
    
    def download_pdf(self, exam_code: str, category_code: str, subject_code: str, 
                     pdf_type: str, filename: str) -> bool:
        """
        下載單個 PDF 文件
        
        Args:
            exam_code: 考試代碼
            category_code: 類科代碼
            subject_code: 科目代碼
            pdf_type: PDF 類型（'Q' 表示試題，'S' 表示答案）
            filename: 保存的文件名
        
        Returns:
            下載是否成功
        """
        url = f"{self.DOWNLOAD_URL}?t={pdf_type}&code={exam_code}&c={category_code}&s={subject_code}&q=1"
        
        try:
            logger.info(f"正在下載: {filename}")
            response = self.session.get(url, timeout=60, stream=True, verify=False)
            response.raise_for_status()
            
            # 檢查是否為 PDF 文件
            content_type = response.headers.get('Content-Type', '')
            if 'pdf' not in content_type.lower():
                logger.warning(f"文件不是 PDF 格式: {filename} (Content-Type: {content_type})")
                return False
            
            # 保存文件
            filepath = self.output_dir / filename
            filepath.parent.mkdir(parents=True, exist_ok=True)
            
            with open(filepath, 'wb') as f:
                for chunk in response.iter_content(chunk_size=8192):
                    if chunk:
                        f.write(chunk)
            
            logger.info(f"下載成功: {filename}")
            time.sleep(self.delay)  # 延遲，避免對服務器造成壓力
            return True
            
        except Exception as e:
            logger.error(f"下載失敗: {filename} - {e}")
            return False
    
    def download_exam(self, exam: Dict, year: int) -> Dict[str, int]:
        """
        下載整個考試的所有試題和答案
        
        Args:
            exam: 考試數據
            year: 西元年
        
        Returns:
            下載統計：{'success': 成功數量, 'failed': 失敗數量}
        """
        stats = {'success': 0, 'failed': 0}
        
        exam_name = exam['exam_name']
        exam_code = exam['exam_code']
        rok_year = year - 1911  # 民國年
        
        logger.info(f"開始下載考試: {exam_name}")
        
        for category in exam['categories']:
            category_name = category['category_name']
            category_code = category['category_code']
            
            for subject in category['subjects']:
                subject_name = subject['subject_name']
                subject_code = subject['subject_code']
                
                # 構建文件路徑
                base_path = f"{rok_year}年/{exam_name}/{category_name}"
                
                # 下載試題
                question_filename = f"{base_path}/{subject_name}_試題.pdf"
                if self.download_pdf(exam_code, category_code, subject_code, 'Q', question_filename):
                    stats['success'] += 1
                else:
                    stats['failed'] += 1
                
                # 下載答案
                answer_filename = f"{base_path}/{subject_name}_答案.pdf"
                if self.download_pdf(exam_code, category_code, subject_code, 'S', answer_filename):
                    stats['success'] += 1
                else:
                    stats['failed'] += 1
        
        return stats
    
    def download_year(self, year: int, exam_code: Optional[str] = None) -> Dict[str, int]:
        """
        下載指定年度的所有考試
        
        Args:
            year: 西元年
            exam_code: 可選，指定考試代碼（如果只下載特定考試）
        
        Returns:
            下載統計
        """
        exams = self.get_exam_list(year)
        
        if not exams:
            logger.warning(f"未找到 {year} 年度的考試")
            return {'success': 0, 'failed': 0}
        
        # 如果指定了考試代碼，只下載該考試
        if exam_code:
            exams = [e for e in exams if e['exam_code'] == exam_code]
            if not exams:
                logger.warning(f"未找到考試代碼 {exam_code}")
                return {'success': 0, 'failed': 0}
        
        total_stats = {'success': 0, 'failed': 0}
        
        for exam in exams:
            stats = self.download_exam(exam, year)
            total_stats['success'] += stats['success']
            total_stats['failed'] += stats['failed']
        
        return total_stats


def main():
    """主函數"""
    parser = argparse.ArgumentParser(description='考選部考古題爬蟲')
    parser.add_argument('--year', type=int, help='西元年（如 2025 表示 114 年度）')
    parser.add_argument('--year-range', type=str, help='年度範圍（如 2023-2025）')
    parser.add_argument('--exam-code', type=str, help='考試代碼（如 114010）')
    parser.add_argument('--output', type=str, default='./downloads', help='下載文件保存目錄')
    parser.add_argument('--delay', type=float, default=1.5, help='請求間隔時間（秒）')
    parser.add_argument('--list-only', action='store_true', help='僅列出考試列表，不下載')
    
    args = parser.parse_args()
    
    # 確定要下載的年度列表
    years = []
    if args.year:
        years = [args.year]
    elif args.year_range:
        start_year, end_year = map(int, args.year_range.split('-'))
        years = list(range(start_year, end_year + 1))
    else:
        # 默認下載當前年度
        import datetime
        years = [datetime.datetime.now().year]
    
    # 創建爬蟲實例
    crawler = MoexCrawler(output_dir=args.output, delay=args.delay)
    
    # 如果只是列出考試列表
    if args.list_only:
        for year in years:
            exams = crawler.get_exam_list(year)
            print(f"\n{year} 年度（民國 {year - 1911} 年）考試列表：")
            for exam in exams:
                print(f"  - {exam['exam_name']} (代碼: {exam['exam_code']})")
                print(f"    類科數量: {len(exam['categories'])}")
                total_subjects = sum(len(cat['subjects']) for cat in exam['categories'])
                print(f"    科目數量: {total_subjects}")
        return
    
    # 開始下載
    total_stats = {'success': 0, 'failed': 0}
    
    for year in years:
        logger.info(f"開始處理 {year} 年度（民國 {year - 1911} 年）")
        stats = crawler.download_year(year, exam_code=args.exam_code)
        total_stats['success'] += stats['success']
        total_stats['failed'] += stats['failed']
    
    # 輸出統計結果
    logger.info("=" * 50)
    logger.info(f"下載完成！")
    logger.info(f"成功: {total_stats['success']} 個文件")
    logger.info(f"失敗: {total_stats['failed']} 個文件")
    logger.info(f"保存位置: {args.output}")
    logger.info("=" * 50)


if __name__ == '__main__':
    main()
