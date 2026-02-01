"""
AI 課輔助教系統 - 本地端 GUI 應用程式
主程式入口
"""

import tkinter as tk
from tkinter import ttk, scrolledtext, filedialog, messagebox
import sys
from pathlib import Path
from typing import Optional, Dict
import threading

# 添加 modules 目錄到路徑
sys.path.insert(0, str(Path(__file__).parent))

from modules.logger import Logger
from modules.config_manager import ConfigManager
from modules.service_checker import ServiceChecker, ServiceStatus
from modules.ocr_processor import OCRProcessor, OCRFormat
from modules.file_manager import FileManager
from modules.cloud_uploader import CloudUploader
from modules.vector_indexer import VectorIndexer
from modules.batch_processor_enhanced import BatchProcessor, BatchConfig, FileStatus
from modules.format_converter import FormatConverter


class AITutorGUI:
    """AI 課輔助教系統主視窗"""
    
    def __init__(self, root: tk.Tk):
        """初始化 GUI"""
        self.root = root
        self.root.title("AI 課輔助教系統 - 本地端 OCR 處理工具 v1.0.0")
        
        # 載入設定
        self.config_manager = ConfigManager("config.json")
        config = self.config_manager.get_all()
        
        # 設定視窗大小
        window_width = config.get("gui", {}).get("window_width", 900)
        window_height = config.get("gui", {}).get("window_height", 700)
        self.root.geometry(f"{window_width}x{window_height}")
        
        # 初始化日誌系統
        self.logger = Logger(
            log_dir=config.get("logging", {}).get("log_dir", "logs"),
            gui_callback=self.append_log,
            save_to_file=config.get("logging", {}).get("save_to_file", True),
            show_debug=config.get("logging", {}).get("show_debug", False)
        )
        
        # 初始化服務檢查器
        services = {
            "dots.ocr": config.get("services", {}).get("ocr_url", "http://localhost:8000"),
        }
        
        if config.get("services", {}).get("enable_qdrant", False):
            services["Qdrant"] = config.get("services", {}).get("qdrant_url", "http://localhost:6333")
        
        self.service_checker = ServiceChecker(
            services=services,
            check_interval=30,
            timeout=5
        )
        self.service_checker.add_status_callback(self.on_service_status_change)
        
        # 初始化 OCR 處理器
        self.ocr_processor = OCRProcessor(
            ocr_url=config.get("services", {}).get("ocr_url", "http://localhost:8000"),
            timeout=300,
            max_retries=3
        )
        
        # 初始化檔案管理器
        self.file_manager = FileManager(
            output_dir=config.get("output", {}).get("default_dir", "output")
        )
        
        # 初始化雲端上傳器
        cloud_config = config.get("cloud", {})
        if cloud_config.get("enable_upload", False) and cloud_config.get("api_key"):
            self.cloud_uploader = CloudUploader(
                api_endpoint=cloud_config.get("api_endpoint", ""),
                api_key=cloud_config.get("api_key", ""),
                timeout=60
            )
        else:
            self.cloud_uploader = None
        
        # 初始化向量索引器（本地模型不需要 API key）
        embedding_config = config.get("embedding", {})
        self.vector_indexer = VectorIndexer(
            provider=embedding_config.get("provider", "local"),
            model=embedding_config.get("model", "paraphrase-multilingual-MiniLM-L12-v2")
        )
        
        # 初始化格式轉換器
        self.format_converter = FormatConverter()
        
        # 建立 GUI
        self.create_widgets()
        
        # 啟動服務監控
        self.service_checker.start_monitoring()
        
        # 記錄啟動
        self.logger.info("系統啟動成功")
        self.logger.info(f"輸出目錄: {self.file_manager.output_dir}")
    
    def create_widgets(self):
        """建立 GUI 元件"""
        # 建立主框架
        main_frame = ttk.Frame(self.root, padding="10")
        main_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        # 設定網格權重
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)
        main_frame.columnconfigure(0, weight=1)
        main_frame.rowconfigure(1, weight=1)
        
        # 建立分頁控制
        self.notebook = ttk.Notebook(main_frame)
        self.notebook.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S), pady=(0, 10))
        
        # 建立各個分頁
        self.create_service_status_tab()
        self.create_pdf_processing_tab()
        self.create_batch_processing_tab()
        self.create_cloud_upload_tab()
        self.create_settings_tab()
        
        # 建立日誌區域
        self.create_log_area(main_frame)
    
    def create_service_status_tab(self):
        """建立服務狀態分頁"""
        tab = ttk.Frame(self.notebook, padding="10")
        self.notebook.add(tab, text="服務狀態")
        
        # 標題
        title_label = ttk.Label(
            tab,
            text="服務狀態監控",
            font=("Arial", 14, "bold")
        )
        title_label.grid(row=0, column=0, columnspan=4, pady=(0, 20), sticky=tk.W)
        
        # 服務狀態表格標題
        headers = ["服務名稱", "狀態", "端口", "操作"]
        for col, header in enumerate(headers):
            label = ttk.Label(tab, text=header, font=("Arial", 10, "bold"))
            label.grid(row=1, column=col, padx=10, pady=5, sticky=tk.W)
        
        # 服務狀態行
        self.service_widgets = {}
        row = 2
        
        for service_name in self.service_checker.services.keys():
            # 服務名稱
            name_label = ttk.Label(tab, text=service_name)
            name_label.grid(row=row, column=0, padx=10, pady=5, sticky=tk.W)
            
            # 狀態指示器
            status_label = ttk.Label(tab, text="● 檢查中", foreground="orange")
            status_label.grid(row=row, column=1, padx=10, pady=5, sticky=tk.W)
            
            # 端口
            url = self.service_checker.services[service_name]
            port = url.split(":")[-1].split("/")[0] if ":" in url else "-"
            port_label = ttk.Label(tab, text=port)
            port_label.grid(row=row, column=2, padx=10, pady=5, sticky=tk.W)
            
            # 操作按鈕
            button_frame = ttk.Frame(tab)
            button_frame.grid(row=row, column=3, padx=10, pady=5, sticky=tk.W)
            
            check_btn = ttk.Button(
                button_frame,
                text="檢查",
                command=lambda sn=service_name: self.check_service(sn)
            )
            check_btn.pack(side=tk.LEFT, padx=2)
            
            # 儲存元件參考
            self.service_widgets[service_name] = {
                "status_label": status_label,
                "check_button": check_btn
            }
            
            row += 1
        
        # 分隔線
        ttk.Separator(tab, orient=tk.HORIZONTAL).grid(
            row=row, column=0, columnspan=4, sticky=(tk.W, tk.E), pady=20
        )
        row += 1
        
        # 系統資訊
        info_label = ttk.Label(
            tab,
            text="系統資訊",
            font=("Arial", 12, "bold")
        )
        info_label.grid(row=row, column=0, columnspan=4, pady=(0, 10), sticky=tk.W)
        row += 1
        
        # Python 版本
        import sys
        python_version = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
        ttk.Label(tab, text=f"• Python 版本: {python_version}").grid(
            row=row, column=0, columnspan=4, padx=10, pady=2, sticky=tk.W
        )
        row += 1
        
        # 輸出目錄
        ttk.Label(tab, text=f"• 輸出目錄: {self.file_manager.output_dir}").grid(
            row=row, column=0, columnspan=4, padx=10, pady=2, sticky=tk.W
        )
        row += 1
        
        # 日誌目錄
        ttk.Label(tab, text=f"• 日誌目錄: {self.logger.log_dir}").grid(
            row=row, column=0, columnspan=4, padx=10, pady=2, sticky=tk.W
        )
    
    def create_pdf_processing_tab(self):
        """建立 PDF 處理分頁"""
        tab = ttk.Frame(self.notebook, padding="10")
        self.notebook.add(tab, text="PDF 處理")
        
        row = 0
        
        # 選擇檔案
        ttk.Label(tab, text="選擇檔案:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 5)
        )
        row += 1
        
        file_frame = ttk.Frame(tab)
        file_frame.grid(row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 15))
        file_frame.columnconfigure(0, weight=1)
        
        self.file_path_var = tk.StringVar()
        file_entry = ttk.Entry(file_frame, textvariable=self.file_path_var, state="readonly")
        file_entry.grid(row=0, column=0, sticky=(tk.W, tk.E), padx=(0, 10))
        
        browse_btn = ttk.Button(file_frame, text="瀏覽...", command=self.browse_file)
        browse_btn.grid(row=0, column=1)
        row += 1
        
        # 輸出格式
        ttk.Label(tab, text="輸出格式:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 5)
        )
        row += 1
        
        format_frame = ttk.Frame(tab)
        format_frame.grid(row=row, column=0, sticky=tk.W, pady=(0, 15))
        
        self.format_vars = {
            "text": tk.BooleanVar(value=self.config_manager.get("output.formats.text", True)),
            "markdown": tk.BooleanVar(value=self.config_manager.get("output.formats.markdown", True)),
            "json": tk.BooleanVar(value=self.config_manager.get("output.formats.json", False)),
            "latex": tk.BooleanVar(value=self.config_manager.get("output.formats.latex", False))
        }
        
        col = 0
        for format_name, var in self.format_vars.items():
            cb = ttk.Checkbutton(format_frame, text=format_name.upper(), variable=var)
            cb.grid(row=0, column=col, padx=(0, 20))
            col += 1
        row += 1
        
        # 輸出目錄
        ttk.Label(tab, text="輸出目錄:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 5)
        )
        row += 1
        
        output_frame = ttk.Frame(tab)
        output_frame.grid(row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 15))
        output_frame.columnconfigure(0, weight=1)
        
        self.output_dir_var = tk.StringVar(
            value=self.config_manager.get("output.default_dir", "output")
        )
        output_entry = ttk.Entry(output_frame, textvariable=self.output_dir_var, state="readonly")
        output_entry.grid(row=0, column=0, sticky=(tk.W, tk.E), padx=(0, 10))
        
        output_browse_btn = ttk.Button(
            output_frame,
            text="選擇...",
            command=self.browse_output_dir
        )
        output_browse_btn.grid(row=0, column=1)
        row += 1
        
        # 進階選項
        ttk.Label(tab, text="進階選項:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 5)
        )
        row += 1
        
        self.auto_naming_var = tk.BooleanVar(
            value=self.config_manager.get("output.auto_naming", True)
        )
        ttk.Checkbutton(
            tab,
            text="自動命名（使用內容摘要）",
            variable=self.auto_naming_var
        ).grid(row=row, column=0, sticky=tk.W, pady=2)
        row += 1
        
        self.save_metadata_var = tk.BooleanVar(
            value=self.config_manager.get("output.save_metadata", True)
        )
        ttk.Checkbutton(
            tab,
            text="保存元數據",
            variable=self.save_metadata_var
        ).grid(row=row, column=0, sticky=tk.W, pady=2)
        row += 1
        
        # 操作按鈕
        button_frame = ttk.Frame(tab)
        button_frame.grid(row=row, column=0, pady=20)
        
        self.process_btn = ttk.Button(
            button_frame,
            text="開始處理",
            command=self.start_processing,
            width=15
        )
        self.process_btn.pack(side=tk.LEFT, padx=5)
        
        clear_btn = ttk.Button(
            button_frame,
            text="清除",
            command=self.clear_processing,
            width=15
        )
        clear_btn.pack(side=tk.LEFT, padx=5)
        row += 1
        
        # 處理進度
        ttk.Label(tab, text="處理進度:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 5)
        )
        row += 1
        
        self.progress_var = tk.IntVar(value=0)
        self.progress_bar = ttk.Progressbar(
            tab,
            variable=self.progress_var,
            maximum=100,
            mode="determinate",
            length=400
        )
        self.progress_bar.grid(row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 5))
        row += 1
        
        self.progress_label_var = tk.StringVar(value="等待處理...")
        progress_label = ttk.Label(tab, textvariable=self.progress_label_var)
        progress_label.grid(row=row, column=0, sticky=tk.W)
    
    def create_batch_processing_tab(self):
        """建立批次處理分頁"""
        tab = ttk.Frame(self.notebook, padding="10")
        self.notebook.add(tab, text="批次處理")
        
        # 初始化批次處理器
        self.batch_processor = BatchProcessor(
            ocr_processor=self.ocr_processor,
            file_manager=self.file_manager,
            vector_indexer=self.vector_indexer,
            cloud_uploader=self.cloud_uploader,
            format_converter=self.format_converter
        )
        
        row = 0
        
        # 標題
        title_label = ttk.Label(
            tab,
            text="批次 OCR 處理 + 雲端上傳",
            font=("Arial", 14, "bold")
        )
        title_label.grid(row=row, column=0, columnspan=2, pady=(0, 20), sticky=tk.W)
        row += 1
        
        # 檔案選擇區
        file_frame = ttk.LabelFrame(tab, text="檔案選擇", padding="10")
        file_frame.grid(row=row, column=0, columnspan=2, sticky=(tk.W, tk.E), pady=(0, 10))
        row += 1
        
        btn_frame = ttk.Frame(file_frame)
        btn_frame.grid(row=0, column=0, sticky=(tk.W, tk.E))
        
        ttk.Button(
            btn_frame,
            text="選擇多個 PDF 檔案",
            command=self.select_batch_files
        ).pack(side=tk.LEFT, padx=(0, 10))
        
        ttk.Button(
            btn_frame,
            text="清空清單",
            command=self.clear_batch_files
        ).pack(side=tk.LEFT)
        
        # 檔案清單
        list_frame = ttk.LabelFrame(tab, text="檔案清單", padding="10")
        list_frame.grid(row=row, column=0, columnspan=2, sticky=(tk.W, tk.E, tk.N, tk.S), pady=(0, 10))
        list_frame.columnconfigure(0, weight=1)
        list_frame.rowconfigure(0, weight=1)
        row += 1
        
        # 建立 Treeview
        columns = ("status", "filename", "pages", "progress")
        self.batch_tree = ttk.Treeview(list_frame, columns=columns, show="tree headings", height=5)
        
        self.batch_tree.heading("#0", text="#")
        self.batch_tree.heading("status", text="狀態")
        self.batch_tree.heading("filename", text="檔案名稱")
        self.batch_tree.heading("pages", text="頁數")
        self.batch_tree.heading("progress", text="進度")
        
        self.batch_tree.column("#0", width=40, stretch=False)
        self.batch_tree.column("status", width=100)
        self.batch_tree.column("filename", width=300)
        self.batch_tree.column("pages", width=80)
        self.batch_tree.column("progress", width=100)
        
        self.batch_tree.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        # 滾動條
        scrollbar = ttk.Scrollbar(list_frame, orient=tk.VERTICAL, command=self.batch_tree.yview)
        scrollbar.grid(row=0, column=1, sticky=(tk.N, tk.S))
        self.batch_tree.configure(yscrollcommand=scrollbar.set)
        
        # 設定區
        settings_frame = ttk.LabelFrame(tab, text="統一設定", padding="10")
        settings_frame.grid(row=row, column=0, columnspan=2, sticky=(tk.W, tk.E), pady=(0, 10))
        row += 1
        
        settings_row = 0
        
        # 輸出格式
        ttk.Label(settings_frame, text="輸出格式:").grid(
            row=settings_row, column=0, sticky=tk.W, pady=5
        )
        self.batch_format_var = tk.StringVar(value="markdown")
        format_combo = ttk.Combobox(
            settings_frame,
            textvariable=self.batch_format_var,
            values=["text", "markdown", "json", "latex"],
            state="readonly",
            width=20
        )
        format_combo.grid(row=settings_row, column=1, sticky=tk.W, pady=5, padx=(10, 0))
        settings_row += 1
        
        # 分類
        ttk.Label(settings_frame, text="分類:").grid(
            row=settings_row, column=0, sticky=tk.W, pady=5
        )
        self.batch_category_var = tk.StringVar()
        category_combo = ttk.Combobox(
            settings_frame,
            textvariable=self.batch_category_var,
            values=["講義", "電子書", "考古題", "參考資料"],
            width=20
        )
        category_combo.grid(row=settings_row, column=1, sticky=tk.W, pady=5, padx=(10, 0))
        settings_row += 1
        
        # 來源
        ttk.Label(settings_frame, text="來源:").grid(
            row=settings_row, column=0, sticky=tk.W, pady=5
        )
        self.batch_source_var = tk.StringVar()
        ttk.Entry(
            settings_frame,
            textvariable=self.batch_source_var,
            width=23
        ).grid(row=settings_row, column=1, sticky=tk.W, pady=5, padx=(10, 0))
        settings_row += 1
        
        # 科目
        ttk.Label(settings_frame, text="科目:").grid(
            row=settings_row, column=0, sticky=tk.W, pady=5
        )
        self.batch_subject_var = tk.StringVar()
        ttk.Entry(
            settings_frame,
            textvariable=self.batch_subject_var,
            width=23
        ).grid(row=settings_row, column=1, sticky=tk.W, pady=5, padx=(10, 0))
        settings_row += 1
        
        # 選項
        self.batch_vector_index_var = tk.BooleanVar(value=False)
        ttk.Checkbutton(
            settings_frame,
            text="建立向量索引",
            variable=self.batch_vector_index_var
        ).grid(row=settings_row, column=0, columnspan=2, sticky=tk.W, pady=5)
        settings_row += 1
        
        self.batch_cloud_upload_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(
            settings_frame,
            text="自動上傳到雲端",
            variable=self.batch_cloud_upload_var
        ).grid(row=settings_row, column=0, columnspan=2, sticky=tk.W, pady=5)
        settings_row += 1
        
        self.batch_auto_title_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(
            settings_frame,
            text="自動從檔名提取標題",
            variable=self.batch_auto_title_var
        ).grid(row=settings_row, column=0, columnspan=2, sticky=tk.W, pady=5)
        settings_row += 1
        
        # 新增：JSON 保存選項
        self.batch_save_json_var = tk.BooleanVar(value=False)
        ttk.Checkbutton(
            settings_frame,
            text="保存 JSON 中間檔案",
            variable=self.batch_save_json_var
        ).grid(row=settings_row, column=0, columnspan=2, sticky=tk.W, pady=5)
        settings_row += 1
        
        # 新增：格式匯出選項
        ttk.Label(settings_frame, text="同時匯出格式:").grid(
            row=settings_row, column=0, sticky=tk.W, pady=5
        )
        
        export_frame = ttk.Frame(settings_frame)
        export_frame.grid(row=settings_row, column=1, sticky=tk.W, pady=5, padx=(10, 0))
        
        self.batch_export_markdown_var = tk.BooleanVar(value=False)
        self.batch_export_latex_var = tk.BooleanVar(value=False)
        self.batch_export_word_var = tk.BooleanVar(value=False)
        self.batch_export_text_var = tk.BooleanVar(value=False)
        
        ttk.Checkbutton(
            export_frame,
            text="Markdown",
            variable=self.batch_export_markdown_var
        ).pack(side=tk.LEFT, padx=(0, 5))
        
        ttk.Checkbutton(
            export_frame,
            text="LaTeX",
            variable=self.batch_export_latex_var
        ).pack(side=tk.LEFT, padx=(0, 5))
        
        ttk.Checkbutton(
            export_frame,
            text="Word",
            variable=self.batch_export_word_var
        ).pack(side=tk.LEFT, padx=(0, 5))
        
        ttk.Checkbutton(
            export_frame,
            text="Text",
            variable=self.batch_export_text_var
        ).pack(side=tk.LEFT)
        
        # 統計資訊區
        stats_frame = ttk.LabelFrame(tab, text="處理統計", padding="10")
        stats_frame.grid(row=row, column=0, columnspan=2, sticky=(tk.W, tk.E), pady=(0, 10))
        row += 1
        
        self.batch_stats_var = tk.StringVar(value="尚未開始處理")
        ttk.Label(
            stats_frame,
            textvariable=self.batch_stats_var,
            font=("Arial", 10)
        ).grid(row=0, column=0, sticky=tk.W)
        
        # 進度區
        progress_frame = ttk.LabelFrame(tab, text="處理進度", padding="10")
        progress_frame.grid(row=row, column=0, columnspan=2, sticky=(tk.W, tk.E), pady=(0, 10))
        row += 1
        
        self.batch_progress_var = tk.DoubleVar(value=0)
        self.batch_progress_bar = ttk.Progressbar(
            progress_frame,
            variable=self.batch_progress_var,
            maximum=100,
            mode="determinate",
            length=400
        )
        self.batch_progress_bar.grid(row=0, column=0, sticky=(tk.W, tk.E), pady=(0, 5))
        
        self.batch_progress_label_var = tk.StringVar(value="等待開始...")
        ttk.Label(
            progress_frame,
            textvariable=self.batch_progress_label_var
        ).grid(row=1, column=0, sticky=tk.W)
        
        # 操作按鈕
        button_frame = ttk.Frame(tab)
        button_frame.grid(row=row, column=0, columnspan=2, pady=(10, 0))
        
        self.batch_start_btn = ttk.Button(
            button_frame,
            text="開始批次處理",
            command=self.start_batch_processing
        )
        self.batch_start_btn.pack(side=tk.LEFT, padx=(0, 10))
        
        self.batch_pause_btn = ttk.Button(
            button_frame,
            text="暫停",
            command=self.pause_batch_processing,
            state=tk.DISABLED
        )
        self.batch_pause_btn.pack(side=tk.LEFT, padx=(0, 10))
        
        self.batch_stop_btn = ttk.Button(
            button_frame,
            text="停止",
            command=self.stop_batch_processing,
            state=tk.DISABLED
        )
        self.batch_stop_btn.pack(side=tk.LEFT)
    
    def create_cloud_upload_tab(self):
        """建立雲端上傳分頁"""
        tab = ttk.Frame(self.notebook, padding="10")
        self.notebook.add(tab, text="雲端上傳")
        
        row = 0
        
        # 檢查是否啟用雲端上傳
        if not self.cloud_uploader:
            ttk.Label(
                tab,
                text="雲端上傳功能未啟用",
                font=("Arial", 12, "bold"),
                foreground="red"
            ).grid(row=row, column=0, pady=20)
            row += 1
            
            ttk.Label(
                tab,
                text="請在「設定」分頁中配置 API 端點和金鑰"
            ).grid(row=row, column=0)
            return
        
        # 選擇要上傳的檔案
        ttk.Label(tab, text="選擇要上傳的檔案:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 5)
        )
        row += 1
        
        upload_file_frame = ttk.Frame(tab)
        upload_file_frame.grid(row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 15))
        upload_file_frame.columnconfigure(0, weight=1)
        
        self.upload_file_var = tk.StringVar()
        upload_entry = ttk.Entry(
            upload_file_frame,
            textvariable=self.upload_file_var,
            state="readonly"
        )
        upload_entry.grid(row=0, column=0, sticky=(tk.W, tk.E), padx=(0, 10))
        
        upload_browse_btn = ttk.Button(
            upload_file_frame,
            text="瀏覽...",
            command=self.browse_upload_file
        )
        upload_browse_btn.grid(row=0, column=1)
        row += 1
        
        # 知識庫資訊
        ttk.Label(tab, text="知識庫資訊:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 10)
        )
        row += 1
        
        # 標題
        ttk.Label(tab, text="標題:").grid(row=row, column=0, sticky=tk.W, pady=5)
        row += 1
        self.upload_title_var = tk.StringVar()
        ttk.Entry(tab, textvariable=self.upload_title_var, width=50).grid(
            row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 10)
        )
        row += 1
        
        # 類型
        ttk.Label(tab, text="類型:").grid(row=row, column=0, sticky=tk.W, pady=5)
        row += 1
        type_frame = ttk.Frame(tab)
        type_frame.grid(row=row, column=0, sticky=tk.W, pady=(0, 10))
        self.upload_type_var = tk.StringVar(value="knowledge")
        ttk.Radiobutton(type_frame, text="考題", variable=self.upload_type_var, value="exam").pack(side=tk.LEFT, padx=(0, 20))
        ttk.Radiobutton(type_frame, text="知識庫", variable=self.upload_type_var, value="knowledge").pack(side=tk.LEFT)
        row += 1
        
        # 分類
        ttk.Label(tab, text="分類:").grid(row=row, column=0, sticky=tk.W, pady=5)
        row += 1
        self.upload_category_var = tk.StringVar()
        category_combo = ttk.Combobox(
            tab,
            textvariable=self.upload_category_var,
            values=["法律", "會計", "數理", "語言", "其他"],
            width=47
        )
        category_combo.grid(row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        row += 1
        
        # 科目
        ttk.Label(tab, text="科目:").grid(row=row, column=0, sticky=tk.W, pady=5)
        row += 1
        self.upload_subject_var = tk.StringVar()
        ttk.Entry(tab, textvariable=self.upload_subject_var, width=50).grid(
            row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 15)
        )
        row += 1
        
        # 向量索引選項
        ttk.Separator(tab, orient=tk.HORIZONTAL).grid(
            row=row, column=0, sticky=(tk.W, tk.E), pady=10
        )
        row += 1
        
        ttk.Label(tab, text="向量索引選項:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 10)
        )
        row += 1
        
        # 啟用向量索引
        self.enable_vector_index_var = tk.BooleanVar(value=False)
        vector_index_check = ttk.Checkbutton(
            tab,
            text="☑ 建立向量索引",
            variable=self.enable_vector_index_var,
            command=self.toggle_vector_index_options
        )
        vector_index_check.grid(row=row, column=0, sticky=tk.W, pady=(0, 10))
        row += 1
        
        # 向量索引設定框架
        self.vector_index_frame = ttk.Frame(tab)
        self.vector_index_frame.grid(row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 15))
        row += 1
        
        vi_row = 0
        
        # Embedding 模型
        ttk.Label(self.vector_index_frame, text="  Embedding 模型:").grid(
            row=vi_row, column=0, sticky=tk.W, pady=5
        )
        vi_row += 1
        
        self.embedding_model_var = tk.StringVar(value="paraphrase-multilingual-MiniLM-L12-v2")
        embedding_combo = ttk.Combobox(
            self.vector_index_frame,
            textvariable=self.embedding_model_var,
            values=[
                "paraphrase-multilingual-MiniLM-L12-v2",
                "distiluse-base-multilingual-cased-v2",
                "all-MiniLM-L6-v2"
            ],
            state="readonly",
            width=47
        )
        embedding_combo.grid(row=vi_row, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        vi_row += 1
        
        # Chunk Size
        chunk_frame = ttk.Frame(self.vector_index_frame)
        chunk_frame.grid(row=vi_row, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        vi_row += 1
        
        ttk.Label(chunk_frame, text="  Chunk Size:").pack(side=tk.LEFT)
        self.chunk_size_var = tk.IntVar(value=1000)
        chunk_size_spin = ttk.Spinbox(
            chunk_frame,
            from_=500,
            to=2000,
            increment=100,
            textvariable=self.chunk_size_var,
            width=10
        )
        chunk_size_spin.pack(side=tk.LEFT, padx=(10, 20))
        
        ttk.Label(chunk_frame, text="Overlap:").pack(side=tk.LEFT)
        self.chunk_overlap_var = tk.IntVar(value=200)
        chunk_overlap_spin = ttk.Spinbox(
            chunk_frame,
            from_=0,
            to=500,
            increment=50,
            textvariable=self.chunk_overlap_var,
            width=10
        )
        chunk_overlap_spin.pack(side=tk.LEFT, padx=(10, 0))
        
        # 初始隱藏向量索引選項
        self.vector_index_frame.grid_remove()
        
        # 操作按鈕
        upload_button_frame = ttk.Frame(tab)
        upload_button_frame.grid(row=row, column=0, pady=15)
        
        self.upload_btn = ttk.Button(
            upload_button_frame,
            text="上傳到雲端",
            command=self.start_upload,
            width=15
        )
        self.upload_btn.pack(side=tk.LEFT, padx=5)
        
        upload_clear_btn = ttk.Button(
            upload_button_frame,
            text="取消",
            command=self.clear_upload,
            width=15
        )
        upload_clear_btn.pack(side=tk.LEFT, padx=5)
        row += 1
        
        # 上傳進度
        ttk.Label(tab, text="上傳進度:", font=("Arial", 10, "bold")).grid(
            row=row, column=0, sticky=tk.W, pady=(0, 5)
        )
        row += 1
        
        self.upload_progress_var = tk.IntVar(value=0)
        self.upload_progress_bar = ttk.Progressbar(
            tab,
            variable=self.upload_progress_var,
            maximum=100,
            mode="determinate",
            length=400
        )
        self.upload_progress_bar.grid(row=row, column=0, sticky=(tk.W, tk.E), pady=(0, 5))
        row += 1
        
        self.upload_status_var = tk.StringVar(value="等待上傳...")
        upload_status_label = ttk.Label(tab, textvariable=self.upload_status_var)
        upload_status_label.grid(row=row, column=0, sticky=tk.W)
    
    def create_settings_tab(self):
        """建立設定分頁"""
        tab = ttk.Frame(self.notebook, padding="10")
        self.notebook.add(tab, text="設定")
        
        # 建立可捲動的框架
        canvas = tk.Canvas(tab)
        scrollbar = ttk.Scrollbar(tab, orient="vertical", command=canvas.yview)
        scrollable_frame = ttk.Frame(canvas)
        
        scrollable_frame.bind(
            "<Configure>",
            lambda e: canvas.configure(scrollregion=canvas.bbox("all"))
        )
        
        canvas.create_window((0, 0), window=scrollable_frame, anchor="nw")
        canvas.configure(yscrollcommand=scrollbar.set)
        
        canvas.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")
        
        row = 0
        
        # 服務設定
        ttk.Label(
            scrollable_frame,
            text="服務設定",
            font=("Arial", 12, "bold")
        ).grid(row=row, column=0, columnspan=2, sticky=tk.W, pady=(0, 10))
        row += 1
        
        # OCR URL
        ttk.Label(scrollable_frame, text="dots.ocr URL:").grid(
            row=row, column=0, sticky=tk.W, pady=5, padx=(0, 10)
        )
        self.ocr_url_var = tk.StringVar(
            value=self.config_manager.get("services.ocr_url", "http://localhost:8000")
        )
        ttk.Entry(scrollable_frame, textvariable=self.ocr_url_var, width=50).grid(
            row=row, column=1, sticky=(tk.W, tk.E), pady=5
        )
        row += 1
        
        # Qdrant URL
        ttk.Label(scrollable_frame, text="Qdrant URL:").grid(
            row=row, column=0, sticky=tk.W, pady=5, padx=(0, 10)
        )
        self.qdrant_url_var = tk.StringVar(
            value=self.config_manager.get("services.qdrant_url", "http://localhost:6333")
        )
        ttk.Entry(scrollable_frame, textvariable=self.qdrant_url_var, width=50).grid(
            row=row, column=1, sticky=(tk.W, tk.E), pady=5
        )
        row += 1
        
        # 啟用 Qdrant
        self.enable_qdrant_var = tk.BooleanVar(
            value=self.config_manager.get("services.enable_qdrant", False)
        )
        ttk.Checkbutton(
            scrollable_frame,
            text="啟用 Qdrant 向量索引",
            variable=self.enable_qdrant_var
        ).grid(row=row, column=0, columnspan=2, sticky=tk.W, pady=5)
        row += 1
        
        # 分隔線
        ttk.Separator(scrollable_frame, orient=tk.HORIZONTAL).grid(
            row=row, column=0, columnspan=2, sticky=(tk.W, tk.E), pady=20
        )
        row += 1
        
        # 雲端設定
        ttk.Label(
            scrollable_frame,
            text="雲端設定",
            font=("Arial", 12, "bold")
        ).grid(row=row, column=0, columnspan=2, sticky=tk.W, pady=(0, 10))
        row += 1
        
        # API 端點
        ttk.Label(scrollable_frame, text="API 端點:").grid(
            row=row, column=0, sticky=tk.W, pady=5, padx=(0, 10)
        )
        self.api_endpoint_var = tk.StringVar(
            value=self.config_manager.get("cloud.api_endpoint", "")
        )
        ttk.Entry(scrollable_frame, textvariable=self.api_endpoint_var, width=50).grid(
            row=row, column=1, sticky=(tk.W, tk.E), pady=5
        )
        row += 1
        
        # API 金鑰
        ttk.Label(scrollable_frame, text="API 金鑰:").grid(
            row=row, column=0, sticky=tk.W, pady=5, padx=(0, 10)
        )
        self.api_key_var = tk.StringVar(
            value=self.config_manager.get("cloud.api_key", "")
        )
        api_key_entry = ttk.Entry(
            scrollable_frame,
            textvariable=self.api_key_var,
            show="*",
            width=50
        )
        api_key_entry.grid(row=row, column=1, sticky=(tk.W, tk.E), pady=5)
        row += 1
        
        # 啟用雲端上傳
        self.enable_upload_var = tk.BooleanVar(
            value=self.config_manager.get("cloud.enable_upload", False)
        )
        ttk.Checkbutton(
            scrollable_frame,
            text="啟用雲端上傳功能",
            variable=self.enable_upload_var
        ).grid(row=row, column=0, columnspan=2, sticky=tk.W, pady=5)
        row += 1
        
        # 分隔線
        ttk.Separator(scrollable_frame, orient=tk.HORIZONTAL).grid(
            row=row, column=0, columnspan=2, sticky=(tk.W, tk.E), pady=20
        )
        row += 1
        
        # 日誌設定
        ttk.Label(
            scrollable_frame,
            text="日誌設定",
            font=("Arial", 12, "bold")
        ).grid(row=row, column=0, columnspan=2, sticky=tk.W, pady=(0, 10))
        row += 1
        
        # 保存日誌到檔案
        self.save_log_var = tk.BooleanVar(
            value=self.config_manager.get("logging.save_to_file", True)
        )
        ttk.Checkbutton(
            scrollable_frame,
            text="保存日誌到檔案",
            variable=self.save_log_var
        ).grid(row=row, column=0, columnspan=2, sticky=tk.W, pady=5)
        row += 1
        
        # 顯示除錯訊息
        self.show_debug_var = tk.BooleanVar(
            value=self.config_manager.get("logging.show_debug", False)
        )
        ttk.Checkbutton(
            scrollable_frame,
            text="顯示除錯訊息",
            variable=self.show_debug_var
        ).grid(row=row, column=0, columnspan=2, sticky=tk.W, pady=5)
        row += 1
        
        # 操作按鈕
        button_frame = ttk.Frame(scrollable_frame)
        button_frame.grid(row=row, column=0, columnspan=2, pady=20)
        
        save_settings_btn = ttk.Button(
            button_frame,
            text="儲存設定",
            command=self.save_settings,
            width=15
        )
        save_settings_btn.pack(side=tk.LEFT, padx=5)
        
        reset_settings_btn = ttk.Button(
            button_frame,
            text="重置預設",
            command=self.reset_settings,
            width=15
        )
        reset_settings_btn.pack(side=tk.LEFT, padx=5)
    
    def create_log_area(self, parent):
        """建立日誌顯示區域"""
        log_frame = ttk.LabelFrame(parent, text="日誌輸出", padding="5")
        log_frame.grid(row=1, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        log_frame.columnconfigure(0, weight=1)
        log_frame.rowconfigure(0, weight=1)
        
        # 建立可捲動的文字區域
        self.log_text = scrolledtext.ScrolledText(
            log_frame,
            height=10,
            wrap=tk.WORD,
            state=tk.DISABLED,
            font=("Consolas", 9)
        )
        self.log_text.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        # 設定標籤顏色
        self.log_text.tag_config("INFO", foreground="black")
        self.log_text.tag_config("WARNING", foreground="orange")
        self.log_text.tag_config("ERROR", foreground="red")
        self.log_text.tag_config("DEBUG", foreground="gray")
    
    def append_log(self, level: str, message: str):
        """添加日誌訊息到 GUI"""
        import datetime
        timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        log_line = f"[{timestamp}] [{level}] {message}\n"
        
        self.log_text.config(state=tk.NORMAL)
        self.log_text.insert(tk.END, log_line, level)
        self.log_text.see(tk.END)
        self.log_text.config(state=tk.DISABLED)
    
    # 繼續下一部分...
    def on_service_status_change(self, service_name: str, status: ServiceStatus):
        """服務狀態變更回調"""
        if service_name in self.service_widgets:
            label = self.service_widgets[service_name]["status_label"]
            
            if status == ServiceStatus.ONLINE:
                label.config(text="● 正常", foreground="green")
                self.logger.info(f"{service_name} 服務正常")
            elif status == ServiceStatus.OFFLINE:
                label.config(text="● 離線", foreground="red")
                self.logger.warning(f"{service_name} 服務離線")
            elif status == ServiceStatus.CHECKING:
                label.config(text="● 檢查中", foreground="orange")
            else:
                label.config(text="● 未知", foreground="gray")
    
    def check_service(self, service_name: str):
        """檢查單一服務"""
        self.logger.info(f"檢查 {service_name} 服務...")
        status = self.service_checker.check_service_sync(service_name)
        
        if status == ServiceStatus.ONLINE:
            messagebox.showinfo("服務檢查", f"{service_name} 服務正常")
        else:
            messagebox.showwarning("服務檢查", f"{service_name} 服務離線")
    
    def browse_file(self):
        """瀏覽選擇檔案"""
        filename = filedialog.askopenfilename(
            title="選擇檔案",
            filetypes=[
                ("PDF 檔案", "*.pdf"),
                ("圖片檔案", "*.png *.jpg *.jpeg *.tiff *.bmp"),
                ("所有檔案", "*.*")
            ]
        )
        
        if filename:
            self.file_path_var.set(filename)
            self.logger.info(f"已選擇檔案: {filename}")
    
    def browse_output_dir(self):
        """瀏覽選擇輸出目錄"""
        dirname = filedialog.askdirectory(
            title="選擇輸出目錄",
            initialdir=self.output_dir_var.get()
        )
        
        if dirname:
            self.output_dir_var.set(dirname)
            self.file_manager.output_dir = Path(dirname)
            self.logger.info(f"輸出目錄已變更: {dirname}")
    
    def browse_upload_file(self):
        """瀏覽選擇要上傳的檔案"""
        filename = filedialog.askopenfilename(
            title="選擇要上傳的檔案",
            initialdir=self.file_manager.output_dir,
            filetypes=[
                ("Markdown 檔案", "*.md"),
                ("文字檔案", "*.txt"),
                ("JSON 檔案", "*.json"),
                ("所有檔案", "*.*")
            ]
        )
        
        if filename:
            self.upload_file_var.set(filename)
            self.logger.info(f"已選擇上傳檔案: {filename}")
            
            # 嘗試載入元數據並自動填入
            metadata = self.file_manager.load_metadata(filename)
            if metadata:
                self.upload_title_var.set(metadata.get("extractedTitle", ""))
                self.logger.info("已自動載入檔案元數據")
    
    def clear_processing(self):
        """清除處理表單"""
        self.file_path_var.set("")
        self.progress_var.set(0)
        self.progress_label_var.set("等待處理...")
        self.logger.info("已清除處理表單")
    
    def toggle_vector_index_options(self):
        """切換向量索引選項的顯示/隱藏"""
        if self.enable_vector_index_var.get():
            self.vector_index_frame.grid()
            self.logger.info("已啟用向量索引功能")
        else:
            self.vector_index_frame.grid_remove()
            self.logger.info("已關閉向量索引功能")
    
    def clear_upload(self):
        """清除上傳表單"""
        self.upload_file_var.set("")
        self.upload_title_var.set("")
        self.upload_category_var.set("")
        self.upload_subject_var.set("")
        self.enable_vector_index_var.set(False)
        self.vector_index_frame.grid_remove()
        self.upload_progress_var.set(0)
        self.upload_status_var.set("等待上傳...")
        self.logger.info("已清除上傳表單")
    
    def save_settings(self):
        """儲存設定"""
        try:
            # 更新設定
            self.config_manager.set("services.ocr_url", self.ocr_url_var.get())
            self.config_manager.set("services.qdrant_url", self.qdrant_url_var.get())
            self.config_manager.set("services.enable_qdrant", self.enable_qdrant_var.get())
            
            self.config_manager.set("cloud.api_endpoint", self.api_endpoint_var.get())
            self.config_manager.set("cloud.api_key", self.api_key_var.get())
            self.config_manager.set("cloud.enable_upload", self.enable_upload_var.get())
            
            self.config_manager.set("logging.save_to_file", self.save_log_var.get())
            self.config_manager.set("logging.show_debug", self.show_debug_var.get())
            
            # 保存到檔案
            if self.config_manager.save_config():
                self.logger.success("設定已儲存")
                messagebox.showinfo("設定", "設定已成功儲存\n部分設定需要重啟應用程式才能生效")
            else:
                self.logger.error("儲存設定失敗")
                messagebox.showerror("錯誤", "儲存設定失敗")
        
        except Exception as e:
            self.logger.error(f"儲存設定時發生錯誤: {e}")
            messagebox.showerror("錯誤", f"儲存設定時發生錯誤: {e}")
    
    def reset_settings(self):
        """重置為預設設定"""
        if messagebox.askyesno("確認", "確定要重置為預設設定嗎？"):
            self.config_manager.reset_to_default()
            self.logger.info("設定已重置為預設值")
            messagebox.showinfo("設定", "設定已重置為預設值\n請重啟應用程式")
    
    def start_processing(self):
        """開始處理檔案"""
        # 驗證輸入
        file_path = self.file_path_var.get()
        if not file_path:
            messagebox.showwarning("警告", "請先選擇要處理的檔案")
            return
        
        # 檢查選擇的格式
        selected_formats = [
            fmt for fmt, var in self.format_vars.items() if var.get()
        ]
        
        if not selected_formats:
            messagebox.showwarning("警告", "請至少選擇一種輸出格式")
            return
        
        # 在新執行緒中處理
        self.process_btn.config(state=tk.DISABLED)
        self.logger.info(f"開始處理檔案: {file_path}")
        
        thread = threading.Thread(
            target=self._process_file_thread,
            args=(file_path, selected_formats),
            daemon=True
        )
        thread.start()
    
    def _process_file_thread(self, file_path: str, selected_formats: list):
        """處理檔案的執行緒函數"""
        try:
            # 轉換格式列表
            format_enums = [OCRFormat(fmt) for fmt in selected_formats]
            
            # 處理檔案
            result = self.ocr_processor.process_file(
                file_path=file_path,
                output_formats=format_enums,
                progress_callback=self._update_progress
            )
            
            if result["success"]:
                # 保存結果
                self._save_processing_results(file_path, result)
            else:
                self.logger.error(f"處理失敗: {result.get('error', '未知錯誤')}")
                self.root.after(
                    0,
                    lambda: messagebox.showerror("錯誤", f"處理失敗:\n{result.get('error', '未知錯誤')}")
                )
        
        except Exception as e:
            self.logger.error(f"處理過程發生錯誤: {e}")
            self.root.after(
                0,
                lambda: messagebox.showerror("錯誤", f"處理過程發生錯誤:\n{e}")
            )
        
        finally:
            self.root.after(0, lambda: self.process_btn.config(state=tk.NORMAL))
    
    def _update_progress(self, message: str, percentage: int):
        """更新進度"""
        self.root.after(0, lambda: self.progress_var.set(percentage))
        self.root.after(0, lambda: self.progress_label_var.set(message))
        self.logger.info(f"[{percentage}%] {message}")
    
    def _save_processing_results(self, original_file: str, result: Dict):
        """保存處理結果"""
        try:
            results = result["results"]
            metadata = result["metadata"]
            
            # 生成檔案名稱
            content_for_naming = results.get("markdown") or results.get("text") or ""
            filename = self.file_manager.generate_filename(
                content=content_for_naming,
                original_name=Path(original_file).name,
                auto_naming=self.auto_naming_var.get()
            )
            
            # 保存每種格式
            saved_files = {}
            for format_name, content in results.items():
                file_path = self.file_manager.save_file(
                    content=content,
                    filename=filename,
                    format=format_name,
                    metadata=metadata if self.save_metadata_var.get() else None
                )
                saved_files[format_name] = file_path
                self.logger.success(f"已保存 {format_name} 格式: {file_path}")
            
            # 顯示完成訊息
            self.root.after(
                0,
                lambda: messagebox.showinfo(
                    "處理完成",
                    f"檔案處理完成！\n\n已保存 {len(saved_files)} 個檔案到:\n{self.file_manager.output_dir}"
                )
            )
        
        except Exception as e:
            self.logger.error(f"保存結果時發生錯誤: {e}")
            self.root.after(
                0,
                lambda: messagebox.showerror("錯誤", f"保存結果時發生錯誤:\n{e}")
            )
    
    def start_upload(self):
        """開始上傳到雲端"""
        # 驗證輸入
        upload_file = self.upload_file_var.get()
        if not upload_file:
            messagebox.showwarning("警告", "請先選擇要上傳的檔案")
            return
        
        title = self.upload_title_var.get()
        if not title:
            messagebox.showwarning("警告", "請輸入標題")
            return
        
        category = self.upload_category_var.get()
        if not category:
            messagebox.showwarning("警告", "請選擇分類")
            return
        
        # 在新執行緒中上傳
        self.upload_btn.config(state=tk.DISABLED)
        self.logger.info(f"開始上傳檔案: {upload_file}")
        
        thread = threading.Thread(
            target=self._upload_file_thread,
            args=(upload_file, title, category),
            daemon=True
        )
        thread.start()
    
    def _upload_file_thread(self, file_path: str, title: str, category: str):
        """上傳檔案的執行緒函數"""
        try:
            # 讀取檔案內容
            with open(file_path, "r", encoding="utf-8") as f:
                content = f.read()
            
            # 載入元數據
            metadata = self.file_manager.load_metadata(file_path) or {}
            
            # 準備上傳資料
            upload_data = {
                "title": title,
                "type": self.upload_type_var.get(),
                "category": category,
                "subject": self.upload_subject_var.get(),
                "fileName": Path(file_path).name,
                "extractedContent": content,
                "pageCount": metadata.get("estimatedPageCount", 1),
                "uploadMetadata": {
                    "ocrEngine": metadata.get("ocrEngine", "dots.ocr"),
                    "ocrFormat": Path(file_path).suffix[1:],  # 移除點號
                    "processingTime": metadata.get("processingTime", 0),
                    "originalFilePath": metadata.get("filePath", "")
                }
            }
            
            # 如果啟用向量索引，先建立索引
            vector_index_result = None
            if self.enable_vector_index_var.get():
                if not self.vector_indexer:
                    self.logger.error("向量索引器未初始化，請在設定中配置 OpenAI API Key")
                    self.root.after(
                        0,
                        lambda: messagebox.showerror("錯誤", "向量索引器未初始化\n請在「設定」分頁中配置 OpenAI API Key")
                    )
                    return
                
                self._update_upload_progress("正在建立向量索引...", 10)
                
                # 更新 embedding 模型
                embedding_model = self.embedding_model_var.get()
                self.vector_indexer.embedding_service.model = embedding_model
                
                # 建立向量索引
                vector_index_result = self.vector_indexer.create_index(
                    text=content,
                    source_file=file_path,
                    chunk_size=self.chunk_size_var.get(),
                    chunk_overlap=self.chunk_overlap_var.get(),
                    progress_callback=lambda msg, pct: self._update_upload_progress(
                        f"向量索引: {msg}", 10 + int(pct * 0.4)
                    )
                )
                
                if not vector_index_result.get("success"):
                    error_msg = vector_index_result.get("error", "未知錯誤")
                    self.logger.error(f"建立向量索引失敗: {error_msg}")
                    self.root.after(
                        0,
                        lambda: messagebox.showerror("錯誤", f"建立向量索引失敗:\n{error_msg}")
                    )
                    return
                
                self.logger.success(f"向量索引建立完成，共 {vector_index_result.get('total_chunks')} 個 chunks")
                self._update_upload_progress("向量索引建立完成", 50)
            
            # 上傳
            self._update_upload_progress("正在上傳到雲端...", 60)
            
            if vector_index_result:
                # 上傳包含向量索引的資料
                result = self.cloud_uploader.upload_with_vector_index(
                    data=upload_data,
                    vector_index=vector_index_result,
                    progress_callback=lambda msg, pct: self._update_upload_progress(
                        msg, 60 + int(pct * 0.4)
                    )
                )
            else:
                # 上傳不含向量索引的資料
                result = self.cloud_uploader.upload_knowledge(
                    data=upload_data,
                    progress_callback=lambda msg, pct: self._update_upload_progress(
                        msg, 60 + int(pct * 0.4)
                    )
                )
            
            if result["success"]:
                self.logger.success(f"上傳成功，PDF ID: {result.get('pdfId')}")
                self.root.after(
                    0,
                    lambda: messagebox.showinfo(
                        "上傳完成",
                        f"檔案已成功上傳到雲端！\n\nPDF ID: {result.get('pdfId')}"
                    )
                )
            else:
                self.logger.error(f"上傳失敗: {result.get('error', '未知錯誤')}")
                self.root.after(
                    0,
                    lambda: messagebox.showerror("錯誤", f"上傳失敗:\n{result.get('error', '未知錯誤')}")
                )
        
        except Exception as e:
            self.logger.error(f"上傳過程發生錯誤: {e}")
            self.root.after(
                0,
                lambda: messagebox.showerror("錯誤", f"上傳過程發生錯誤:\n{e}")
            )
        
        finally:
            self.root.after(0, lambda: self.upload_btn.config(state=tk.NORMAL))
    
    def _update_upload_progress(self, message: str, percentage: int):
        """更新上傳進度"""
        self.root.after(0, lambda: self.upload_progress_var.set(percentage))
        self.root.after(0, lambda: self.upload_status_var.set(message))
        self.logger.info(f"[上傳 {percentage}%] {message}")
    
    # ========== 批次處理相關方法 ==========
    
    def select_batch_files(self):
        """選擇多個 PDF 檔案"""
        file_paths = filedialog.askopenfilenames(
            title="選擇 PDF 檔案",
            filetypes=[("PDF 檔案", "*.pdf"), ("所有檔案", "*.*")]
        )
        
        if file_paths:
            self.batch_processor.add_files(list(file_paths))
            self.update_batch_file_list()
            self.logger.info(f"已添加 {len(file_paths)} 個檔案到批次處理清單")
    
    def clear_batch_files(self):
        """清空檔案清單"""
        if self.batch_processor.is_processing():
            messagebox.showwarning("警告", "正在處理中，無法清空清單")
            return
        
        self.batch_processor.clear_files()
        self.update_batch_file_list()
        self.logger.info("已清空批次處理清單")
    
    def update_batch_file_list(self):
        """更新檔案清單顯示"""
        # 清空現有項目
        for item in self.batch_tree.get_children():
            self.batch_tree.delete(item)
        
        # 添加檔案
        for index, file in enumerate(self.batch_processor.files):
            status_text = self.get_status_text(file.status)
            progress_text = f"{file.progress:.0f}%" if file.progress > 0 else "-"
            pages_text = str(file.page_count) if file.page_count > 0 else "-"
            
            self.batch_tree.insert(
                "",
                "end",
                text=str(index + 1),
                values=(status_text, file.file_name, pages_text, progress_text)
            )
        
        # 更新統計
        self.update_batch_stats()
    
    def get_status_text(self, status: FileStatus) -> str:
        """取得狀態文字"""
        status_map = {
            FileStatus.PENDING: "等待",
            FileStatus.PROCESSING_OCR: "OCR 中",
            FileStatus.PROCESSING_INDEX: "索引中",
            FileStatus.UPLOADING: "上傳中",
            FileStatus.COMPLETED: "✓ 完成",
            FileStatus.FAILED: "✗ 失敗",
            FileStatus.SKIPPED: "跳過"
        }
        return status_map.get(status, "未知")
    
    def update_batch_stats(self):
        """更新統計資訊"""
        stats = self.batch_processor.get_stats()
        
        stats_text = (
            f"總計: {stats.total_files} 份  |  "
            f"完成: {stats.completed_files}  |  "
            f"處理中: {stats.processing_files}  |  "
            f"失敗: {stats.failed_files}  |  "
            f"等待: {stats.pending_files}"
        )
        
        if stats.total_pages > 0:
            stats_text += f"  |  總頁數: {stats.total_pages}"
        
        self.batch_stats_var.set(stats_text)
    
    def start_batch_processing(self):
        """開始批次處理"""
        if len(self.batch_processor.files) == 0:
            messagebox.showwarning("警告", "請先選擇要處理的檔案")
            return
        
        # 設定批次處理參數
        # 收集匯出格式
        export_formats = []
        if self.batch_export_markdown_var.get():
            export_formats.append("markdown")
        if self.batch_export_latex_var.get():
            export_formats.append("latex")
        if self.batch_export_word_var.get():
            export_formats.append("word")
        if self.batch_export_text_var.get():
            export_formats.append("text")
        
        config = BatchConfig(
            output_format=self.batch_format_var.get(),
            enable_vector_index=self.batch_vector_index_var.get(),
            enable_cloud_upload=self.batch_cloud_upload_var.get(),
            auto_extract_title=self.batch_auto_title_var.get(),
            upload_type="knowledge",
            category=self.batch_category_var.get(),
            source=self.batch_source_var.get(),
            subject=self.batch_subject_var.get(),
            save_json_intermediate=self.batch_save_json_var.get(),  # 新增
            export_additional_formats=export_formats  # 新增
        )
        
        self.batch_processor.set_config(config)
        
        # 設定回調
        self.batch_processor.set_status_callback(self.on_batch_file_status_change)
        self.batch_processor.set_complete_callback(self.on_batch_processing_complete)
        
        # 更新按鈕狀態
        self.batch_start_btn.config(state=tk.DISABLED)
        self.batch_pause_btn.config(state=tk.NORMAL)
        self.batch_stop_btn.config(state=tk.NORMAL)
        
        # 開始處理
        self.batch_processor.start_processing()
        self.logger.info("開始批次處理...")
    
    def pause_batch_processing(self):
        """暫停批次處理"""
        if self.batch_processor.is_paused():
            self.batch_processor.resume_processing()
            self.batch_pause_btn.config(text="暫停")
            self.logger.info("繼續批次處理")
        else:
            self.batch_processor.pause_processing()
            self.batch_pause_btn.config(text="繼續")
            self.logger.info("已暫停批次處理")
    
    def stop_batch_processing(self):
        """停止批次處理"""
        if messagebox.askyesno("確認", "確定要停止批次處理？"):
            self.batch_processor.stop_processing()
            self.logger.info("已停止批次處理")
    
    def on_batch_file_status_change(self, file, stats):
        """檔案狀態變更回調"""
        # 在主執行緒中更新 GUI
        self.root.after(0, lambda: self._update_batch_file_status(file, stats))
    
    def _update_batch_file_status(self, file, stats):
        """更新檔案狀態（在主執行緒中）"""
        # 更新檔案清單
        self.update_batch_file_list()
        
        # 更新進度
        if stats.total_files > 0:
            overall_progress = (stats.completed_files / stats.total_files) * 100
            self.batch_progress_var.set(overall_progress)
        
        # 更新狀態文字
        status_text = f"正在處理: {file.file_name} ({file.progress:.0f}%)"
        self.batch_progress_label_var.set(status_text)
        
        # 記錄日誌
        if file.status == FileStatus.COMPLETED:
            self.logger.info(f"✓ 完成: {file.file_name}")
        elif file.status == FileStatus.FAILED:
            self.logger.error(f"✗ 失敗: {file.file_name} - {file.error_message}")
    
    def on_batch_processing_complete(self, stats):
        """批次處理完成回調"""
        # 在主執行緒中更新 GUI
        self.root.after(0, lambda: self._on_batch_processing_complete(stats))
    
    def _on_batch_processing_complete(self, stats):
        """批次處理完成（在主執行緒中）"""
        # 更新按鈕狀態
        self.batch_start_btn.config(state=tk.NORMAL)
        self.batch_pause_btn.config(state=tk.DISABLED, text="暫停")
        self.batch_stop_btn.config(state=tk.DISABLED)
        
        # 更新進度
        self.batch_progress_var.set(100)
        self.batch_progress_label_var.set("批次處理完成")
        
        # 顯示結果
        result_msg = (
            f"批次處理完成！\n\n"
            f"總計: {stats.total_files} 份\n"
            f"完成: {stats.completed_files} 份\n"
            f"失敗: {stats.failed_files} 份\n"
            f"總頁數: {stats.total_pages} 頁"
        )
        
        if stats.total_duration > 0:
            result_msg += f"\n總耗時: {stats.total_duration:.1f} 秒"
        
        messagebox.showinfo("完成", result_msg)
        self.logger.info("批次處理完成")
    
    def on_closing(self):
        """視窗關閉事件"""
        self.logger.info("正在關閉應用程式...")
        
        # 停止服務監控
        self.service_checker.stop_monitoring()
        
        # 關閉日誌系統
        self.logger.shutdown()
        
        # 銷毀視窗
        self.root.destroy()


def main():
    """主程式入口"""
    root = tk.Tk()
    app = AITutorGUI(root)
    root.protocol("WM_DELETE_WINDOW", app.on_closing)
    root.mainloop()


if __name__ == "__main__":
    main()
