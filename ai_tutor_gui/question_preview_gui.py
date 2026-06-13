"""
Preview and QA tool for local question splitting output.

Open a run folder created by analyze_full_pdf.py and compare:
- structured questions.json
- OCR page text
- saved PDF page images, when available
"""

import json
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, scrolledtext, ttk

try:
    from PIL import Image, ImageTk
except Exception:  # pragma: no cover - GUI fallback
    Image = None
    ImageTk = None


APP_DIR = Path(__file__).resolve().parent
DEFAULT_ANALYSIS_DIR = APP_DIR / "full_pdf_analysis_outputs"


class QuestionPreviewGui:
    def __init__(self, root: tk.Toplevel | tk.Tk, initial_run_dir: Path | None = None):
        self.root = root
        self.root.title("題目解析預覽檢查")
        self.root.geometry("1240x820")
        self.root.minsize(1040, 680)

        self.run_dir_var = tk.StringVar(value=str(initial_run_dir or ""))
        self.status_var = tk.StringVar(value="選擇分析結果資料夾後，可逐題對照 PDF 頁面與 OCR 原文")
        self.questions: list[dict] = []
        self.current_image = None
        self.current_image_path: Path | None = None

        self._build_ui()
        if initial_run_dir and initial_run_dir.exists():
            self.load_run_dir(initial_run_dir)

    def _build_ui(self):
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(1, weight=1)

        top = ttk.Frame(self.root, padding=12)
        top.grid(row=0, column=0, sticky="ew")
        top.columnconfigure(1, weight=1)
        ttk.Label(top, text="分析資料夾").grid(row=0, column=0, sticky="w", padx=(0, 8))
        ttk.Entry(top, textvariable=self.run_dir_var).grid(row=0, column=1, sticky="ew")
        ttk.Button(top, text="選擇", command=self.browse_run_dir).grid(row=0, column=2, padx=(8, 0))
        ttk.Button(top, text="重新載入", command=self.reload).grid(row=0, column=3, padx=(8, 0))
        ttk.Button(top, text="開啟頁圖", command=self.open_page_image).grid(row=0, column=4, padx=(8, 0))

        body = ttk.PanedWindow(self.root, orient=tk.HORIZONTAL)
        body.grid(row=1, column=0, sticky="nsew", padx=12, pady=(0, 8))

        left = ttk.Frame(body)
        left.columnconfigure(0, weight=1)
        left.rowconfigure(1, weight=1)
        body.add(left, weight=1)
        ttk.Label(left, text="題目清單").grid(row=0, column=0, sticky="w", pady=(0, 4))
        columns = ("no", "page", "answer", "status")
        self.tree = ttk.Treeview(left, columns=columns, show="headings")
        self.tree.heading("no", text="題號")
        self.tree.heading("page", text="頁")
        self.tree.heading("answer", text="答案")
        self.tree.heading("status", text="警告")
        self.tree.column("no", width=60, anchor="center")
        self.tree.column("page", width=64, anchor="center")
        self.tree.column("answer", width=54, anchor="center")
        self.tree.column("status", width=180, anchor="w")
        self.tree.grid(row=1, column=0, sticky="nsew")
        self.tree.bind("<<TreeviewSelect>>", self.show_selected_question)

        middle = ttk.Frame(body)
        middle.columnconfigure(0, weight=1)
        middle.rowconfigure(1, weight=1)
        body.add(middle, weight=2)
        ttk.Label(middle, text="PDF 頁面預覽").grid(row=0, column=0, sticky="w", pady=(0, 4))
        self.image_canvas = tk.Canvas(middle, bg="#f5f5f5", highlightthickness=1, highlightbackground="#ddd")
        self.image_canvas.grid(row=1, column=0, sticky="nsew")

        right = ttk.Frame(body)
        right.columnconfigure(0, weight=1)
        right.rowconfigure(1, weight=1)
        right.rowconfigure(3, weight=1)
        body.add(right, weight=2)
        ttk.Label(right, text="拆題結果").grid(row=0, column=0, sticky="w", pady=(0, 4))
        self.question_text = scrolledtext.ScrolledText(right, wrap=tk.WORD, font=("Consolas", 10), height=16)
        self.question_text.grid(row=1, column=0, sticky="nsew", pady=(0, 8))
        ttk.Label(right, text="該頁 OCR 原文").grid(row=2, column=0, sticky="w", pady=(0, 4))
        self.page_text = scrolledtext.ScrolledText(right, wrap=tk.WORD, font=("Consolas", 10))
        self.page_text.grid(row=3, column=0, sticky="nsew")

        bottom = ttk.Frame(self.root, padding=(12, 0, 12, 12))
        bottom.grid(row=2, column=0, sticky="ew")
        bottom.columnconfigure(0, weight=1)
        ttk.Label(bottom, textvariable=self.status_var).grid(row=0, column=0, sticky="w")

    def browse_run_dir(self):
        path = filedialog.askdirectory(
            title="選擇 full_pdf_analysis_outputs 裡的分析結果資料夾",
            initialdir=str(DEFAULT_ANALYSIS_DIR if DEFAULT_ANALYSIS_DIR.exists() else APP_DIR),
        )
        if path:
            self.run_dir_var.set(path)
            self.load_run_dir(Path(path))

    def reload(self):
        run_dir = Path(self.run_dir_var.get().strip())
        if not run_dir.exists():
            messagebox.showwarning("資料夾不存在", "請確認分析資料夾路徑")
            return
        self.load_run_dir(run_dir)

    def load_run_dir(self, run_dir: Path):
        questions_path = run_dir / "questions.json"
        if not questions_path.exists():
            messagebox.showwarning("缺少 questions.json", "這個資料夾沒有 questions.json，請先執行拆解題目")
            return
        try:
            self.questions = json.loads(questions_path.read_text(encoding="utf-8"))
        except Exception as exc:
            messagebox.showerror("讀取失敗", str(exc))
            return
        self.run_dir_var.set(str(run_dir))
        self._refresh_tree()
        self.status_var.set(f"已載入 {len(self.questions)} 題：{questions_path}")
        if self.questions:
            first = self.tree.get_children()[0]
            self.tree.selection_set(first)
            self.tree.focus(first)
            self.show_selected_question()

    def _refresh_tree(self):
        for item in self.tree.get_children():
            self.tree.delete(item)
        for q in self.questions:
            page = q.get("source_page_start") or q.get("source_page_end") or self._attachment_page(q)
            warnings = ", ".join(q.get("warnings") or [])
            self.tree.insert(
                "",
                "end",
                values=(q.get("question_number") or "", page or "", q.get("answer") or "", warnings),
            )

    def show_selected_question(self, _event=None):
        selected = self.tree.selection()
        if not selected:
            return
        index = self.tree.index(selected[0])
        if index >= len(self.questions):
            return
        q = self.questions[index]
        page = q.get("source_page_start") or q.get("source_page_end") or self._attachment_page(q)
        self.question_text.delete("1.0", tk.END)
        self.question_text.insert("1.0", self._format_question(q))
        self.page_text.delete("1.0", tk.END)
        self.page_text.insert("1.0", self._read_page_text(page))
        self._show_page_image(page)
        self.status_var.set(f"題號 {q.get('question_number')} / 頁 {page or '未知'}")

    def _format_question(self, q: dict) -> str:
        parts = [
            f"題號：{q.get('question_number')}",
            f"頁碼：{q.get('source_page_start') or q.get('source_page_end') or self._attachment_page(q) or ''}",
            f"章節：{q.get('section_title') or q.get('source_label') or ''}",
            "",
            "【題目】",
            str(q.get("question") or "").strip(),
        ]
        options = q.get("options") or {}
        if options:
            parts.append("\n【選項】")
            for key in sorted(options):
                parts.append(f"({key}) {options[key]}")
        parts.extend([
            "",
            f"【答案】{q.get('answer') or ''}",
            "",
            "【解析】",
            str(q.get("explanation") or "").strip(),
        ])
        warnings = q.get("warnings") or []
        if warnings:
            parts.extend(["", "【警告】", "\n".join(f"- {w}" for w in warnings)])
        parts.extend(["", "【raw_text】", str(q.get("raw_text") or "").strip()])
        return "\n".join(parts)

    def _read_page_text(self, page) -> str:
        if not page:
            return "找不到來源頁碼。"
        run_dir = Path(self.run_dir_var.get().strip())
        json_path = run_dir / "pages" / f"page_{int(page):04d}.json"
        txt_path = run_dir / "pages" / f"page_{int(page):04d}.txt"
        try:
            if json_path.exists():
                data = json.loads(json_path.read_text(encoding="utf-8"))
                return str(data.get("text") or "")
            if txt_path.exists():
                return txt_path.read_text(encoding="utf-8")
        except Exception as exc:
            return f"讀取頁面文字失敗：{exc}"
        return f"找不到頁面文字：page_{int(page):04d}"

    def _show_page_image(self, page):
        self.image_canvas.delete("all")
        self.current_image = None
        self.current_image_path = None
        if not page:
            self.image_canvas.create_text(20, 20, anchor="nw", text="找不到來源頁碼")
            return
        run_dir = Path(self.run_dir_var.get().strip())
        image_path = run_dir / "page_images" / f"page_{int(page):04d}.png"
        self.current_image_path = image_path if image_path.exists() else None
        if not image_path.exists():
            self.image_canvas.create_text(
                20,
                20,
                anchor="nw",
                text="沒有頁面圖片。\n請在預處理 GUI 勾選「保存 PDF 頁面預覽圖」後重新分析。",
            )
            return
        if Image is None or ImageTk is None:
            self.image_canvas.create_text(20, 20, anchor="nw", text=f"已找到頁圖，但未安裝 Pillow：\n{image_path}")
            return
        try:
            img = Image.open(image_path)
            self.image_canvas.update_idletasks()
            canvas_w = max(300, self.image_canvas.winfo_width())
            canvas_h = max(300, self.image_canvas.winfo_height())
            scale = min(canvas_w / img.width, canvas_h / img.height)
            size = (max(1, int(img.width * scale)), max(1, int(img.height * scale)))
            resized = img.resize(size)
            self.current_image = ImageTk.PhotoImage(resized)
            self.image_canvas.create_image(canvas_w // 2, canvas_h // 2, image=self.current_image, anchor="center")
        except Exception as exc:
            self.image_canvas.create_text(20, 20, anchor="nw", text=f"頁圖載入失敗：{exc}")

    def open_page_image(self):
        if not self.current_image_path or not self.current_image_path.exists():
            messagebox.showwarning("沒有頁圖", "目前題目沒有對應頁圖")
            return
        try:
            import os

            os.startfile(str(self.current_image_path))
        except Exception as exc:
            messagebox.showerror("開啟失敗", str(exc))

    @staticmethod
    def _attachment_page(q: dict):
        attachments = q.get("attachments") or []
        for item in attachments:
            page = item.get("page") if isinstance(item, dict) else None
            if page:
                return page
        return None


def main():
    root = tk.Tk()
    QuestionPreviewGui(root)
    root.mainloop()


if __name__ == "__main__":
    main()
