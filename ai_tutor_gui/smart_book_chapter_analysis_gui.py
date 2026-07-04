"""
Smart Books chapter/page analysis GUI.

This wraps analyze_full_pdf.py in page mode and then exports a Manus
smart_book_package.json.
"""

import subprocess
import sys
import threading
import time
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, scrolledtext, ttk

from PyPDF2 import PdfReader


APP_DIR = Path(__file__).resolve().parent
DEFAULT_OUTPUT_DIR = APP_DIR / "full_pdf_analysis_outputs"


class SmartBookChapterAnalysisGui:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Smart Books 章節/頁數分析工具")
        self.root.geometry("1120x720")
        self.root.minsize(980, 620)

        self.pdf_var = tk.StringVar()
        self.pdf_folder_var = tk.StringVar()
        self.pages_var = tk.StringVar(value="all")
        self.title_var = tk.StringVar()
        self.dpi_var = tk.IntVar(value=100)
        self.timeout_var = tk.IntVar(value=900)
        self.sleep_var = tk.IntVar(value=15)
        self.batch_var = tk.BooleanVar(value=True)
        self.batch_size_var = tk.IntVar(value=10)
        self.batch_rest_var = tk.IntVar(value=60)
        self.resume_var = tk.BooleanVar(value=True)
        self.auto_export_var = tk.BooleanVar(value=True)
        self.status_var = tk.StringVar(value="選 PDF 後按開始；整本建議 10 頁一批")
        self.process = None
        self.stop_requested = False
        self.last_run_dir: Path | None = None
        self.last_package_path: Path | None = None
        self.completed_packages: list[Path] = []
        self.is_batch_run = False
        self.run_started_at = 0.0

        self._build_ui()

    def _build_ui(self):
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(3, weight=1)

        top = ttk.Frame(self.root, padding=12)
        top.grid(row=0, column=0, sticky="ew")
        top.columnconfigure(1, weight=1)

        ttk.Label(top, text="PDF").grid(row=0, column=0, sticky="w", padx=(0, 8))
        ttk.Entry(top, textvariable=self.pdf_var).grid(row=0, column=1, sticky="ew")
        ttk.Button(top, text="選擇", command=self.browse_pdf).grid(row=0, column=2, padx=(8, 0))

        ttk.Label(top, text="PDF 資料夾").grid(row=1, column=0, sticky="w", padx=(0, 8), pady=(8, 0))
        ttk.Entry(top, textvariable=self.pdf_folder_var).grid(row=1, column=1, sticky="ew", pady=(8, 0))
        ttk.Button(top, text="選擇", command=self.browse_pdf_folder).grid(row=1, column=2, padx=(8, 0), pady=(8, 0))

        ttk.Label(top, text="書名").grid(row=2, column=0, sticky="w", padx=(0, 8), pady=(8, 0))
        ttk.Entry(top, textvariable=self.title_var).grid(row=2, column=1, sticky="ew", pady=(8, 0))

        options = ttk.Frame(self.root, padding=(12, 0, 12, 8))
        options.grid(row=1, column=0, sticky="ew")
        options.columnconfigure(18, weight=1)

        ttk.Label(options, text="頁碼").grid(row=0, column=0, sticky="w")
        ttk.Entry(options, textvariable=self.pages_var, width=16).grid(row=0, column=1, padx=(8, 14), sticky="w")

        ttk.Label(options, text="DPI").grid(row=0, column=2, sticky="w")
        ttk.Spinbox(options, from_=80, to=220, increment=10, textvariable=self.dpi_var, width=6).grid(
            row=0, column=3, padx=(8, 14), sticky="w"
        )

        ttk.Label(options, text="Timeout").grid(row=0, column=4, sticky="w")
        ttk.Spinbox(options, from_=60, to=1800, increment=60, textvariable=self.timeout_var, width=7).grid(
            row=0, column=5, padx=(8, 14), sticky="w"
        )

        ttk.Label(options, text="每頁休息秒").grid(row=0, column=6, sticky="w")
        ttk.Spinbox(options, from_=0, to=120, increment=5, textvariable=self.sleep_var, width=5).grid(
            row=0, column=7, padx=(8, 14), sticky="w"
        )
        ttk.Checkbutton(options, text="續跑", variable=self.resume_var).grid(row=0, column=8, padx=(0, 12))
        ttk.Checkbutton(options, text="完成後產生 Manus 匯入包", variable=self.auto_export_var).grid(row=0, column=9, padx=(0, 12))

        self.run_btn = ttk.Button(options, text="開始章節/頁數分析", command=self.start_analysis)
        self.run_btn.grid(row=0, column=10, padx=(0, 8))

        self.folder_run_btn = ttk.Button(options, text="批次分析資料夾", command=self.start_folder_analysis)
        self.folder_run_btn.grid(row=0, column=11, padx=(0, 8))

        self.stop_btn = ttk.Button(options, text="停止", command=self.stop_analysis, state=tk.DISABLED)
        self.stop_btn.grid(row=0, column=12, padx=(0, 8))
        ttk.Button(options, text="開啟輸出資料夾", command=self.open_output).grid(row=0, column=13, padx=(0, 8))
        ttk.Button(options, text="清除輸出", command=self.clear_output).grid(row=0, column=14)

        batch_options = ttk.Frame(self.root, padding=(12, 0, 12, 8))
        batch_options.grid(row=2, column=0, sticky="ew")
        ttk.Checkbutton(batch_options, text="分批分析", variable=self.batch_var).grid(row=0, column=0, padx=(0, 8))
        ttk.Label(batch_options, text="每批頁數").grid(row=0, column=1, sticky="w")
        ttk.Spinbox(batch_options, from_=1, to=50, increment=1, textvariable=self.batch_size_var, width=5).grid(
            row=0, column=2, padx=(6, 14), sticky="w"
        )
        ttk.Label(batch_options, text="每批後休息秒").grid(row=0, column=3, sticky="w")
        ttk.Spinbox(batch_options, from_=0, to=600, increment=30, textvariable=self.batch_rest_var, width=6).grid(
            row=0, column=4, padx=(6, 14), sticky="w"
        )
        ttk.Label(batch_options, text="頁碼可填 all；目錄頁與內文頁都要包含，才比較能對章節頁碼").grid(
            row=0, column=5, sticky="w"
        )

        self.output = scrolledtext.ScrolledText(self.root, wrap=tk.WORD, font=("Consolas", 11))
        self.output.grid(row=3, column=0, sticky="nsew", padx=12, pady=(0, 8))

        bottom = ttk.Frame(self.root, padding=(12, 0, 12, 12))
        bottom.grid(row=4, column=0, sticky="ew")
        bottom.columnconfigure(0, weight=1)
        ttk.Label(bottom, textvariable=self.status_var).grid(row=0, column=0, sticky="w")

    def browse_pdf(self):
        path = filedialog.askopenfilename(
            title="選擇 PDF",
            filetypes=[("PDF", "*.pdf"), ("All files", "*.*")],
        )
        if not path:
            return
        self.pdf_var.set(path)
        if not self.title_var.get().strip():
            self.title_var.set(Path(path).stem)

    def browse_pdf_folder(self):
        path = filedialog.askdirectory(title="選擇包含多本 PDF 的資料夾")
        if path:
            self.pdf_folder_var.set(path)

    def start_analysis(self):
        pdf = self.pdf_var.get().strip()
        pages = self.pages_var.get().strip()
        if not pdf:
            messagebox.showwarning("沒有 PDF", "請先選擇 PDF")
            return
        if not Path(pdf).exists():
            messagebox.showwarning("PDF 不存在", "請確認 PDF 路徑")
            return
        if not pages:
            messagebox.showwarning("沒有頁碼", "請輸入頁碼，例如 all 或 1-30")
            return

        try:
            selected_pages = self._resolve_pages(pdf, pages)
        except Exception as exc:
            messagebox.showwarning("頁碼錯誤", str(exc))
            return
        if not selected_pages:
            messagebox.showwarning("沒有頁碼", "沒有符合範圍的頁面")
            return

        self.run_btn.configure(state=tk.DISABLED)
        self.folder_run_btn.configure(state=tk.DISABLED)
        self.stop_btn.configure(state=tk.NORMAL)
        self.stop_requested = False
        self.is_batch_run = False
        self.completed_packages = []
        self.run_started_at = time.perf_counter()
        self.last_run_dir = self._run_dir_for(Path(pdf), selected_pages)
        self.last_package_path = None
        self.status_var.set("章節/頁數分析中；會用 page 模式，不拆題目")
        threading.Thread(target=self._run_analysis, args=(pdf, selected_pages), daemon=True).start()

    def start_folder_analysis(self):
        folder = Path(self.pdf_folder_var.get().strip())
        pages = self.pages_var.get().strip()
        if not folder:
            messagebox.showwarning("沒有資料夾", "請先選擇 PDF 資料夾")
            return
        if not folder.exists():
            messagebox.showwarning("資料夾不存在", "請確認 PDF 資料夾路徑")
            return
        if not pages:
            messagebox.showwarning("沒有頁碼", "請輸入頁碼，例如 all 或 1-30")
            return

        pdfs = sorted(folder.glob("*.pdf"))
        if not pdfs:
            messagebox.showwarning("沒有 PDF", "這個資料夾裡沒有 PDF 檔")
            return

        self.run_btn.configure(state=tk.DISABLED)
        self.folder_run_btn.configure(state=tk.DISABLED)
        self.stop_btn.configure(state=tk.NORMAL)
        self.stop_requested = False
        self.is_batch_run = True
        self.completed_packages = []
        self.last_run_dir = None
        self.last_package_path = None
        self.run_started_at = time.perf_counter()
        self.status_var.set(f"批次分析中：{len(pdfs)} 本 PDF")
        threading.Thread(target=self._run_folder_analysis, args=(pdfs, pages), daemon=True).start()

    def _run_analysis(self, pdf, selected_pages):
        return_code = self._run_pdf_pipeline(pdf, selected_pages, title_override=None)
        self.root.after(0, self._finished, return_code)

    def _run_folder_analysis(self, pdfs, pages_text):
        total = len(pdfs)
        for index, pdf_path in enumerate(pdfs, 1):
            if self.stop_requested:
                self.root.after(0, self._finished, 130)
                return
            try:
                selected_pages = self._resolve_pages(str(pdf_path), pages_text)
            except Exception as exc:
                self.root.after(0, self._append_output, f"\n[skip {index}/{total}] {pdf_path.name}: page range error: {exc}\n")
                continue
            if not selected_pages:
                self.root.after(0, self._append_output, f"\n[skip {index}/{total}] {pdf_path.name}: no pages selected\n")
                continue

            self.last_run_dir = self._run_dir_for(pdf_path, selected_pages)
            self.last_package_path = None
            self.root.after(0, self._append_output, f"\n========== [{index}/{total}] {pdf_path.name} ==========\n")
            self.root.after(0, self.status_var.set, f"批次分析中 {index}/{total}：{pdf_path.name}")
            return_code = self._run_pdf_pipeline(str(pdf_path), selected_pages, title_override=pdf_path.stem)
            if return_code != 0:
                self.root.after(0, self._finished, return_code)
                return
            if self.last_package_path:
                self.completed_packages.append(self.last_package_path)

        self.root.after(0, self._finished, 0)

    def _run_pdf_pipeline(self, pdf, selected_pages, title_override=None):
        full_pages_label = self._page_label(selected_pages)
        run_label = self._run_label(selected_pages)
        return_code = 0

        if self.batch_var.get():
            batch_size = max(1, int(self.batch_size_var.get()))
            chunks = [selected_pages[i : i + batch_size] for i in range(0, len(selected_pages), batch_size)]
            self.root.after(0, self._append_output, f"\n[batch] total pages={len(selected_pages)}, batch size={batch_size}, output label={run_label}\n")
            for index, chunk in enumerate(chunks, 1):
                if self.stop_requested:
                    self.root.after(0, self._finished, 130)
                    return
                pages = self._page_label(chunk)
                cmd = self._build_analysis_cmd(pdf, pages, run_label, skip_ocr=False)
                self.root.after(0, self._append_output, f"\n[batch {index}/{len(chunks)}] pages {pages}\n> {self._format_cmd(cmd)}\n\n")
                return_code = self._run_command_sync(cmd)
                if return_code != 0:
                    self.root.after(0, self._finished, return_code)
                    return
                rest = int(self.batch_rest_var.get())
                if rest > 0 and index < len(chunks):
                    self.root.after(0, self._append_output, f"[batch] rest {rest}s before next batch\n")
                    for _ in range(rest):
                        if self.stop_requested:
                            self.root.after(0, self._finished, 130)
                            return
                        threading.Event().wait(1)

            final_cmd = self._build_analysis_cmd(pdf, full_pages_label, run_label, skip_ocr=True)
            self.root.after(0, self._append_output, f"\n[final] rebuild analysis/page package source\n> {self._format_cmd(final_cmd)}\n\n")
            return_code = self._run_command_sync(final_cmd)
        else:
            cmd = self._build_analysis_cmd(pdf, full_pages_label, run_label, skip_ocr=False)
            self.root.after(0, self._append_output, "\n> " + self._format_cmd(cmd) + "\n\n")
            return_code = self._run_command_sync(cmd)

        if return_code == 0 and self.auto_export_var.get() and not self.stop_requested:
            return_code = self._export_package(title_override=title_override)

        return return_code

    def _build_analysis_cmd(self, pdf, pages, run_label, skip_ocr=False):
        cmd = [
            sys.executable,
            "analyze_full_pdf.py",
            pdf,
            "--pages",
            pages,
            "--run-label",
            run_label,
            "--mode",
            "page",
            "--dpi",
            str(int(self.dpi_var.get())),
            "--timeout",
            str(int(self.timeout_var.get())),
            "--sleep-between-pages",
            str(int(self.sleep_var.get())),
        ]
        if self.resume_var.get():
            cmd.append("--resume")
        if skip_ocr:
            cmd.append("--skip-ocr")
        return cmd

    def _export_package(self, title_override=None):
        if not self.last_run_dir:
            return 0
        cmd = [
            sys.executable,
            "export_smart_book_package.py",
            str(self.last_run_dir),
            "--output-dir",
            str(self.last_run_dir / "smart_book_package"),
        ]
        title = title_override or self.title_var.get().strip()
        if title:
            cmd.extend(["--title", title])
        self.root.after(0, self._append_output, f"\n[export] Manus Smart Books 匯入包\n> {self._format_cmd(cmd)}\n\n")
        code = self._run_command_sync(cmd)
        if code == 0:
            self.last_package_path = self.last_run_dir / "smart_book_package" / "smart_book_package.json"
        return code

    def _run_command_sync(self, cmd):
        try:
            creationflags = 0
            if sys.platform.startswith("win"):
                creationflags = subprocess.CREATE_NEW_PROCESS_GROUP
            self.process = subprocess.Popen(
                cmd,
                cwd=str(APP_DIR),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                creationflags=creationflags,
            )
            assert self.process.stdout is not None
            for line in self.process.stdout:
                self.root.after(0, self._append_output, line)
            return_code = self.process.wait()
            self.process = None
            return return_code
        except Exception as exc:
            self.root.after(0, self._append_output, f"\nERROR: {exc}\n")
            self.process = None
            return 1

    def stop_analysis(self):
        self.stop_requested = True
        if not self.process or self.process.poll() is not None:
            return
        self.status_var.set("正在停止；已完成批次可續跑")
        self._append_output("\n[stop] stopping analysis...\n")
        self.process.terminate()

    def open_output(self):
        target = self.last_run_dir or DEFAULT_OUTPUT_DIR
        if self.last_package_path:
            target = self.last_package_path.parent
        if not target.exists():
            messagebox.showwarning("尚未產生", "目前沒有可開啟的輸出資料夾")
            return
        try:
            import os

            os.startfile(str(target))
        except Exception as exc:
            messagebox.showerror("開啟失敗", str(exc))

    def _append_output(self, text):
        self.output.insert(tk.END, text)
        self.output.see(tk.END)

    def _finished(self, return_code):
        self.run_btn.configure(state=tk.NORMAL)
        self.folder_run_btn.configure(state=tk.NORMAL)
        self.stop_btn.configure(state=tk.DISABLED)
        self.process = None
        elapsed = self._format_duration(time.perf_counter() - self.run_started_at) if self.run_started_at else ""
        if return_code == 0:
            if self.is_batch_run:
                count = len(self.completed_packages)
                self.status_var.set(f"批次完成（耗時 {elapsed}）：{count} 本已產生 Manus 匯入包")
                if count:
                    messagebox.showinfo("批次完成", f"已產生 {count} 本 Manus 匯入包。\n\n耗時：{elapsed}")
                return
            if self.last_package_path:
                self.status_var.set(f"完成（耗時 {elapsed}）：{self.last_package_path}")
                messagebox.showinfo("完成", f"已產生 Manus 匯入包：\n{self.last_package_path}\n\n耗時：{elapsed}")
            else:
                self.status_var.set(f"完成（耗時 {elapsed}）：{self.last_run_dir}")
        elif return_code == 130:
            self.status_var.set(f"已停止（已跑 {elapsed}）；已完成批次可用續跑接續")
        else:
            self.status_var.set(f"分析停止或失敗（已跑 {elapsed}），return code {return_code}")

    def clear_output(self):
        self.output.delete("1.0", tk.END)

    @staticmethod
    def _format_cmd(cmd):
        return " ".join(f'"{part}"' if " " in part else part for part in cmd)

    @staticmethod
    def _format_duration(seconds):
        total = max(0, int(round(seconds)))
        hours, remainder = divmod(total, 3600)
        minutes, secs = divmod(remainder, 60)
        if hours:
            return f"{hours}h {minutes}m {secs}s"
        if minutes:
            return f"{minutes}m {secs}s"
        return f"{secs}s"

    @staticmethod
    def _page_label(page_numbers):
        if page_numbers == list(range(page_numbers[0], page_numbers[-1] + 1)):
            return f"{page_numbers[0]}-{page_numbers[-1]}"
        if len(page_numbers) <= 8:
            return "_".join(str(page) for page in page_numbers)
        return f"{page_numbers[0]}-{page_numbers[-1]}_custom{len(page_numbers)}"

    @staticmethod
    def _run_label(page_numbers):
        return "p" + SmartBookChapterAnalysisGui._page_label(page_numbers)

    @staticmethod
    def _run_dir_for(pdf_path: Path, page_numbers):
        safe_name = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in pdf_path.stem)[:80]
        return DEFAULT_OUTPUT_DIR / f"{safe_name}_{SmartBookChapterAnalysisGui._run_label(page_numbers)}"

    @staticmethod
    def _resolve_pages(pdf, selection):
        total_pages = len(PdfReader(pdf).pages)
        text = selection.strip().lower()
        if text in {"all", "全部", "整本", "*"}:
            return list(range(1, total_pages + 1))
        pages = set()
        for part in text.replace(" ", "").split(","):
            if not part:
                continue
            if "-" in part:
                start_raw, end_raw = part.split("-", 1)
                start = int(start_raw)
                end = int(end_raw)
                if end < start:
                    raise ValueError(f"頁碼範圍錯誤：{part}")
                pages.update(range(start, end + 1))
            else:
                pages.add(int(part))
        return sorted(page for page in pages if 1 <= page <= total_pages)


def main():
    root = tk.Tk()
    SmartBookChapterAnalysisGui(root)
    root.mainloop()


if __name__ == "__main__":
    main()
