#!/usr/bin/env python3
"""
考選部考古題下載器（簡化版）
直接使用已知的考試代碼下載 PDF，無需解析 HTML

使用方法：
    # 下載單個科目
    python moex_downloader_simple.py --code 114010 --category 501 --subject 0101 --name "114年初等考試-一般行政-國文"
    
    # 下載整個類科（需要提供科目列表文件）
    python moex_downloader_simple.py --code 114010 --category 501 --subjects-file subjects.txt
    
    # 測試下載（只下載試題，不下載答案）
    python moex_downloader_simple.py --code 114010 --category 501 --subject 0101 --name "測試" --question-only
"""

import argparse
import os
import time
import requests
import logging
from pathlib import Path
from typing import Optional
import urllib3

# 禁用 SSL 警告
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# 設置日誌
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


class MoexDownloader:
    """考選部考古題下載器"""
    
    BASE_URL = "https://wwwq.moex.gov.tw"
    DOWNLOAD_URL = f"{BASE_URL}/exam/wHandExamQandA_File.ashx"
    
    def __init__(self, output_dir: str = "./downloads", delay: float = 1.0):
        """
        初始化下載器
        
        Args:
            output_dir: 下載文件保存目錄
            delay: 請求間隔時間（秒）
        """
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.delay = delay
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        })
        self.session.verify = False
    
    def download_pdf(self, exam_code: str, category_code: str, subject_code: str, 
                     pdf_type: str, filename: str, retry: int = 3) -> bool:
        """
        下載單個 PDF 文件
        
        Args:
            exam_code: 考試代碼（如 114010）
            category_code: 類科代碼（如 501）
            subject_code: 科目代碼（如 0101）
            pdf_type: PDF 類型（'Q' 表示試題，'S' 表示答案）
            filename: 保存的文件名
            retry: 重試次數
        
        Returns:
            下載是否成功
        """
        url = f"{self.DOWNLOAD_URL}?t={pdf_type}&code={exam_code}&c={category_code}&s={subject_code}&q=1"
        
        for attempt in range(retry):
            try:
                logger.info(f"正在下載: {filename} (嘗試 {attempt + 1}/{retry})")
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
                
                file_size = filepath.stat().st_size
                logger.info(f"下載成功: {filename} ({file_size / 1024:.1f} KB)")
                
                time.sleep(self.delay)  # 延遲
                return True
                
            except Exception as e:
                logger.error(f"下載失敗 (嘗試 {attempt + 1}/{retry}): {filename} - {e}")
                if attempt < retry - 1:
                    time.sleep(self.delay * 2)  # 失敗後等待更長時間
        
        return False
    
    def download_subject(self, exam_code: str, category_code: str, subject_code: str, 
                        subject_name: str, download_answer: bool = True) -> dict:
        """
        下載單個科目的試題和答案
        
        Args:
            exam_code: 考試代碼
            category_code: 類科代碼
            subject_code: 科目代碼
            subject_name: 科目名稱（用於文件名）
            download_answer: 是否下載答案
        
        Returns:
            下載統計：{'question': bool, 'answer': bool}
        """
        stats = {'question': False, 'answer': False}
        
        # 下載試題
        question_filename = f"{subject_name}_試題.pdf"
        stats['question'] = self.download_pdf(
            exam_code, category_code, subject_code, 'Q', question_filename
        )
        
        # 下載答案
        if download_answer:
            answer_filename = f"{subject_name}_答案.pdf"
            stats['answer'] = self.download_pdf(
                exam_code, category_code, subject_code, 'S', answer_filename
            )
        
        return stats


# 預定義的考試結構（可以手動添加更多）
EXAM_STRUCTURES = {
    "114010": {
        "name": "114年公務人員初等考試",
        "categories": {
            "501": {
                "name": "初等考試_一般行政",
                "subjects": {
                    "0101": "國文",
                    "0102": "公民與英文",
                    "0202": "法學大意",
                    "0302": "行政學大意"
                }
            },
            "502": {
                "name": "初等考試_一般民政",
                "subjects": {
                    "0101": "國文",
                    "0102": "公民與英文",
                    "0202": "法學大意",
                    "0303": "地方自治大意"
                }
            }
        }
    }
}


def main():
    """主函數"""
    parser = argparse.ArgumentParser(description='考選部考古題下載器（簡化版）')
    parser.add_argument('--code', type=str, help='考試代碼（如 114010）')
    parser.add_argument('--category', type=str, help='類科代碼（如 501）')
    parser.add_argument('--subject', type=str, help='科目代碼（如 0101）')
    parser.add_argument('--name', type=str, help='文件名稱（如「114年初等考試-一般行政-國文」）')
    parser.add_argument('--output', type=str, default='./downloads', help='下載文件保存目錄')
    parser.add_argument('--delay', type=float, default=1.0, help='請求間隔時間（秒）')
    parser.add_argument('--question-only', action='store_true', help='只下載試題，不下載答案')
    parser.add_argument('--list-structure', action='store_true', help='列出預定義的考試結構')
    parser.add_argument('--download-all', action='store_true', help='下載預定義結構中指定考試的所有科目')
    
    args = parser.parse_args()
    
    # 列出考試結構
    if args.list_structure:
        print("\n預定義的考試結構：\n")
        for exam_code, exam_data in EXAM_STRUCTURES.items():
            print(f"考試代碼: {exam_code}")
            print(f"考試名稱: {exam_data['name']}")
            print(f"類科數量: {len(exam_data['categories'])}\n")
            for cat_code, cat_data in exam_data['categories'].items():
                print(f"  類科代碼: {cat_code}")
                print(f"  類科名稱: {cat_data['name']}")
                print(f"  科目數量: {len(cat_data['subjects'])}")
                for subj_code, subj_name in cat_data['subjects'].items():
                    print(f"    - {subj_code}: {subj_name}")
                print()
        return
    
    # 創建下載器實例
    downloader = MoexDownloader(output_dir=args.output, delay=args.delay)
    
    # 下載所有科目
    if args.download_all:
        if args.code not in EXAM_STRUCTURES:
            logger.error(f"考試代碼 {args.code} 不在預定義結構中")
            return
        
        exam_data = EXAM_STRUCTURES[args.code]
        logger.info(f"開始下載: {exam_data['name']}")
        
        total_success = 0
        total_failed = 0
        
        for cat_code, cat_data in exam_data['categories'].items():
            logger.info(f"類科: {cat_data['name']}")
            
            for subj_code, subj_name in cat_data['subjects'].items():
                filename = f"{exam_data['name']}/{cat_data['name']}/{subj_name}"
                stats = downloader.download_subject(
                    args.code, cat_code, subj_code, filename,
                    download_answer=not args.question_only
                )
                
                if stats['question']:
                    total_success += 1
                else:
                    total_failed += 1
                
                if not args.question_only:
                    if stats['answer']:
                        total_success += 1
                    else:
                        total_failed += 1
        
        logger.info("=" * 50)
        logger.info(f"下載完成！")
        logger.info(f"成功: {total_success} 個文件")
        logger.info(f"失敗: {total_failed} 個文件")
        logger.info(f"保存位置: {args.output}")
        logger.info("=" * 50)
        return
    
    # 下載單個科目
    if not all([args.category, args.subject, args.name]):
        logger.error("請提供 --category, --subject 和 --name 參數，或使用 --download-all")
        return
    
    logger.info(f"開始下載: {args.name}")
    
    stats = downloader.download_subject(
        args.code, args.category, args.subject, args.name,
        download_answer=not args.question_only
    )
    
    # 輸出統計結果
    logger.info("=" * 50)
    logger.info(f"下載完成！")
    logger.info(f"試題: {'成功' if stats['question'] else '失敗'}")
    if not args.question_only:
        logger.info(f"答案: {'成功' if stats['answer'] else '失敗'}")
    logger.info(f"保存位置: {args.output}")
    logger.info("=" * 50)


if __name__ == '__main__':
    main()
