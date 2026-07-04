#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
JSON 批次轉換工具
獨立工具，用於將 output/ 目錄中的 JSON 檔案批次轉換為其他格式
"""

import os
import json
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from pathlib import Path
from typing import List, Dict
import threading

# 導入格式轉換器
from modules.format_converter import FormatConverter


class JSONBatchConverter:
    """JSON 批次轉換工具"""
    
    def __init__(self, root):
        self.root = root
        self.root.title("JSON 批次轉換工具")
        self.root.geometry("800x600")
        
        # 初始化格式轉換器
        self.converter = FormatConverter()
        
        # JSON 檔案列表
        self.json_files: List[Path] = []
        
        # 建立 GUI
        self._create_gui()
        
    def _create_gui(self):
        """建立 GUI 界面"""
        # 主框架
        main_frame = ttk.Frame(self.root, padding="10")
        main_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        # 標題
        title_label = ttk.Label(main_frame, text="JSON 批次轉換工具", font=("Arial", 16, "bold"))
        title_label.grid(row=0, column=0, columnspan=3, pady=10)
        
        # 輸入目錄選擇
        ttk.Label(main_frame, text="JSON 檔案目錄:").grid(row=1, column=0, sticky=tk.W, pady=5)
        self.input_dir_var = tk.StringVar(value="output")
        ttk.Entry(main_frame, textvariable=self.input_dir_var, width=50).grid(row=1, column=1, sticky=(tk.W, tk.E), pady=5)
        ttk.Button(main_frame, text="瀏覽", command=self._browse_input_dir).grid(row=1, column=2, padx=5, pady=5)
        
        # 輸出目錄選擇
        ttk.Label(main_frame, text="輸出目錄:").grid(row=2, column=0, sticky=tk.W, pady=5)
        self.output_dir_var = tk.StringVar(value="output/exports")
        ttk.Entry(main_frame, textvariable=self.output_dir_var, width=50).grid(row=2, column=1, sticky=(tk.W, tk.E), pady=5)
        ttk.Button(main_frame, text="瀏覽", command=self._browse_output_dir).grid(row=2, column=2, padx=5, pady=5)
        
        # 格式選擇
        format_frame = ttk.LabelFrame(main_frame, text="選擇輸出格式", padding="10")
        format_frame.grid(row=3, column=0, columnspan=3, sticky=(tk.W, tk.E), pady=10)
        
        self.format_vars = {
            "markdown": tk.BooleanVar(value=True),
            "latex": tk.BooleanVar(value=True),
            "word": tk.BooleanVar(value=True),
            "text": tk.BooleanVar(value=False)
        }
        
        ttk.Checkbutton(format_frame, text="Markdown (.md)", variable=self.format_vars["markdown"]).grid(row=0, column=0, sticky=tk.W, padx=5)
        ttk.Checkbutton(format_frame, text="LaTeX (.tex)", variable=self.format_vars["latex"]).grid(row=0, column=1, sticky=tk.W, padx=5)
        ttk.Checkbutton(format_frame, text="Word (.docx)", variable=self.format_vars["word"]).grid(row=0, column=2, sticky=tk.W, padx=5)
        ttk.Checkbutton(format_frame, text="Text (.txt)", variable=self.format_vars["text"]).grid(row=0, column=3, sticky=tk.W, padx=5)
        
        # 掃描按鈕
        ttk.Button(main_frame, text="掃描 JSON 檔案", command=self._scan_json_files).grid(row=4, column=0, columnspan=3, pady=10)
        
        # 檔案列表
        list_frame = ttk.LabelFrame(main_frame, text="JSON 檔案列表", padding="10")
        list_frame.grid(row=5, column=0, columnspan=3, sticky=(tk.W, tk.E, tk.N, tk.S), pady=10)
        
        # 建立 Treeview
        self.tree = ttk.Treeview(list_frame, columns=("檔名", "大小", "狀態"), show="headings", height=10)
        self.tree.heading("檔名", text="檔名")
        self.tree.heading("大小", text="大小")
        self.tree.heading("狀態", text="狀態")
        self.tree.column("檔名", width=400)
        self.tree.column("大小", width=100)
        self.tree.column("狀態", width=150)
        self.tree.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        # 捲軸
        scrollbar = ttk.Scrollbar(list_frame, orient=tk.VERTICAL, command=self.tree.yview)
        scrollbar.grid(row=0, column=1, sticky=(tk.N, tk.S))
        self.tree.configure(yscrollcommand=scrollbar.set)
        
        # 進度條
        self.progress_var = tk.DoubleVar()
        self.progress_bar = ttk.Progressbar(main_frame, variable=self.progress_var, maximum=100)
        self.progress_bar.grid(row=6, column=0, columnspan=3, sticky=(tk.W, tk.E), pady=10)
        
        # 狀態標籤
        self.status_label = ttk.Label(main_frame, text="就緒", foreground="green")
        self.status_label.grid(row=7, column=0, columnspan=3, pady=5)
        
        # 開始轉換按鈕
        self.convert_button = ttk.Button(main_frame, text="開始批次轉換", command=self._start_conversion)
        self.convert_button.grid(row=8, column=0, columnspan=3, pady=10)
        
        # 設定權重
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)
        main_frame.columnconfigure(1, weight=1)
        main_frame.rowconfigure(5, weight=1)
        list_frame.columnconfigure(0, weight=1)
        list_frame.rowconfigure(0, weight=1)
        
    def _browse_input_dir(self):
        """瀏覽輸入目錄"""
        directory = filedialog.askdirectory(title="選擇 JSON 檔案目錄")
        if directory:
            self.input_dir_var.set(directory)
            
    def _browse_output_dir(self):
        """瀏覽輸出目錄"""
        directory = filedialog.askdirectory(title="選擇輸出目錄")
        if directory:
            self.output_dir_var.set(directory)
            
    def _scan_json_files(self):
        """掃描 JSON 檔案"""
        input_dir = Path(self.input_dir_var.get())
        
        if not input_dir.exists():
            messagebox.showerror("錯誤", f"目錄不存在: {input_dir}")
            return
            
        # 清空列表
        for item in self.tree.get_children():
            self.tree.delete(item)
            
        # 掃描 JSON 檔案（排除 .meta.json）
        all_json_files = list(input_dir.glob("*.json"))
        self.json_files = [f for f in all_json_files if not f.name.endswith(".meta.json")]
        
        if not self.json_files:
            messagebox.showinfo("提示", f"在 {input_dir} 中沒有找到 JSON 檔案")
            return
            
        # 添加到列表
        for json_file in self.json_files:
            size = json_file.stat().st_size
            size_str = self._format_size(size)
            self.tree.insert("", tk.END, values=(json_file.name, size_str, "等待中"))
            
        self.status_label.config(text=f"找到 {len(self.json_files)} 個 JSON 檔案", foreground="blue")
        
    def _format_size(self, size: int) -> str:
        """格式化檔案大小"""
        for unit in ['B', 'KB', 'MB', 'GB']:
            if size < 1024.0:
                return f"{size:.1f} {unit}"
            size /= 1024.0
        return f"{size:.1f} TB"
        
    def _start_conversion(self):
        """開始批次轉換"""
        if not self.json_files:
            messagebox.showwarning("警告", "請先掃描 JSON 檔案")
            return
            
        # 檢查是否至少選擇了一種格式
        selected_formats = [fmt for fmt, var in self.format_vars.items() if var.get()]
        if not selected_formats:
            messagebox.showwarning("警告", "請至少選擇一種輸出格式")
            return
            
        # 建立輸出目錄
        output_dir = Path(self.output_dir_var.get())
        output_dir.mkdir(parents=True, exist_ok=True)
        
        # 在新執行緒中執行轉換
        self.convert_button.config(state=tk.DISABLED)
        thread = threading.Thread(target=self._do_conversion, args=(selected_formats, output_dir))
        thread.daemon = True
        thread.start()
        
    def _do_conversion(self, selected_formats: List[str], output_dir: Path):
        """執行轉換（在背景執行緒中）"""
        total_files = len(self.json_files)
        
        for i, json_file in enumerate(self.json_files):
            # 更新狀態
            self._update_tree_item(json_file.name, "處理中")
            self.status_label.config(text=f"正在處理: {json_file.name}", foreground="blue")
            
            try:
                # 轉換為各種格式
                for fmt in selected_formats:
                    output_file = output_dir / f"{json_file.stem}_from_json.{self._get_extension(fmt)}"
                    
                    if fmt == "markdown":
                        self.converter.convert_to_markdown(str(json_file), str(output_file))
                    elif fmt == "latex":
                        self.converter.convert_to_latex(str(json_file), str(output_file))
                    elif fmt == "word":
                        self.converter.convert_to_word(str(json_file), str(output_file))
                    elif fmt == "text":
                        self.converter.convert_to_text(str(json_file), str(output_file))
                        
                # 更新狀態
                self._update_tree_item(json_file.name, "完成")
                
            except Exception as e:
                self._update_tree_item(json_file.name, f"失敗: {str(e)}")
                print(f"[ERROR] 轉換失敗 {json_file.name}: {e}")
                
            # 更新進度
            progress = (i + 1) / total_files * 100
            self.progress_var.set(progress)
            
        # 完成
        self.status_label.config(text=f"完成！已轉換 {total_files} 個檔案", foreground="green")
        self.convert_button.config(state=tk.NORMAL)
        messagebox.showinfo("完成", f"已成功轉換 {total_files} 個 JSON 檔案")
        
    def _update_tree_item(self, filename: str, status: str):
        """更新 Treeview 項目狀態"""
        for item in self.tree.get_children():
            if self.tree.item(item)["values"][0] == filename:
                values = list(self.tree.item(item)["values"])
                values[2] = status
                self.tree.item(item, values=values)
                break
                
    def _get_extension(self, fmt: str) -> str:
        """取得檔案副檔名"""
        extensions = {
            "markdown": "md",
            "latex": "tex",
            "word": "docx",
            "text": "txt"
        }
        return extensions.get(fmt, "txt")


def main():
    """主程式"""
    root = tk.Tk()
    app = JSONBatchConverter(root)
    root.mainloop()


if __name__ == "__main__":
    main()
