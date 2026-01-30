"""
日誌系統模組
支援 GUI 顯示和檔案保存
"""

import logging
import os
from datetime import datetime
from typing import Callable, Optional
from pathlib import Path
import queue
import threading


class Logger:
    """日誌管理器，支援 GUI 顯示和檔案保存"""
    
    def __init__(
        self,
        log_dir: str = "logs",
        gui_callback: Optional[Callable[[str, str], None]] = None,
        save_to_file: bool = True,
        show_debug: bool = False
    ):
        """
        初始化日誌系統
        
        Args:
            log_dir: 日誌檔案目錄
            gui_callback: GUI 回調函數，接收 (level, message)
            save_to_file: 是否保存到檔案
            show_debug: 是否顯示 DEBUG 級別訊息
        """
        self.log_dir = Path(log_dir)
        self.gui_callback = gui_callback
        self.save_to_file = save_to_file
        self.show_debug = show_debug
        
        # 建立日誌目錄
        if self.save_to_file:
            self.log_dir.mkdir(parents=True, exist_ok=True)
        
        # 設定日誌檔案名稱（按日期）
        self.log_file = None
        if self.save_to_file:
            today = datetime.now().strftime("%Y-%m-%d")
            self.log_file = self.log_dir / f"ai_tutor_gui_{today}.log"
        
        # 建立 Python logging 實例
        self.logger = logging.getLogger("AITutorGUI")
        self.logger.setLevel(logging.DEBUG if show_debug else logging.INFO)
        
        # 清除現有 handlers
        self.logger.handlers.clear()
        
        # 添加檔案 handler
        if self.save_to_file and self.log_file:
            file_handler = logging.FileHandler(
                self.log_file,
                encoding="utf-8"
            )
            file_handler.setLevel(logging.DEBUG)
            file_formatter = logging.Formatter(
                "[%(asctime)s] [%(levelname)s] %(message)s",
                datefmt="%Y-%m-%d %H:%M:%S"
            )
            file_handler.setFormatter(file_formatter)
            self.logger.addHandler(file_handler)
        
        # 日誌佇列（用於非阻塞式 GUI 更新）
        self.log_queue = queue.Queue()
        self.queue_thread = None
        self.running = False
        
        # 啟動佇列處理執行緒
        if self.gui_callback:
            self._start_queue_processor()
    
    def _start_queue_processor(self):
        """啟動日誌佇列處理執行緒"""
        self.running = True
        self.queue_thread = threading.Thread(
            target=self._process_queue,
            daemon=True
        )
        self.queue_thread.start()
    
    def _process_queue(self):
        """處理日誌佇列"""
        while self.running:
            try:
                level, message = self.log_queue.get(timeout=0.1)
                if self.gui_callback:
                    self.gui_callback(level, message)
            except queue.Empty:
                continue
            except Exception as e:
                print(f"日誌佇列處理錯誤: {e}")
    
    def _log(self, level: str, message: str):
        """
        內部日誌方法
        
        Args:
            level: 日誌級別 (DEBUG, INFO, WARNING, ERROR)
            message: 日誌訊息
        """
        # 記錄到 Python logging
        log_method = getattr(self.logger, level.lower())
        log_method(message)
        
        # 添加到 GUI 佇列
        if self.gui_callback:
            self.log_queue.put((level, message))
    
    def debug(self, message: str):
        """記錄 DEBUG 級別訊息"""
        if self.show_debug:
            self._log("DEBUG", message)
    
    def info(self, message: str):
        """記錄 INFO 級別訊息"""
        self._log("INFO", message)
    
    def warning(self, message: str):
        """記錄 WARNING 級別訊息"""
        self._log("WARNING", message)
    
    def error(self, message: str):
        """記錄 ERROR 級別訊息"""
        self._log("ERROR", message)
    
    def success(self, message: str):
        """記錄成功訊息（使用 INFO 級別）"""
        self._log("INFO", f"✓ {message}")
    
    def shutdown(self):
        """關閉日誌系統"""
        self.running = False
        if self.queue_thread:
            self.queue_thread.join(timeout=1.0)
        
        # 關閉所有 handlers
        for handler in self.logger.handlers:
            handler.close()
        
        self.logger.handlers.clear()


class LoggerContext:
    """日誌上下文管理器，用於臨時修改日誌設定"""
    
    def __init__(self, logger: Logger, show_debug: bool = None):
        self.logger = logger
        self.original_show_debug = logger.show_debug
        self.show_debug = show_debug
    
    def __enter__(self):
        if self.show_debug is not None:
            self.logger.show_debug = self.show_debug
        return self.logger
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        self.logger.show_debug = self.original_show_debug


# 測試程式碼
if __name__ == "__main__":
    def test_gui_callback(level: str, message: str):
        print(f"[GUI] [{level}] {message}")
    
    # 建立日誌實例
    logger = Logger(
        log_dir="logs",
        gui_callback=test_gui_callback,
        save_to_file=True,
        show_debug=True
    )
    
    # 測試各種日誌級別
    logger.debug("這是一條 DEBUG 訊息")
    logger.info("這是一條 INFO 訊息")
    logger.warning("這是一條 WARNING 訊息")
    logger.error("這是一條 ERROR 訊息")
    logger.success("操作成功完成")
    
    # 等待佇列處理完成
    import time
    time.sleep(1)
    
    # 關閉日誌系統
    logger.shutdown()
    print("日誌測試完成")
