"""
Build a Smart Books import package from an existing full PDF analysis run.

Input: a run directory created by analyze_full_pdf.py.
Output:
- smart_book_package.json for Manus /admin/smart-books import
- pages_txt/page_0001.txt and pages_md/page_0001.md
- chapters_txt/chapter_001.txt and chapters_md/chapter_001.md when TOC sections exist
"""

import argparse
import json
import re
from pathlib import Path
from typing import Dict, List, Optional


TITLE_LEVEL_PATTERNS = [
    (1, re.compile(r"^第[零〇一二三四五六七八九十百千\d]+[篇部編]")),
    (2, re.compile(r"^第[零〇一二三四五六七八九十百千\d]+章")),
    (3, re.compile(r"^第[零〇一二三四五六七八九十百千\d]+節")),
]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export a Manus Smart Books import package from OCR analysis output.")
    parser.add_argument("run_dir", nargs="?", help="Path to full_pdf_analysis_outputs/... run directory.")
    parser.add_argument("--title", default=None, help="Book title to store in the package metadata.")
    parser.add_argument("--output-dir", default=None, help="Output directory. Defaults to <run_dir>/smart_book_package.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    run_dir = Path(args.run_dir) if args.run_dir else choose_run_dir()
    if not run_dir:
      print("No folder selected.")
      return 1
    if not run_dir.exists():
      print(f"Run directory not found: {run_dir}")
      return 2

    analysis_path = run_dir / "analysis.json"
    manifest_path = run_dir / "manifest.json"
    if not analysis_path.exists():
      print(f"analysis.json not found: {analysis_path}")
      return 2

    analysis = read_json(analysis_path)
    manifest = read_json(manifest_path) if manifest_path.exists() else {}
    output_dir = Path(args.output_dir) if args.output_dir else run_dir / "smart_book_package"
    pages_txt_dir = output_dir / "pages_txt"
    pages_md_dir = output_dir / "pages_md"
    chapters_txt_dir = output_dir / "chapters_txt"
    chapters_md_dir = output_dir / "chapters_md"
    for directory in [pages_txt_dir, pages_md_dir, chapters_txt_dir, chapters_md_dir]:
        directory.mkdir(parents=True, exist_ok=True)

    pages = load_pages(run_dir)
    toc_sections = analysis.get("toc_sections") or infer_toc_sections_from_pages(pages)
    chapters = build_chapters(toc_sections, pages)
    prepared_chapter_aids = load_prepared_chapter_aids(run_dir)
    page_items = []
    for page in pages:
        page_number = int(page["page"])
        text = page["text"].strip()
        markdown = page_to_markdown(page_number, text)
        txt_path = pages_txt_dir / f"page_{page_number:04d}.txt"
        md_path = pages_md_dir / f"page_{page_number:04d}.md"
        txt_path.write_text(text, encoding="utf-8")
        md_path.write_text(markdown, encoding="utf-8")
        page_items.append({
            "page": page_number,
            "text": text,
            "markdown": markdown,
            "txt_file": str(txt_path.relative_to(output_dir)).replace("\\", "/"),
            "md_file": str(md_path.relative_to(output_dir)).replace("\\", "/"),
        })

    for index, chapter in enumerate(chapters, 1):
        chapter_pages = [page for page in pages if int(chapter["startPage"]) <= int(page["page"]) <= int(chapter["endPage"])]
        chapter_text = "\n\n".join(page["text"].strip() for page in chapter_pages if page["text"].strip())
        chapter_md = f"# {chapter['title']}\n\n" + "\n\n".join(
            page_to_markdown(int(page["page"]), page["text"].strip()) for page in chapter_pages if page["text"].strip()
        )
        txt_path = chapters_txt_dir / f"chapter_{index:03d}.txt"
        md_path = chapters_md_dir / f"chapter_{index:03d}.md"
        txt_path.write_text(chapter_text, encoding="utf-8")
        md_path.write_text(chapter_md.strip() + "\n", encoding="utf-8")
        chapter["txt_file"] = str(txt_path.relative_to(output_dir)).replace("\\", "/")
        chapter["md_file"] = str(md_path.relative_to(output_dir)).replace("\\", "/")

    package = {
        "schema": "ibrain.smart_book.local_package.v1",
        "metadata": {
            "title": args.title or manifest.get("pdf_name") or run_dir.name,
            "source_pdf": manifest.get("source_pdf"),
            "total_pdf_pages": manifest.get("total_pdf_pages"),
            "page_selection": manifest.get("page_selection"),
            "exported_from": str(run_dir),
        },
        "chapters": chapters,
        "pages": page_items,
        "preparedChapterAids": prepared_chapter_aids,
    }
    write_json(output_dir / "smart_book_package.json", package)

    print(f"Exported: {output_dir}")
    print(f"Pages: {len(page_items)}")
    print(f"Chapters: {len(chapters)}")
    print(f"Prepared chapter aids: {len(prepared_chapter_aids)}")
    print(f"Upload this file in Manus: {output_dir / 'smart_book_package.json'}")
    return 0


def choose_run_dir() -> Optional[Path]:
    try:
        import tkinter as tk
        from tkinter import filedialog
    except Exception:
        print("Please pass a run folder path, e.g. full_pdf_analysis_outputs\\my_book_p1-20")
        return None

    initial_dir = Path(__file__).resolve().parent / "full_pdf_analysis_outputs"
    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    selected = filedialog.askdirectory(
        title="選擇 analyze_full_pdf.py 產生的分析結果資料夾",
        initialdir=str(initial_dir if initial_dir.exists() else Path.cwd()),
    )
    root.destroy()
    return Path(selected) if selected else None


def load_pages(run_dir: Path) -> List[Dict[str, object]]:
    pages_dir = run_dir / "pages"
    pages: List[Dict[str, object]] = []
    for page_json in sorted(pages_dir.glob("page_*.json")):
        record = read_json(page_json)
        if not record.get("success"):
            continue
        page_number = int(record.get("page_number") or page_json.stem.split("_")[-1])
        text = str(record.get("text") or "")
        pages.append({"page": page_number, "text": text})
    if pages:
        return pages

    for page_txt in sorted(pages_dir.glob("page_*.txt")):
        page_number = int(page_txt.stem.split("_")[-1])
        pages.append({"page": page_number, "text": page_txt.read_text(encoding="utf-8")})
    return pages


def load_prepared_chapter_aids(run_dir: Path) -> List[Dict[str, object]]:
    candidates = [
        run_dir / "smart_book_package" / "prepared_chapter_aids.json",
        run_dir / "prepared_chapter_aids.json",
    ]
    for path in candidates:
        if not path.exists():
            continue
        try:
            data = read_json(path)
        except Exception:
            continue
        if isinstance(data, list):
            return [item for item in data if isinstance(item, dict) and not item.get("error")]
        if isinstance(data, dict) and isinstance(data.get("preparedChapterAids"), list):
            return [item for item in data["preparedChapterAids"] if isinstance(item, dict) and not item.get("error")]
    return []


def infer_toc_sections_from_pages(pages: List[Dict[str, object]]) -> List[Dict[str, object]]:
    try:
        from analyze_full_pdf import extract_toc_sections
    except Exception:
        return []
    analysis_pages = [
        {
            "page_number": int(page["page"]),
            "success": True,
            "text": str(page.get("text") or ""),
        }
        for page in pages
    ]
    return extract_toc_sections(analysis_pages)


def detect_title_level(title: str) -> int:
    compact = re.sub(r"\s+", "", title)
    for level, pattern in TITLE_LEVEL_PATTERNS:
        if pattern.match(compact):
            return level
    return 2


def build_chapter_item(
    section: Dict[str, object],
    item_number: int,
    sort_order: int,
    start: int,
    end: int,
) -> Dict[str, object]:
    title = str(section.get("title") or section.get("source_label") or "").strip()
    return {
        "chapterNumber": item_number,
        "title": title,
        "startPage": start,
        "endPage": end,
        "sortOrder": sort_order,
        "tocCode": section.get("toc_code") or section.get("tocCode"),
    }


def build_chapters(sections: List[Dict[str, object]], pages: List[Dict[str, object]]) -> List[Dict[str, object]]:
    if not sections:
        return []
    available_pages = sorted(int(page["page"]) for page in pages)
    min_page = min(available_pages) if available_pages else 1
    max_page = max(available_pages) if available_pages else 1

    def resolved_page(item: Dict[str, object]) -> int:
        raw = item.get("pdf_page_start") or item.get("startPage")
        if raw is None and not (item.get("toc_code") or item.get("tocCode")):
            raw = item.get("printed_page_start")
        try:
            return int(raw) if raw not in (None, "") else 0
        except (TypeError, ValueError):
            return 0

    flat_items: List[Dict[str, object]] = []
    for index, section in enumerate(sections):
        title = str(section.get("title") or section.get("source_label") or "").strip()
        if not title:
            continue
        start = resolved_page(section)
        next_section = sections[index + 1] if index + 1 < len(sections) else None
        next_start = 0
        if next_section:
            next_start = resolved_page(next_section)
        try:
            raw_end = section.get("pdf_page_end") or section.get("endPage")
            end = int(raw_end) if raw_end not in (None, "") else ((next_start - 1) if next_start > 0 else start)
        except (TypeError, ValueError):
            end = start
        if start > 0:
            start = clamp(start, min_page, max_page)
            end = clamp(max(start, end), min_page, max_page)
        else:
            # Manus deployments may still validate page ranges as >= 1.
            # Keep tocCode for later recalculation, but use a harmless placeholder page.
            start = 1
            end = 1
        item = build_chapter_item(section, len(flat_items) + 1, len(flat_items), start, end)
        item["_level"] = detect_title_level(title)
        flat_items.append(item)

    if not flat_items:
        return []

    levels = {int(item.get("_level") or 2) for item in flat_items}
    top_level = min(levels)
    chapters: List[Dict[str, object]] = []
    stack: List[Dict[str, object]] = []

    for item in flat_items:
        level = int(item.get("_level") or top_level)
        while stack and int(stack[-1].get("_level") or top_level) >= level:
            stack.pop()

        if level <= top_level or not stack:
            item["chapterNumber"] = len(chapters) + 1
            item["sortOrder"] = len(chapters)
            item["sections"] = []
            chapters.append(item)
        else:
            parent = stack[-1]
            child_sections = parent.setdefault("sections", [])
            item["sectionNumber"] = len(child_sections) + 1
            item["sortOrder"] = len(child_sections)
            item["sections"] = []
            child_sections.append(item)
        stack.append(item)

    strip_export_helpers(chapters)
    return chapters


def strip_export_helpers(items: List[Dict[str, object]], root: bool = True) -> None:
    for item in items:
        item.pop("_level", None)
        if not root:
            item.pop("chapterNumber", None)
        child_sections = item.get("sections")
        if isinstance(child_sections, list) and child_sections:
            strip_export_helpers(child_sections, root=False)
        else:
            item.pop("sections", None)


def page_to_markdown(page_number: int, text: str) -> str:
    lines = [line.rstrip() for line in text.splitlines()]
    cleaned = "\n".join(lines).strip()
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return f"# Page {page_number}\n\n{cleaned}\n"


def clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def read_json(path: Path) -> Dict[str, object]:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
