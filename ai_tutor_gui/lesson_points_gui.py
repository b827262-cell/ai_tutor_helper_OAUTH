"""
GUI for local Smart Book lesson point generation.
"""

import os
import subprocess
import sys
import threading
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, scrolledtext, ttk


APP_DIR = Path(__file__).resolve().parent
DEFAULT_ANALYSIS_DIR = APP_DIR / "full_pdf_analysis_outputs"


class LessonPointsGui:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("iBrain 本機生成知識點")
        self.root.geometry("920x600")
        self.root.minsize(780, 480)

        self.run_dir_var = tk.StringVar()
        self.count_var = tk.IntVar(value=6)
        self.limit_var = tk.IntVar(value=1)
        self.overwrite_var = tk.BooleanVar(value=True)
        self.model_var = tk.StringVar(value="qwen2.5:14b")
        self.base_url_var = tk.StringVar(value="http://localhost:11434/v1/chat/completions")
        self.status_var = tk.StringVar(value="請選擇 full_pdf_analysis_outputs 裡的 run 資料夾，先用 1 章測試。")
        self.process: subprocess.Popen | None = None

        self._build_ui()

    def _build_ui(self):
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(3, weight=1)

        form = ttk.LabelFrame(self.root, text="來源", padding=12)
        form.grid(row=0, column=0, sticky="ew", padx=12, pady=(12, 8))
        form.columnconfigure(1, weight=1)

        ttk.Label(form, text="Run 資料夾").grid(row=0, column=0, sticky="w", padx=(0, 8))
        ttk.Entry(form, textvariable=self.run_dir_var).grid(row=0, column=1, sticky="ew")
        ttk.Button(form, text="選擇", command=self.browse_run_dir).grid(row=0, column=2, padx=(8, 0))

        ttk.Label(form, text="本機模型").grid(row=1, column=0, sticky="w", padx=(0, 8), pady=(8, 0))
        ttk.Entry(form, textvariable=self.model_var, width=24).grid(row=1, column=1, sticky="w", pady=(8, 0))

        ttk.Label(form, text="API URL").grid(row=2, column=0, sticky="w", padx=(0, 8), pady=(8, 0))
        ttk.Entry(form, textvariable=self.base_url_var).grid(row=2, column=1, columnspan=2, sticky="ew", pady=(8, 0))

        settings = ttk.LabelFrame(self.root, text="生成設定", padding=12)
        settings.grid(row=1, column=0, sticky="ew", padx=12, pady=(0, 8))

        ttk.Label(settings, text="每章知識點數").grid(row=0, column=0, sticky="w")
        ttk.Spinbox(settings, from_=1, to=12, increment=1, textvariable=self.count_var, width=6).grid(row=0, column=1, padx=(8, 20), sticky="w")

        ttk.Label(settings, text="先處理前 N 章").grid(row=0, column=2, sticky="w")
        ttk.Spinbox(settings, from_=0, to=999, increment=1, textvariable=self.limit_var, width=6).grid(row=0, column=3, padx=(8, 20), sticky="w")
        ttk.Label(settings, text="0 = 全部").grid(row=0, column=4, sticky="w")

        ttk.Checkbutton(settings, text="覆蓋已生成知識點", variable=self.overwrite_var).grid(row=0, column=5, padx=(20, 0), sticky="w")

        actions = ttk.Frame(self.root, padding=(12, 0, 12, 8))
        actions.grid(row=2, column=0, sticky="ew")

        self.start_btn = ttk.Button(actions, text="開始生成", command=self.start_generation)
        self.start_btn.grid(row=0, column=0, padx=(0, 8))
        ttk.Button(actions, text="測試 1 章 / 3 題", command=self.start_quick_test).grid(row=0, column=1, padx=(0, 8))
        ttk.Button(actions, text="開啟 package 資料夾", command=self.open_package_dir).grid(row=0, column=2, padx=(0, 8))
        ttk.Button(actions, text="清除訊息", command=self.clear_output).grid(row=0, column=3)

        self.output = scrolledtext.ScrolledText(self.root, wrap=tk.WORD, font=("Consolas", 11))
        self.output.grid(row=3, column=0, sticky="nsew", padx=12, pady=(0, 8))

        bottom = ttk.Frame(self.root, padding=(12, 0, 12, 12))
        bottom.grid(row=4, column=0, sticky="ew")
        bottom.columnconfigure(0, weight=1)
        ttk.Label(bottom, textvariable=self.status_var).grid(row=0, column=0, sticky="w")

    def browse_run_dir(self):
        path = filedialog.askdirectory(
            title="選擇 full_pdf_analysis_outputs 裡的 run 資料夾",
            initialdir=str(DEFAULT_ANALYSIS_DIR if DEFAULT_ANALYSIS_DIR.exists() else APP_DIR),
        )
        if path:
            self.run_dir_var.set(path)

    def start_quick_test(self):
        self.count_var.set(3)
        self.limit_var.set(1)
        self.overwrite_var.set(True)
        self.start_generation()

    def start_generation(self):
        run_dir = Path(self.run_dir_var.get().strip().strip('"'))
        if not run_dir:
            messagebox.showwarning("請選擇資料夾", "請先選擇 run 資料夾。")
            return
        if not run_dir.exists():
            messagebox.showwarning("資料夾不存在", "請確認 run 資料夾路徑正確。")
            return
        package = run_dir / "smart_book_package" / "smart_book_package.json"
        if not package.exists():
            messagebox.showwarning("找不到 package", "請先匯出 smart_book_package.json。")
            return

        count = max(1, min(12, int(self.count_var.get() or 6)))
        limit = max(0, int(self.limit_var.get() or 0))
        cmd = [
            sys.executable,
            str(APP_DIR / "generate_lesson_points.py"),
            str(run_dir),
            "--count",
            str(count),
            "--sleep",
            "0",
            "--model",
            self.model_var.get().strip() or "qwen2.5:14b",
            "--base-url",
            self.base_url_var.get().strip() or "http://localhost:11434/v1/chat/completions",
        ]
        if limit > 0:
            cmd.extend(["--limit", str(limit)])
        if self.overwrite_var.get():
            cmd.append("--overwrite")

        self.start_btn.config(state=tk.DISABLED)
        self.status_var.set("生成中...")
        self.output.insert(tk.END, "\n> " + " ".join(f'"{part}"' if " " in part else part for part in cmd) + "\n\n")
        self.output.see(tk.END)

        thread = threading.Thread(target=self._run_process, args=(cmd,), daemon=True)
        thread.start()

    def _run_process(self, cmd: list[str]):
        try:
            self.process = subprocess.Popen(
                cmd,
                cwd=str(APP_DIR),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            assert self.process.stdout is not None
            for line in self.process.stdout:
                self.root.after(0, self._append_output, line)
            code = self.process.wait()
            if code == 0:
                self.root.after(0, self._finish_success)
            else:
                self.root.after(0, self._finish_error, code)
        except Exception as exc:
            self.root.after(0, self._append_output, f"\nERROR: {exc}\n")
            self.root.after(0, self._finish_error, -1)

    def _finish_success(self):
        self.start_btn.config(state=tk.NORMAL)
        package = Path(self.run_dir_var.get().strip().strip('"')) / "smart_book_package" / "smart_book_package.json"
        self.status_var.set(f"完成：{package}")
        messagebox.showinfo("完成", f"知識點已生成並寫入：\n{package}\n\n請到 Manus 匯入這個 JSON。")

    def _finish_error(self, code: int):
        self.start_btn.config(state=tk.NORMAL)
        self.status_var.set(f"失敗：exit code={code}")
        messagebox.showerror("生成失敗", f"請查看下方訊息。\nExit code: {code}")

    def open_package_dir(self):
        run_dir = Path(self.run_dir_var.get().strip().strip('"'))
        package_dir = run_dir / "smart_book_package"
        if not package_dir.exists():
            messagebox.showwarning("找不到資料夾", "請先選擇 run 資料夾，並確認已匯出 smart_book_package。")
            return
        os.startfile(str(package_dir))

    def clear_output(self):
        self.output.delete("1.0", tk.END)

    def _append_output(self, text: str):
        self.output.insert(tk.END, text)
        self.output.see(tk.END)


def main():
    root = tk.Tk()
    LessonPointsGui(root)
    root.mainloop()


if __name__ == "__main__":
    main()
