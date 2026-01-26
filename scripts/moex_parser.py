#!/usr/bin/env python3
"""
考選部考古題結構解析器（優化版）
高效解析考選部網站的考試結構，並保存為 JSON 格式

使用方法：
    python moex_parser.py --year 2025 --output exam_structure_2025.json
    python moex_parser.py --year-range 2023-2025 --output exam_structure_2023-2025.json
"""

import argparse
import json
import requests
import urllib3
from bs4 import BeautifulSoup
import re
from typing import List, Dict
from pathlib import Path
import logging

# 禁用 SSL 警告
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# 設置日誌
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


class MoexParser:
    """考選部考古題結構解析器"""
    
    BASE_URL = "https://wwwq.moex.gov.tw"
    QUERY_URL = f"{BASE_URL}/exam/wFrmExamQandASearch.aspx"
    
    def __init__(self):
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        })
        self.session.verify = False
    
    def parse_year(self, year: int) -> Dict:
        """
        解析指定年度的考試結構
        
        Args:
            year: 西元年（如 2025 表示 114 年度）
        
        Returns:
            考試結構字典
        """
        logger.info(f"正在解析 {year} 年度（民國 {year - 1911} 年）的考試結構...")
        
        try:
            url = f"{self.QUERY_URL}?y={year}"
            response = self.session.get(url, timeout=30, verify=False)
            response.raise_for_status()
            response.encoding = 'utf-8'
            
            soup = BeautifulSoup(response.text, 'html.parser')
            
            # 使用優化的解析策略
            exam_structure = self._parse_optimized(soup)
            
            logger.info(f"解析完成：找到 {len(exam_structure)} 個考試")
            
            return {
                'year': year,
                'rok_year': year - 1911,
                'exams': exam_structure
            }
            
        except Exception as e:
            logger.error(f"解析失敗: {e}")
            return {
                'year': year,
                'rok_year': year - 1911,
                'exams': []
            }
    
    def _parse_optimized(self, soup: BeautifulSoup) -> List[Dict]:
        """
        優化的解析策略
        
        策略：
        1. 找到所有包含試題連結的 <tr> 元素
        2. 從每個 <tr> 中提取科目信息和連結參數
        3. 向上查找類科和考試信息（使用緩存避免重複查找）
        4. 構建完整的考試結構
        """
        exams_dict = {}
        categories_cache = {}  # 緩存類科信息
        exam_cache = {}  # 緩存考試信息
        
        # 找到所有包含試題連結的 <tr> 元素
        # 使用更寬鬆的正則表達式，匹配相對路徑
        question_links = soup.find_all('a', href=re.compile(r'wHandExamQandA_File\.ashx.*t=Q'))
        
        logger.info(f"找到 {len(question_links)} 個試題連結")
        
        for link in question_links:
            # 提取 URL 參數
            href = link.get('href', '')
            params = self._parse_url_params(href)
            
            if not params:
                continue
            
            code = params.get('code')
            category_code = params.get('c')
            subject_code = params.get('s')
            
            if not all([code, category_code, subject_code]):
                continue
            
            # 獲取科目信息
            parent_tr = link.find_parent('tr')
            if not parent_tr:
                continue
            
            subject_label = parent_tr.find('label', class_='exam-title')
            if not subject_label:
                continue
            
            subject_name = subject_label.get_text(strip=True)
            
            # 獲取類科信息（使用緩存）
            category_key = f"{code}_{category_code}"
            if category_key not in categories_cache:
                category_name = self._find_category_name(parent_tr, code, category_code)
                categories_cache[category_key] = category_name
            else:
                category_name = categories_cache[category_key]
            
            if not category_name:
                continue
            
            # 獲取考試信息（使用緩存）
            if code not in exam_cache:
                exam_name = self._find_exam_name(parent_tr)
                exam_cache[code] = exam_name
            else:
                exam_name = exam_cache[code]
            
            if not exam_name:
                continue
            
            # 構建考試結構
            if code not in exams_dict:
                exams_dict[code] = {
                    'exam_code': code,
                    'exam_name': exam_name,
                    'categories': {}
                }
            
            if category_code not in exams_dict[code]['categories']:
                exams_dict[code]['categories'][category_code] = {
                    'category_code': category_code,
                    'category_name': category_name,
                    'subjects': {}
                }
            
            # 添加科目（使用字典去重）
            if subject_code not in exams_dict[code]['categories'][category_code]['subjects']:
                exams_dict[code]['categories'][category_code]['subjects'][subject_code] = subject_name
        
        # 轉換為列表格式
        result = []
        for exam_code, exam_data in exams_dict.items():
            categories = []
            for cat_code, cat_data in exam_data['categories'].items():
                subjects = [
                    {'subject_code': subj_code, 'subject_name': subj_name}
                    for subj_code, subj_name in cat_data['subjects'].items()
                ]
                categories.append({
                    'category_code': cat_code,
                    'category_name': cat_data['category_name'],
                    'subjects': subjects
                })
            
            result.append({
                'exam_code': exam_code,
                'exam_name': exam_data['exam_name'],
                'categories': categories
            })
        
        return result
    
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
    
    def _find_category_name(self, start_tr, code: str, category_code: str) -> str:
        """向上查找類科名稱"""
        current = start_tr
        max_iterations = 50  # 限制查找次數
        iterations = 0
        
        while current and iterations < max_iterations:
            current = current.find_previous('tr')
            iterations += 1
            
            if current:
                # 查找包含類科 checkbox 的 <tr>
                checkbox = current.find('input', {'name': re.compile(f'chk_{code}_{category_code}$')})
                if checkbox:
                    label = current.find('label', {'for': checkbox.get('id')})
                    if label:
                        return label.get_text(strip=True)
        
        return ""
    
    def _find_exam_name(self, start_tr) -> str:
        """向上查找考試名稱"""
        current = start_tr
        max_iterations = 100  # 限制查找次數
        iterations = 0
        
        while current and iterations < max_iterations:
            current = current.find_previous('tr')
            iterations += 1
            
            if current:
                # 查找包含考試名稱的 <td>
                tds = current.find_all('td')
                for td in tds:
                    text = td.get_text(strip=True)
                    # 考試名稱格式：「XXX年...考試」
                    if re.match(r'^\d+年.*考試$', text):
                        return text
        
        return ""
    
    def save_to_json(self, data: Dict, output_path: str):
        """保存為 JSON 文件"""
        output_file = Path(output_path)
        output_file.parent.mkdir(parents=True, exist_ok=True)
        
        with open(output_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        
        logger.info(f"已保存到: {output_path}")


def main():
    """主函數"""
    parser = argparse.ArgumentParser(description='考選部考古題結構解析器')
    parser.add_argument('--year', type=int, help='西元年（如 2025 表示 114 年度）')
    parser.add_argument('--year-range', type=str, help='年度範圍（如 2023-2025）')
    parser.add_argument('--output', type=str, required=True, help='輸出 JSON 文件路徑')
    
    args = parser.parse_args()
    
    # 確定要解析的年度列表
    years = []
    if args.year:
        years = [args.year]
    elif args.year_range:
        start_year, end_year = map(int, args.year_range.split('-'))
        years = list(range(start_year, end_year + 1))
    else:
        # 默認解析當前年度
        import datetime
        years = [datetime.datetime.now().year]
    
    # 創建解析器實例
    moex_parser = MoexParser()
    
    # 解析所有年度
    all_data = []
    for year in years:
        data = moex_parser.parse_year(year)
        all_data.append(data)
    
    # 如果只有一個年度，直接保存該年度的數據
    if len(all_data) == 1:
        moex_parser.save_to_json(all_data[0], args.output)
    else:
        # 多個年度，保存為數組
        moex_parser.save_to_json(all_data, args.output)
    
    # 輸出統計信息
    logger.info("=" * 50)
    logger.info("解析完成！")
    for data in all_data:
        total_categories = sum(len(exam['categories']) for exam in data['exams'])
        total_subjects = sum(
            len(cat['subjects'])
            for exam in data['exams']
            for cat in exam['categories']
        )
        logger.info(f"{data['year']} 年度：{len(data['exams'])} 個考試，{total_categories} 個類科，{total_subjects} 個科目")
    logger.info("=" * 50)


if __name__ == '__main__':
    main()
