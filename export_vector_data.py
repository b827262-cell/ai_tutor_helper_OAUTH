"""
向量索引資料匯出工具
從雲端資料庫匯出向量索引資料到本地端進行分析
"""

import os
import json
import mysql.connector
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Optional
import argparse


class VectorDataExporter:
    """向量資料匯出器"""
    
    def __init__(self, db_config: Dict[str, str]):
        """
        初始化匯出器
        
        Args:
            db_config: 資料庫連線配置
        """
        self.db_config = db_config
        self.conn = None
        self.cursor = None
    
    def connect(self):
        """連接資料庫"""
        try:
            self.conn = mysql.connector.connect(**self.db_config)
            self.cursor = self.conn.cursor(dictionary=True)
            print(f"✅ 成功連接到資料庫: {self.db_config['host']}")
        except Exception as e:
            print(f"❌ 資料庫連接失敗: {e}")
            raise
    
    def disconnect(self):
        """斷開資料庫連接"""
        if self.cursor:
            self.cursor.close()
        if self.conn:
            self.conn.close()
        print("✅ 資料庫連接已關閉")
    
    def export_knowledge_base_pdfs(self, output_dir: str) -> List[Dict]:
        """
        匯出知識庫 PDF 列表
        
        Args:
            output_dir: 輸出目錄
        
        Returns:
            PDF 列表
        """
        print("\n📚 正在匯出知識庫 PDF 列表...")
        
        query = """
        SELECT 
            id,
            title,
            category,
            subject,
            description,
            pageCount,
            fileUrl,
            originalPdfUrl,
            extractedContent,
            hasVectorIndex,
            vectorIndexUrl,
            createdAt,
            updatedAt
        FROM knowledge_base_pdfs
        ORDER BY createdAt DESC
        """
        
        self.cursor.execute(query)
        pdfs = self.cursor.fetchall()
        
        # 轉換日期格式
        for pdf in pdfs:
            if pdf['createdAt']:
                pdf['createdAt'] = pdf['createdAt'].isoformat()
            if pdf['updatedAt']:
                pdf['updatedAt'] = pdf['updatedAt'].isoformat()
        
        # 儲存到檔案
        output_path = Path(output_dir) / "knowledge_base_pdfs.json"
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(pdfs, f, ensure_ascii=False, indent=2)
        
        print(f"✅ 已匯出 {len(pdfs)} 個 PDF 到: {output_path}")
        return pdfs
    
    def export_vector_chunks(self, output_dir: str, pdf_id: Optional[int] = None) -> List[Dict]:
        """
        匯出向量 chunks
        
        Args:
            output_dir: 輸出目錄
            pdf_id: PDF ID（可選，如果指定則只匯出該 PDF 的 chunks）
        
        Returns:
            Chunks 列表
        """
        print("\n🔍 正在匯出向量 chunks...")
        
        if pdf_id:
            query = """
            SELECT 
                id,
                pdfId,
                chunkIndex,
                pageNumber,
                text,
                embedding,
                metadata,
                createdAt
            FROM knowledge_base_chunks
            WHERE pdfId = %s
            ORDER BY chunkIndex
            """
            self.cursor.execute(query, (pdf_id,))
            print(f"   篩選條件: PDF ID = {pdf_id}")
        else:
            query = """
            SELECT 
                id,
                pdfId,
                chunkIndex,
                pageNumber,
                text,
                embedding,
                metadata,
                createdAt
            FROM knowledge_base_chunks
            ORDER BY pdfId, chunkIndex
            """
            self.cursor.execute(query)
        
        chunks = self.cursor.fetchall()
        
        # 轉換日期和 embedding 格式
        for chunk in chunks:
            if chunk['createdAt']:
                chunk['createdAt'] = chunk['createdAt'].isoformat()
            if chunk['embedding']:
                # embedding 是 BLOB，轉換為 float 列表
                chunk['embedding'] = list(chunk['embedding'])
            if chunk['metadata']:
                # metadata 是 JSON 字串
                chunk['metadata'] = json.loads(chunk['metadata']) if isinstance(chunk['metadata'], str) else chunk['metadata']
        
        # 儲存到檔案
        if pdf_id:
            output_path = Path(output_dir) / f"vector_chunks_pdf_{pdf_id}.json"
        else:
            output_path = Path(output_dir) / "vector_chunks_all.json"
        
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(chunks, f, ensure_ascii=False, indent=2)
        
        print(f"✅ 已匯出 {len(chunks)} 個 chunks 到: {output_path}")
        return chunks
    
    def export_chunks_by_pdf(self, output_dir: str):
        """
        按 PDF 分別匯出 chunks
        
        Args:
            output_dir: 輸出目錄
        """
        print("\n📦 正在按 PDF 分別匯出 chunks...")
        
        # 獲取所有有向量索引的 PDF
        query = """
        SELECT DISTINCT pdfId 
        FROM knowledge_base_chunks 
        ORDER BY pdfId
        """
        self.cursor.execute(query)
        pdf_ids = [row['pdfId'] for row in self.cursor.fetchall()]
        
        print(f"   找到 {len(pdf_ids)} 個 PDF 有向量索引")
        
        # 為每個 PDF 匯出 chunks
        for pdf_id in pdf_ids:
            self.export_vector_chunks(output_dir, pdf_id)
        
        print(f"✅ 已完成所有 PDF 的 chunks 匯出")
    
    def export_analysis_summary(self, output_dir: str):
        """
        匯出分析摘要
        
        Args:
            output_dir: 輸出目錄
        """
        print("\n📊 正在生成分析摘要...")
        
        summary = {}
        
        # 1. PDF 統計
        self.cursor.execute("SELECT COUNT(*) as total FROM knowledge_base_pdfs")
        summary['total_pdfs'] = self.cursor.fetchone()['total']
        
        self.cursor.execute("SELECT COUNT(*) as total FROM knowledge_base_pdfs WHERE hasVectorIndex = 1")
        summary['pdfs_with_vector_index'] = self.cursor.fetchone()['total']
        
        # 2. Chunks 統計
        self.cursor.execute("SELECT COUNT(*) as total FROM knowledge_base_chunks")
        summary['total_chunks'] = self.cursor.fetchone()['total']
        
        # 3. 每個 PDF 的 chunks 數量
        query = """
        SELECT 
            pdfId,
            COUNT(*) as chunk_count,
            AVG(LENGTH(text)) as avg_text_length
        FROM knowledge_base_chunks
        GROUP BY pdfId
        ORDER BY chunk_count DESC
        """
        self.cursor.execute(query)
        summary['chunks_per_pdf'] = self.cursor.fetchall()
        
        # 4. 分類統計
        query = """
        SELECT 
            category,
            COUNT(*) as pdf_count
        FROM knowledge_base_pdfs
        GROUP BY category
        ORDER BY pdf_count DESC
        """
        self.cursor.execute(query)
        summary['pdfs_by_category'] = self.cursor.fetchall()
        
        # 5. 時間統計
        query = """
        SELECT 
            DATE(createdAt) as date,
            COUNT(*) as pdf_count
        FROM knowledge_base_pdfs
        GROUP BY DATE(createdAt)
        ORDER BY date DESC
        LIMIT 30
        """
        self.cursor.execute(query)
        summary['pdfs_by_date'] = [
            {'date': row['date'].isoformat(), 'pdf_count': row['pdf_count']}
            for row in self.cursor.fetchall()
        ]
        
        # 儲存摘要
        output_path = Path(output_dir) / "analysis_summary.json"
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(summary, f, ensure_ascii=False, indent=2)
        
        print(f"✅ 分析摘要已儲存到: {output_path}")
        
        # 顯示摘要
        print("\n" + "="*50)
        print("📊 資料摘要")
        print("="*50)
        print(f"總 PDF 數量: {summary['total_pdfs']}")
        print(f"有向量索引的 PDF: {summary['pdfs_with_vector_index']}")
        print(f"總 Chunks 數量: {summary['total_chunks']}")
        print(f"平均每個 PDF 的 Chunks: {summary['total_chunks'] / max(summary['pdfs_with_vector_index'], 1):.1f}")
        print("="*50 + "\n")
    
    def export_all(self, output_dir: str, separate_by_pdf: bool = False):
        """
        匯出所有資料
        
        Args:
            output_dir: 輸出目錄
            separate_by_pdf: 是否按 PDF 分別匯出 chunks
        """
        # 創建輸出目錄
        output_path = Path(output_dir)
        output_path.mkdir(parents=True, exist_ok=True)
        
        print(f"\n🚀 開始匯出向量索引資料到: {output_path}")
        print(f"   時間: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        
        # 匯出資料
        self.export_knowledge_base_pdfs(output_dir)
        
        if separate_by_pdf:
            self.export_chunks_by_pdf(output_dir)
        else:
            self.export_vector_chunks(output_dir)
        
        self.export_analysis_summary(output_dir)
        
        print(f"\n✅ 所有資料匯出完成！")
        print(f"   輸出目錄: {output_path.absolute()}")


def main():
    """主函數"""
    parser = argparse.ArgumentParser(description='匯出向量索引資料')
    parser.add_argument('--host', default='localhost', help='資料庫主機')
    parser.add_argument('--port', type=int, default=3306, help='資料庫埠')
    parser.add_argument('--user', default='root', help='資料庫使用者')
    parser.add_argument('--password', required=True, help='資料庫密碼')
    parser.add_argument('--database', default='ai_tutor', help='資料庫名稱')
    parser.add_argument('--output', default='./vector_data_export', help='輸出目錄')
    parser.add_argument('--separate', action='store_true', help='按 PDF 分別匯出 chunks')
    parser.add_argument('--pdf-id', type=int, help='只匯出指定 PDF 的 chunks')
    
    args = parser.parse_args()
    
    # 資料庫配置
    db_config = {
        'host': args.host,
        'port': args.port,
        'user': args.user,
        'password': args.password,
        'database': args.database,
    }
    
    # 創建匯出器
    exporter = VectorDataExporter(db_config)
    
    try:
        # 連接資料庫
        exporter.connect()
        
        # 匯出資料
        if args.pdf_id:
            # 只匯出指定 PDF
            output_path = Path(args.output)
            output_path.mkdir(parents=True, exist_ok=True)
            exporter.export_vector_chunks(args.output, args.pdf_id)
        else:
            # 匯出所有資料
            exporter.export_all(args.output, args.separate)
    
    except Exception as e:
        print(f"\n❌ 匯出失敗: {e}")
        import traceback
        traceback.print_exc()
    
    finally:
        # 斷開連接
        exporter.disconnect()


if __name__ == "__main__":
    main()
