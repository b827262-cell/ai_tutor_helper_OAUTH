"""
GUI for exporting a Manus Smart Books import package.
"""

import subprocess
import sys
import threading
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, scrolledtext, ttk


APP_DIR = Path(__file__).resolve().parent
DEFAULT_ANALYSIS_DIR = APP_DIR / "full_pdf_analysis_outputs"


class SmartBookPackageGui:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Smart Books 匯入包產生工具")
        self.root.geometry("920x560")
        self.root.minsize(780, 460)

        self.run_dir_var = tk.StringVar()
        self.output_dir_var = tk.StringVar()
        self.title_var = tk.StringVar()
        self.status_var = tk.StringVar(value="選擇分析結果資料夾後，按「產生 Manus 匯入包」")
        self.process = None

        self._build_ui()

    def _build_ui(self):
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(3, weight=1)

        form = ttk.Frame(self.root, padding=12)
        form.grid(row=0, column=0, sticky="ew")
        form.columnconfigure(1, weight=1)

        ttk.Label(form, text="分析資料夾").grid(row=0, column=0, sticky="w", padx=(0, 8), pady=(0, 8))
        ttk.Entry(form, textvariable=self.run_dir_var).grid(row=0, column=1, sticky="ew", pady=(0, 8))
        ttk.Button(form, text="選擇", command=self.browse_run_dir).grid(row=0, column=2, padx=(8, 0), pady=(0, 8))

        ttk.Label(form, text="輸出資料夾").grid(row=1, column=0, sticky="w", padx=(0, 8), pady=(0, 8))
        ttk.Entry(form, textvariable=self.output_dir_var).grid(row=1, column=1, sticky="ew", pady=(0, 8))
        ttk.Button(form, text="選擇", command=self.browse_output_dir).grid(row=1, column=2, padx=(8, 0), pady=(0, 8))

        ttk.Label(form, text="書名").grid(row=2, column=0, sticky="w", padx=(0, 8))
        ttk.Entry(form, textvariable=self.title_var).grid(row=2, column=1, sticky="ew")

        actions = ttk.Frame(self.root, padding=(12, 0, 12, 8))
        actions.grid(row=1, column=0, sticky="ew")
        actions.columnconfigure(4, weight=1)

        self.export_btn = ttk.Button(actions, text="產生 Manus 匯入包", command=self.start_export)
        self.export_btn.grid(row=0, column=0, padx=(0, 8))
        ttk.Button(actions, text="開啟輸出資料夾", command=self.open_output_dir).grid(row=0, column=1, padx=(0, 8))
        ttk.Button(actions, text="清除訊息", command=self.clear_output).grid(row=0, column=2)

        hint = ttk.Frame(self.root, padding=(12, 0, 12, 8))
        hint.grid(row=2, column=0, sticky="ew")
        ttk.Label(
            hint,
            text="請選 analyze_full_pdf.py 產生的外層資料夾，例如 full_pdf_analysis_outputs\\某本書_p1-20，不是 pages 子資料夾。",
        ).grid(row=0, column=0, sticky="w")

        self.output = scrolledtext.ScrolledText(self.root, wrap=tk.WORD, font=("Consolas", 11))
        self.output.grid(row=3, column=0, sticky="nsew", padx=12, pady=(0, 8))

        bottom = ttk.Frame(self.root, padding=(12, 0, 12, 12))
        bottom.grid(row=4, column=0, sticky="ew")
        bottom.columnconfigure(0, weight=1)
        ttk.Label(bottom, textvariable=self.status_var).grid(row=0, column=0, sticky="w")

    def browse_run_dir(self):
        path = filedialog.askdirectory(
            title="選擇分析結果資料夾",
            initialdir=str(DEFAULT_ANALYSIS_DIR if DEFAULT_ANALYSIS_DIR.exists() else APP_DIR),
        )
        if not path:
            return
        self.run_dir_var.set(path)
        if not self.output_dir_var.get().strip():
            self.output_dir_var.set(str(Path(path) / "smart_book_package"))
        self._load_default_title(Path(path))

    def browse_output_dir(self):
        path = filedialog.askdirectory(
            title="選擇輸出資料夾",
            initialdir=str(Path(self.run_dir_var.get()).parent if self.run_dir_var.get() else APP_DIR),
        )
        if path:
            self.output_dir_var.set(path)

    def _load_default_title(self, run_dir: Path):
        if self.title_var.get().strip():
            return
        manifest = run_dir / "manifest.json"
        if not manifest.exists():
            self.title_var.set(run_dir.name)
            return
        try:
            import json

            data = json.loads(manifest.read_text(encoding="utf-8"))
            self.title_var.set(str(data.get("pdf_name") or run_dir.name))
        except Exception:
            self.title_var.set(run_dir.name)

    def start_export(self):
        run_dir = Path(self.run_dir_var.get().strip())
        if not run_dir:
            messagebox.showwarning("尚未選擇", "請先選擇分析結果資料夾")
            return
        if not run_dir.exists():
            messagebox.showwarning("資料夾不存在", "請確認分析結果資料夾路徑")
            return
        if not (run_dir / "analysis.json").exists():
            messagebox.showwarning("不是分析結果資料夾", "這個資料夾沒有 analysis.json，請選 full_pdf_analysis_outputs 裡的分析結果資料夾")
            return

        output_dir = self.output_dir_var.get().strip() or str(run_dir / "smart_book_package")
        self.output_dir_var.set(output_dir)
        cmd = [
            sys.executable,
            str(APP_DIR / "export_smart_book_package.py"),
            str(run_dir),
            "--output-dir",
            output_dir,
        ]
        if self.title_var.get().strip():
            cmd.extend(["--title", self.title_var.get().strip()])

        self.export_btn.config(state=tk.DISABLED)
        self.status_var.set("產生中...")
        self.output.insert(tk.END, "\n> " + " ".join(f'"{part}"' if " " in part else part for part in cmd) + "\n\n")
        self.output.see(tk.END)

        thread = threading.Thread(target=self._run_export, args=(cmd,), daemon=True)
        thread.start()

    def _run_export(self, cmd):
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
        package_path = Path(self.output_dir_var.get()) / "smart_book_package.json"
        self.export_btn.config(state=tk.NORMAL)
        self.status_var.set(f"完成：{package_path}")
        messagebox.showinfo("完成", f"已產生 Manus 匯入包：\n{package_path}")

    def _finish_error(self, code):
        self.export_btn.config(state=tk.NORMAL)
        self.status_var.set(f"失敗，exit code={code}")

    def open_output_dir(self):
        output_dir = Path(self.output_dir_var.get().strip())
        if not output_dir.exists():
            messagebox.showwarning("尚未產生", "輸出資料夾不存在")
            return
        try:
            import os

            os.startfile(str(output_dir))
        except Exception as exc:
            messagebox.showerror("開啟失敗", str(exc))

    def clear_output(self):
        self.output.delete("1.0", tk.END)

    def _append_output(self, text: str):
        self.output.insert(tk.END, text)
        self.output.see(tk.END)


def main():
    root = tk.Tk()
    SmartBookPackageGui(root)
    root.mainloop()


if __name__ == "__main__":
    main()
