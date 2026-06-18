"""
Unified local preprocessing GUI for iBrain Smart Books and question banks.

This is the single entry point for local heavy work:
- chapter/page OCR for TXT/MD package export
- question splitting for question-bank books
- resumable low-load batch processing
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


class SmartBookPreprocessGui:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("iBrain 本地預處理中心")
        self.root.geometry("1180x760")
        self.root.minsize(1040, 660)

        self.pdf_var = tk.StringVar()
        self.folder_var = tk.StringVar()
        self.title_var = tk.StringVar()
        self.pages_var = tk.StringVar(value="all")
        self.book_type_var = tk.StringVar(value="textbook")
        self.question_mode_var = tk.StringVar(value="auto")
        self.dpi_var = tk.IntVar(value=100)
        self.timeout_var = tk.IntVar(value=900)
        self.sleep_var = tk.IntVar(value=15)
        self.batch_var = tk.BooleanVar(value=True)
        self.batch_size_var = tk.IntVar(value=10)
        self.batch_rest_var = tk.IntVar(value=60)
        self.resume_var = tk.BooleanVar(value=True)

        self.task_pages_var = tk.BooleanVar(value=True)
        self.task_text_exports_var = tk.BooleanVar(value=True)
        self.task_questions_var = tk.BooleanVar(value=False)
        self.task_examples_var = tk.BooleanVar(value=False)
        self.task_chapter_aids_var = tk.BooleanVar(value=False)
        self.task_lesson_points_var = tk.BooleanVar(value=False)
        self.task_export_var = tk.BooleanVar(value=True)
        self.save_page_images_var = tk.BooleanVar(value=True)
        self.lesson_points_count_var = tk.IntVar(value=6)
        self.lesson_points_limit_var = tk.IntVar(value=1)

        self.status_var = tk.StringVar(value="選 PDF 或資料夾，勾選任務後開始。本機建議 10 頁一批。")
        self.process: subprocess.Popen | None = None
        self.stop_requested = False
        self.last_run_dir: Path | None = None
        self.completed_packages: list[Path] = []
        self.run_started_at = 0.0

        self._build_ui()

    def _build_ui(self):
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(5, weight=1)

        source = ttk.LabelFrame(self.root, text="來源", padding=12)
        source.grid(row=0, column=0, sticky="ew", padx=12, pady=(12, 8))
        source.columnconfigure(1, weight=1)

        ttk.Label(source, text="單本 PDF").grid(row=0, column=0, sticky="w", padx=(0, 8))
        ttk.Entry(source, textvariable=self.pdf_var).grid(row=0, column=1, sticky="ew")
        ttk.Button(source, text="選擇 PDF", command=self.browse_pdf).grid(row=0, column=2, padx=(8, 0))

        ttk.Label(source, text="PDF 資料夾").grid(row=1, column=0, sticky="w", padx=(0, 8), pady=(8, 0))
        ttk.Entry(source, textvariable=self.folder_var).grid(row=1, column=1, sticky="ew", pady=(8, 0))
        ttk.Button(source, text="選擇資料夾", command=self.browse_folder).grid(row=1, column=2, padx=(8, 0), pady=(8, 0))

        ttk.Label(source, text="書名").grid(row=2, column=0, sticky="w", padx=(0, 8), pady=(8, 0))
        ttk.Entry(source, textvariable=self.title_var).grid(row=2, column=1, sticky="ew", pady=(8, 0))
        ttk.Label(source, text="資料夾批次時會自動使用 PDF 檔名").grid(row=2, column=2, sticky="w", padx=(8, 0), pady=(8, 0))

        tasks = ttk.LabelFrame(self.root, text="任務", padding=12)
        tasks.grid(row=1, column=0, sticky="ew", padx=12, pady=(0, 8))
        for col in range(9):
            tasks.columnconfigure(col, weight=0)
        tasks.columnconfigure(9, weight=1)

        ttk.Label(tasks, text="書本類型").grid(row=0, column=0, sticky="w")
        type_combo = ttk.Combobox(
            tasks,
            textvariable=self.book_type_var,
            values=["textbook", "question_bank", "mixed"],
            state="readonly",
            width=16,
        )
        type_combo.grid(row=0, column=1, padx=(8, 16), sticky="w")
        type_combo.bind("<<ComboboxSelected>>", lambda _e: self._apply_book_type_defaults())

        ttk.Checkbutton(tasks, text="章節 / 頁碼 OCR", variable=self.task_pages_var).grid(row=0, column=2, padx=(0, 14), sticky="w")
        ttk.Checkbutton(tasks, text="MD 檔案", variable=self.task_text_exports_var).grid(row=0, column=3, padx=(0, 14), sticky="w")
        ttk.Checkbutton(tasks, text="拆解題目", variable=self.task_questions_var, command=self._sync_example_state).grid(row=0, column=4, padx=(0, 14), sticky="w")
        ttk.Checkbutton(tasks, text="產生例題解析", variable=self.task_examples_var, command=self._sync_question_state).grid(row=0, column=5, padx=(0, 14), sticky="w")
        ttk.Checkbutton(tasks, text="產生本章重點", variable=self.task_chapter_aids_var).grid(row=0, column=6, padx=(0, 14), sticky="w")
        ttk.Checkbutton(tasks, text="生成知識點", variable=self.task_lesson_points_var, command=self._sync_lesson_points_state).grid(row=0, column=7, padx=(0, 14), sticky="w")
        ttk.Checkbutton(tasks, text="產生 Manus 匯入包", variable=self.task_export_var).grid(row=0, column=8, padx=(0, 14), sticky="w")

        ttk.Label(tasks, text="拆題模式").grid(row=0, column=9, sticky="w")
        ttk.Combobox(
            tasks,
            textvariable=self.question_mode_var,
            values=["auto", "mcq", "essay"],
            state="readonly",
            width=8,
        ).grid(row=0, column=10, padx=(8, 0), sticky="w")

        settings = ttk.LabelFrame(self.root, text="設定", padding=12)
        settings.grid(row=2, column=0, sticky="ew", padx=12, pady=(0, 8))

        ttk.Label(settings, text="頁碼").grid(row=0, column=0, sticky="w")
        ttk.Entry(settings, textvariable=self.pages_var, width=16).grid(row=0, column=1, padx=(8, 14), sticky="w")

        ttk.Label(settings, text="DPI").grid(row=0, column=2, sticky="w")
        ttk.Spinbox(settings, from_=80, to=220, increment=10, textvariable=self.dpi_var, width=6).grid(row=0, column=3, padx=(8, 14), sticky="w")

        ttk.Label(settings, text="Timeout").grid(row=0, column=4, sticky="w")
        ttk.Spinbox(settings, from_=60, to=1800, increment=60, textvariable=self.timeout_var, width=7).grid(row=0, column=5, padx=(8, 14), sticky="w")

        ttk.Label(settings, text="每頁休息秒").grid(row=0, column=6, sticky="w")
        ttk.Spinbox(settings, from_=0, to=120, increment=5, textvariable=self.sleep_var, width=5).grid(row=0, column=7, padx=(8, 14), sticky="w")
        ttk.Checkbutton(settings, text="續跑", variable=self.resume_var).grid(row=0, column=8, padx=(0, 12), sticky="w")
        ttk.Checkbutton(settings, text="保存 PDF 頁面預覽圖", variable=self.save_page_images_var).grid(row=0, column=9, padx=(0, 12), sticky="w")

        ttk.Label(settings, text="知識點/章").grid(row=1, column=0, sticky="w", pady=(8, 0))
        ttk.Spinbox(settings, from_=1, to=12, increment=1, textvariable=self.lesson_points_count_var, width=6).grid(row=1, column=1, padx=(8, 14), sticky="w", pady=(8, 0))
        ttk.Label(settings, text="先跑前 N 章").grid(row=1, column=2, sticky="w", pady=(8, 0))
        ttk.Spinbox(settings, from_=0, to=999, increment=1, textvariable=self.lesson_points_limit_var, width=6).grid(row=1, column=3, padx=(8, 14), sticky="w", pady=(8, 0))
        ttk.Label(settings, text="0 = 全部；建議先填 1 測試").grid(row=1, column=4, columnspan=4, sticky="w", pady=(8, 0))

        batch = ttk.LabelFrame(self.root, text="低負載分批", padding=12)
        batch.grid(row=3, column=0, sticky="ew", padx=12, pady=(0, 8))
        ttk.Checkbutton(batch, text="分批分析", variable=self.batch_var).grid(row=0, column=0, padx=(0, 8), sticky="w")
        ttk.Label(batch, text="每批頁數").grid(row=0, column=1, sticky="w")
        ttk.Spinbox(batch, from_=1, to=50, increment=1, textvariable=self.batch_size_var, width=5).grid(row=0, column=2, padx=(6, 14), sticky="w")
        ttk.Label(batch, text="每批後休息秒").grid(row=0, column=3, sticky="w")
        ttk.Spinbox(batch, from_=0, to=600, increment=30, textvariable=self.batch_rest_var, width=6).grid(row=0, column=4, padx=(6, 14), sticky="w")
        ttk.Label(batch, text="頁碼可填 all；整本建議 10 頁一批，DPI 100").grid(row=0, column=5, sticky="w")

        actions = ttk.Frame(self.root, padding=(12, 0, 12, 8))
        actions.grid(row=4, column=0, sticky="ew")
        self.run_btn = ttk.Button(actions, text="開始單本處理", command=self.start_single)
        self.run_btn.grid(row=0, column=0, padx=(0, 8))
        self.folder_btn = ttk.Button(actions, text="開始資料夾批次", command=self.start_folder)
        self.folder_btn.grid(row=0, column=1, padx=(0, 8))
        self.stop_btn = ttk.Button(actions, text="停止", command=self.stop, state=tk.DISABLED)
        self.stop_btn.grid(row=0, column=2, padx=(0, 8))
        ttk.Button(actions, text="開啟輸出資料夾", command=self.open_output).grid(row=0, column=3, padx=(0, 8))
        ttk.Button(actions, text="預覽檢查結果", command=self.open_preview).grid(row=0, column=4, padx=(0, 8))
        ttk.Button(actions, text="清除訊息", command=self.clear_output).grid(row=0, column=5)

        self.output = scrolledtext.ScrolledText(self.root, wrap=tk.WORD, font=("Consolas", 11))
        self.output.grid(row=5, column=0, sticky="nsew", padx=12, pady=(0, 8))

        bottom = ttk.Frame(self.root, padding=(12, 0, 12, 12))
        bottom.grid(row=6, column=0, sticky="ew")
        bottom.columnconfigure(0, weight=1)
        ttk.Label(bottom, textvariable=self.status_var).grid(row=0, column=0, sticky="w")

    def browse_pdf(self):
        path = filedialog.askopenfilename(title="選擇 PDF", filetypes=[("PDF", "*.pdf"), ("All files", "*.*")])
        if not path:
            return
        self.pdf_var.set(path)
        if not self.title_var.get().strip():
            self.title_var.set(Path(path).stem)

    def browse_folder(self):
        path = filedialog.askdirectory(title="選擇包含多本 PDF 的資料夾")
        if path:
            self.folder_var.set(path)

    def _apply_book_type_defaults(self):
        kind = self.book_type_var.get()
        if kind == "question_bank":
            self.task_pages_var.set(True)
            self.task_text_exports_var.set(True)
            self.task_questions_var.set(True)
            self.task_examples_var.set(True)
            self.task_chapter_aids_var.set(False)
            self.task_lesson_points_var.set(False)
            self.task_export_var.set(True)
            self.save_page_images_var.set(True)
        elif kind == "textbook":
            self.task_pages_var.set(True)
            self.task_text_exports_var.set(True)
            self.task_questions_var.set(False)
            self.task_examples_var.set(False)
            self.task_chapter_aids_var.set(True)
            self.task_lesson_points_var.set(True)
            self.task_export_var.set(True)
        else:
            self.task_pages_var.set(True)
            self.task_text_exports_var.set(True)
            self.task_questions_var.set(True)
            self.task_examples_var.set(False)
            self.task_chapter_aids_var.set(True)
            self.task_lesson_points_var.set(True)
            self.task_export_var.set(True)
            self.save_page_images_var.set(True)

    def _sync_example_state(self):
        if not self.task_questions_var.get():
            self.task_examples_var.set(False)

    def _sync_question_state(self):
        if self.task_examples_var.get():
            self.task_questions_var.set(True)

    def _sync_lesson_points_state(self):
        if self.task_lesson_points_var.get():
            self.task_text_exports_var.set(True)
            self.task_export_var.set(True)

    def start_single(self):
        pdf = Path(self.pdf_var.get().strip())
        if not pdf:
            messagebox.showwarning("沒有 PDF", "請先選擇 PDF")
            return
        if not pdf.exists():
            messagebox.showwarning("PDF 不存在", "請確認 PDF 路徑")
            return
        self._start([pdf], title_override=self.title_var.get().strip() or pdf.stem)

    def start_folder(self):
        folder = Path(self.folder_var.get().strip())
        if not folder:
            messagebox.showwarning("沒有資料夾", "請先選擇 PDF 資料夾")
            return
        if not folder.exists():
            messagebox.showwarning("資料夾不存在", "請確認 PDF 資料夾路徑")
            return
        pdfs = sorted(folder.glob("*.pdf"))
        if not pdfs:
            messagebox.showwarning("沒有 PDF", "這個資料夾裡沒有 PDF 檔")
            return
        self._start(pdfs, title_override=None)

    def _start(self, pdfs: list[Path], title_override: str | None):
        if not (self.task_pages_var.get() or self.task_text_exports_var.get() or self.task_questions_var.get() or self.task_chapter_aids_var.get() or self.task_lesson_points_var.get() or self.task_export_var.get()):
            messagebox.showwarning("沒有任務", "請至少勾選一個任務")
            return
        if self.task_lesson_points_var.get() and not self.task_text_exports_var.get():
            messagebox.showwarning("缺少內容", "生成知識點需要 MD/文字內容，已自動勾選 MD 檔案。")
            self.task_text_exports_var.set(True)
            self.task_export_var.set(True)
        try:
            plans = [(pdf, self._resolve_pages(pdf, self.pages_var.get().strip() or "all")) for pdf in pdfs]
        except Exception as exc:
            messagebox.showwarning("頁碼錯誤", str(exc))
            return
        self.run_btn.configure(state=tk.DISABLED)
        self.folder_btn.configure(state=tk.DISABLED)
        self.stop_btn.configure(state=tk.NORMAL)
        self.stop_requested = False
        self.completed_packages = []
        self.last_run_dir = None
        self.run_started_at = time.perf_counter()
        self.status_var.set(f"處理中：{len(plans)} 本 PDF")
        threading.Thread(target=self._run_plans, args=(plans, title_override), daemon=True).start()

    def _run_plans(self, plans, title_override):
        code = 0
        for idx, (pdf, pages) in enumerate(plans, 1):
            if self.stop_requested:
                code = 130
                break
            title = title_override if len(plans) == 1 else pdf.stem
            self.root.after(0, self._append, f"\n========== [{idx}/{len(plans)}] {pdf.name} ==========\n")
            code = self._run_one_pdf(pdf, pages, title)
            if code != 0:
                break
        self.root.after(0, self._finish, code)

    def _run_one_pdf(self, pdf: Path, selected_pages: list[int], title: str) -> int:
        page_label = self._page_label(selected_pages)
        run_label = self._run_label(selected_pages)
        self.last_run_dir = self._run_dir_for(pdf, selected_pages)

        if self.task_pages_var.get():
            code = self._run_analysis_pipeline(pdf, selected_pages, run_label, "page", final_skip_ocr=False)
            if code != 0:
                return code

        if self.task_questions_var.get():
            skip_ocr = self.task_pages_var.get()
            code = self._run_analysis_pipeline(pdf, selected_pages, run_label, self.question_mode_var.get(), final_skip_ocr=skip_ocr)
            if code != 0:
                return code

        if self.task_examples_var.get():
            self.root.after(
                0,
                self._append,
                "\n[例題解析] 已保留任務勾選。下一步可接 Qwen 批次詳解，輸入來源為本次 questions.json。\n",
            )

        if (self.task_export_var.get() or self.task_text_exports_var.get() or self.task_chapter_aids_var.get() or self.task_lesson_points_var.get()) and self.last_run_dir and not self.stop_requested:
            code = self._export_package(title)
            if code != 0:
                return code
            needs_reexport = False
            if self.task_chapter_aids_var.get() and not self.stop_requested:
                code = self._generate_chapter_aids()
                if code != 0:
                    return code
                needs_reexport = True
            if self.task_lesson_points_var.get() and not self.stop_requested:
                code = self._generate_lesson_points()
                if code != 0:
                    return code
                needs_reexport = True
            if needs_reexport:
                return self._export_package(title)
            return 0

        self.root.after(0, self._append, f"\n[done] run folder: {self.last_run_dir}\n")
        return 0

    def _run_analysis_pipeline(self, pdf: Path, selected_pages: list[int], run_label: str, mode: str, final_skip_ocr: bool) -> int:
        full_pages_label = self._page_label(selected_pages)
        if self.batch_var.get() and not final_skip_ocr:
            batch_size = max(1, int(self.batch_size_var.get()))
            chunks = [selected_pages[i : i + batch_size] for i in range(0, len(selected_pages), batch_size)]
            self.root.after(0, self._append, f"\n[{mode}] batch pages={len(selected_pages)}, batch size={batch_size}\n")
            for index, chunk in enumerate(chunks, 1):
                if self.stop_requested:
                    return 130
                pages = self._page_label(chunk)
                cmd = self._build_analysis_cmd(pdf, pages, run_label, mode, skip_ocr=False)
                self.root.after(0, self._append, f"\n[{mode} batch {index}/{len(chunks)}] pages {pages}\n> {self._format_cmd(cmd)}\n\n")
                code = self._run_command(cmd)
                if code != 0:
                    return code
                rest = int(self.batch_rest_var.get())
                if rest > 0 and index < len(chunks):
                    self.root.after(0, self._append, f"[batch] rest {rest}s\n")
                    for _ in range(rest):
                        if self.stop_requested:
                            return 130
                        threading.Event().wait(1)
            cmd = self._build_analysis_cmd(pdf, full_pages_label, run_label, mode, skip_ocr=True)
            self.root.after(0, self._append, f"\n[{mode} final] rebuild analysis\n> {self._format_cmd(cmd)}\n\n")
            return self._run_command(cmd)

        cmd = self._build_analysis_cmd(pdf, full_pages_label, run_label, mode, skip_ocr=final_skip_ocr)
        self.root.after(0, self._append, f"\n[{mode}]\n> {self._format_cmd(cmd)}\n\n")
        return self._run_command(cmd)

    def _build_analysis_cmd(self, pdf: Path, pages: str, run_label: str, mode: str, skip_ocr: bool) -> list[str]:
        cmd = [
            sys.executable,
            "analyze_full_pdf.py",
            str(pdf),
            "--pages",
            pages,
            "--run-label",
            run_label,
            "--mode",
            mode,
            "--dpi",
            str(int(self.dpi_var.get())),
            "--timeout",
            str(int(self.timeout_var.get())),
            "--sleep-between-pages",
            str(int(self.sleep_var.get())),
        ]
        if self.resume_var.get():
            cmd.append("--resume")
        if self.save_page_images_var.get():
            cmd.append("--save-page-images")
        if skip_ocr:
            cmd.append("--skip-ocr")
        return cmd

    def _export_package(self, title: str) -> int:
        if not self.last_run_dir:
            return 0
        cmd = [
            sys.executable,
            "export_smart_book_package.py",
            str(self.last_run_dir),
            "--output-dir",
            str(self.last_run_dir / "smart_book_package"),
        ]
        if title:
            cmd.extend(["--title", title])
        if not (self.task_text_exports_var.get() or self.task_chapter_aids_var.get() or self.task_lesson_points_var.get()):
            cmd.append("--no-text-files")
        elif self.task_text_exports_var.get() or self.task_lesson_points_var.get():
            cmd.append("--md-only")
        self.root.after(0, self._append, f"\n[export] Manus 匯入包\n> {self._format_cmd(cmd)}\n\n")
        code = self._run_command(cmd)
        if code == 0:
            package = self.last_run_dir / "smart_book_package" / "smart_book_package.json"
            self.completed_packages.append(package)
            self.root.after(0, self._append, f"[package] {package}\n")
        return code

    def _generate_chapter_aids(self) -> int:
        if not self.last_run_dir:
            return 0
        cmd = [
            sys.executable,
            "generate_chapter_aids.py",
            str(self.last_run_dir),
            "--timeout",
            str(int(self.timeout_var.get())),
            "--sleep",
            str(int(self.sleep_var.get())),
        ]
        self.root.after(0, self._append, f"\n[chapter aids] 本章重點 / 考點 / 易錯提醒\n> {self._format_cmd(cmd)}\n\n")
        return self._run_command(cmd)

    def _generate_lesson_points(self) -> int:
        if not self.last_run_dir:
            return 0
        count = max(1, min(12, int(self.lesson_points_count_var.get())))
        limit = max(0, int(self.lesson_points_limit_var.get()))
        cmd = [
            sys.executable,
            "generate_lesson_points.py",
            str(self.last_run_dir),
            "--count",
            str(count),
            "--timeout",
            str(int(self.timeout_var.get())),
            "--sleep",
            "0",
            "--overwrite",
        ]
        if limit > 0:
            cmd.extend(["--limit", str(limit)])
        self.root.after(0, self._append, f"\n[lesson points] 本機生成 QA 型知識點\n> {self._format_cmd(cmd)}\n\n")
        return self._run_command(cmd)

    def _run_command(self, cmd: list[str]) -> int:
        try:
            creationflags = subprocess.CREATE_NEW_PROCESS_GROUP if sys.platform.startswith("win") else 0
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
                self.root.after(0, self._append, line)
            return self.process.wait()
        except Exception as exc:
            self.root.after(0, self._append, f"\nERROR: {exc}\n")
            return 1
        finally:
            self.process = None

    def stop(self):
        self.stop_requested = True
        if self.process and self.process.poll() is None:
            try:
                self.process.terminate()
            except Exception:
                pass
        self.status_var.set("停止中；已完成頁面可續跑")

    def _finish(self, code: int):
        self.run_btn.configure(state=tk.NORMAL)
        self.folder_btn.configure(state=tk.NORMAL)
        self.stop_btn.configure(state=tk.DISABLED)
        elapsed = time.perf_counter() - self.run_started_at if self.run_started_at else 0
        if code == 0:
            msg = f"完成，用時 {elapsed/60:.1f} 分鐘"
            if self.completed_packages:
                msg += f"，匯入包 {len(self.completed_packages)} 個"
            self.status_var.set(msg)
            messagebox.showinfo("完成", msg)
        elif code == 130:
            self.status_var.set("已停止，可勾選續跑後繼續")
        else:
            self.status_var.set(f"失敗，exit code={code}")

    def open_output(self):
        target = self.last_run_dir or DEFAULT_OUTPUT_DIR
        if not target.exists():
            messagebox.showwarning("尚無輸出", "輸出資料夾不存在")
            return
        try:
            import os

            os.startfile(str(target))
        except Exception as exc:
            messagebox.showerror("開啟失敗", str(exc))

    def open_preview(self):
        try:
            import question_preview_gui

            root = tk.Toplevel(self.root)
            question_preview_gui.QuestionPreviewGui(root, initial_run_dir=self.last_run_dir)
        except Exception as exc:
            messagebox.showerror("開啟預覽失敗", str(exc))

    def clear_output(self):
        self.output.delete("1.0", tk.END)

    def _append(self, text: str):
        self.output.insert(tk.END, text)
        self.output.see(tk.END)

    def _resolve_pages(self, pdf: Path, text: str) -> list[int]:
        total = len(PdfReader(str(pdf)).pages)
        text = (text or "all").strip().lower()
        if text == "all":
            return list(range(1, total + 1))
        pages: set[int] = set()
        for part in text.split(","):
            part = part.strip()
            if not part:
                continue
            if "-" in part:
                start_s, end_s = part.split("-", 1)
                start = int(start_s)
                end = int(end_s)
                if start > end:
                    start, end = end, start
                pages.update(range(start, end + 1))
            else:
                pages.add(int(part))
        invalid = [page for page in pages if page < 1 or page > total]
        if invalid:
            raise ValueError(f"頁碼超出 PDF 範圍 1-{total}: {invalid[:10]}")
        return sorted(pages)

    def _page_label(self, pages: list[int]) -> str:
        if not pages:
            return "none"
        ranges = []
        start = prev = pages[0]
        for page in pages[1:]:
            if page == prev + 1:
                prev = page
                continue
            ranges.append(f"{start}-{prev}" if start != prev else str(start))
            start = prev = page
        ranges.append(f"{start}-{prev}" if start != prev else str(start))
        return ",".join(ranges)

    def _run_label(self, pages: list[int]) -> str:
        if pages == list(range(pages[0], pages[-1] + 1)):
            return f"p{pages[0]}-{pages[-1]}"
        if len(pages) <= 8:
            return "p" + "_".join(str(page) for page in pages)
        return f"p{pages[0]}-{pages[-1]}_custom{len(pages)}"

    def _run_dir_for(self, pdf: Path, pages: list[int]) -> Path:
        safe = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in pdf.stem)[:80]
        return DEFAULT_OUTPUT_DIR / f"{safe}_{self._run_label(pages)}"

    @staticmethod
    def _format_cmd(cmd: list[str]) -> str:
        return " ".join(f'"{part}"' if " " in str(part) else str(part) for part in cmd)


def main():
    root = tk.Tk()
    SmartBookPreprocessGui(root)
    root.mainloop()


if __name__ == "__main__":
    main()
