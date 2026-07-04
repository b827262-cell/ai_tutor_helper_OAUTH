"""
Local question splitting tester for OCR output.

Paste OCR text or load an OCR result file, then split it into structured
question records before uploading anything to the backend.
"""

import json
import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, messagebox, scrolledtext, ttk

from modules.question_parser import parse_questions


APP_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = APP_DIR / "question_split_outputs"


class QuestionSplitterGui:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("題目拆解測試工具")
        self.root.geometry("1160x780")
        self.root.minsize(980, 640)

        self.source_path_var = tk.StringVar()
        self.summary_var = tk.StringVar(value="貼上 OCR 文字，或載入 ocr_test_outputs 的 .txt/.json")
        self.questions = []

        self._build_ui()

    def _build_ui(self):
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(1, weight=1)

        top = ttk.Frame(self.root, padding=12)
        top.grid(row=0, column=0, sticky="ew")
        top.columnconfigure(1, weight=1)

        ttk.Label(top, text="來源").grid(row=0, column=0, sticky="w", padx=(0, 8))
        ttk.Entry(top, textvariable=self.source_path_var).grid(row=0, column=1, sticky="ew")
        ttk.Button(top, text="載入檔案", command=self.load_file).grid(row=0, column=2, padx=(8, 0))
        ttk.Button(top, text="拆解", command=self.split_questions).grid(row=0, column=3, padx=(8, 0))
        ttk.Button(top, text="儲存 JSON", command=self.save_json).grid(row=0, column=4, padx=(8, 0))
        ttk.Button(top, text="清除", command=self.clear_all).grid(row=0, column=5, padx=(8, 0))

        body = ttk.PanedWindow(self.root, orient=tk.HORIZONTAL)
        body.grid(row=1, column=0, sticky="nsew", padx=12, pady=(0, 8))

        left = ttk.Frame(body)
        left.columnconfigure(0, weight=1)
        left.rowconfigure(1, weight=1)
        body.add(left, weight=2)

        ttk.Label(left, text="OCR 文字").grid(row=0, column=0, sticky="w", pady=(0, 4))
        self.input_text = scrolledtext.ScrolledText(left, wrap=tk.WORD, font=("Consolas", 11))
        self.input_text.grid(row=1, column=0, sticky="nsew")

        middle = ttk.Frame(body)
        middle.columnconfigure(0, weight=1)
        middle.rowconfigure(1, weight=1)
        body.add(middle, weight=1)

        ttk.Label(middle, text="題目清單").grid(row=0, column=0, sticky="w", pady=(0, 4))
        columns = ("number", "answer", "options", "warnings")
        self.tree = ttk.Treeview(middle, columns=columns, show="headings")
        self.tree.heading("number", text="題號")
        self.tree.heading("answer", text="答案")
        self.tree.heading("options", text="選項")
        self.tree.heading("warnings", text="警告")
        self.tree.column("number", width=54, anchor="center")
        self.tree.column("answer", width=54, anchor="center")
        self.tree.column("options", width=54, anchor="center")
        self.tree.column("warnings", width=180, anchor="w")
        self.tree.grid(row=1, column=0, sticky="nsew")
        self.tree.bind("<<TreeviewSelect>>", self.show_selected_question)

        right = ttk.Frame(body)
        right.columnconfigure(0, weight=1)
        right.rowconfigure(1, weight=1)
        body.add(right, weight=2)

        ttk.Label(right, text="拆解結果 JSON").grid(row=0, column=0, sticky="w", pady=(0, 4))
        self.output_text = scrolledtext.ScrolledText(right, wrap=tk.WORD, font=("Consolas", 11))
        self.output_text.grid(row=1, column=0, sticky="nsew")

        bottom = ttk.Frame(self.root, padding=(12, 0, 12, 12))
        bottom.grid(row=2, column=0, sticky="ew")
        bottom.columnconfigure(0, weight=1)
        ttk.Label(bottom, textvariable=self.summary_var).grid(row=0, column=0, sticky="w")

    def load_file(self):
        path = filedialog.askopenfilename(
            title="載入 OCR 結果",
            initialdir=str(APP_DIR / "ocr_test_outputs"),
            filetypes=[
                ("OCR result", "*.txt *.json"),
                ("Text", "*.txt"),
                ("JSON", "*.json"),
                ("All files", "*.*"),
            ],
        )
        if not path:
            return

        file_path = Path(path)
        self.source_path_var.set(str(file_path))
        text = self._read_source_text(file_path)
        self.input_text.delete("1.0", tk.END)
        self.input_text.insert("1.0", text)
        self.summary_var.set(f"已載入 {file_path.name}")

    def _read_source_text(self, file_path: Path) -> str:
        raw = file_path.read_text(encoding="utf-8")
        if file_path.suffix.lower() != ".json":
            return raw

        data = json.loads(raw)
        if isinstance(data, dict):
            if "pages" in data:
                return "\n\n".join(page.get("text", "") for page in data.get("pages", []))
            if "results" in data:
                results = data.get("results") or {}
                return results.get("text") or results.get("markdown") or json.dumps(data, ensure_ascii=False, indent=2)
        return raw

    def split_questions(self):
        text = self.input_text.get("1.0", tk.END).strip()
        if not text:
            messagebox.showwarning("沒有內容", "請先貼上 OCR 文字或載入檔案")
            return

        self.questions = parse_questions(text)
        self._refresh_question_list()
        self._show_all_json()

        warning_count = sum(1 for q in self.questions if q.warnings)
        self.summary_var.set(f"拆出 {len(self.questions)} 題，{warning_count} 題有警告")

    def _refresh_question_list(self):
        for item in self.tree.get_children():
            self.tree.delete(item)

        for q in self.questions:
            warnings = ", ".join(q.warnings)
            self.tree.insert(
                "",
                "end",
                values=(q.question_number, q.answer or "", len(q.options), warnings),
            )

    def _show_all_json(self):
        data = [q.to_dict() for q in self.questions]
        self.output_text.delete("1.0", tk.END)
        self.output_text.insert("1.0", json.dumps(data, ensure_ascii=False, indent=2))

    def show_selected_question(self, _event=None):
        selected = self.tree.selection()
        if not selected:
            return
        index = self.tree.index(selected[0])
        if index >= len(self.questions):
            return
        data = self.questions[index].to_dict()
        self.output_text.delete("1.0", tk.END)
        self.output_text.insert("1.0", json.dumps(data, ensure_ascii=False, indent=2))

    def save_json(self):
        if not self.questions:
            messagebox.showwarning("尚未拆解", "請先按「拆解」")
            return

        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        source = Path(self.source_path_var.get() or "pasted_ocr")
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        path = OUTPUT_DIR / f"{source.stem}_questions_{stamp}.json"
        data = [q.to_dict() for q in self.questions]
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        self.summary_var.set(f"已儲存 {path}")
        messagebox.showinfo("儲存完成", f"已輸出到：\n{path}")

    def clear_all(self):
        self.questions = []
        self.source_path_var.set("")
        self.input_text.delete("1.0", tk.END)
        self.output_text.delete("1.0", tk.END)
        for item in self.tree.get_children():
            self.tree.delete(item)
        self.summary_var.set("貼上 OCR 文字，或載入 ocr_test_outputs 的 .txt/.json")


def main():
    root = tk.Tk()
    QuestionSplitterGui(root)
    root.mainloop()


if __name__ == "__main__":
    main()
