"""
Resumable full-PDF OCR and question analysis.

This script is intentionally batch-oriented. It OCRs one page at a time,
writes page results immediately, then parses all collected page text into
question JSON. If the run is interrupted, run the same command again with
--resume to continue from existing page files.
"""

import argparse
import html
import json
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from pdf2image import convert_from_path
from PyPDF2 import PdfReader

from modules.ocr_processor import OCRFormat, OCRProcessor
from modules.question_parser import parse_questions


APP_DIR = Path(__file__).resolve().parent
DEFAULT_OUTPUT_DIR = APP_DIR / "full_pdf_analysis_outputs"
HTML_TR_RE = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
HTML_TD_RE = re.compile(r"<t[dh]\b[^>]*>(.*?)</t[dh]>", re.IGNORECASE | re.DOTALL)
TOC_LINE_RE = re.compile(r"^\s*(?P<title>.+?)\s*(?:\.{2,}|…+|\s{2,})\s*(?P<page>(?:\d\s*){1,4})\s*$")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Analyze a full PDF with local OCR and question splitting.")
    parser.add_argument("pdf", help="Path to the PDF file.")
    parser.add_argument("--ocr-url", default="http://localhost:8000", help="OCR service URL.")
    parser.add_argument("--start-page", type=int, default=1, help="First PDF page to process.")
    parser.add_argument("--end-page", type=int, default=None, help="Last PDF page to process. Defaults to PDF page count.")
    parser.add_argument("--pages", default=None, help="Page selection, e.g. 3-5,10,18-20. Overrides start/end.")
    parser.add_argument(
        "--mode",
        choices=["auto", "mcq", "essay", "page"],
        default="auto",
        help="Analysis mode. auto/mcq parses questions; essay/page preserve page-level records.",
    )
    parser.add_argument("--save-page-images", action="store_true", help="Save rendered page PNG attachments.")
    parser.add_argument("--dpi", type=int, default=100, help="PDF render DPI.")
    parser.add_argument("--timeout", type=int, default=900, help="OCR request timeout in seconds.")
    parser.add_argument("--max-tokens", type=int, default=4096, help="Max output tokens per page.")
    parser.add_argument("--sleep-between-pages", type=int, default=0, help="Seconds to rest after each OCR page.")
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIR), help="Output directory.")
    parser.add_argument("--run-label", default=None, help="Force a stable output page label, e.g. p3-298.")
    parser.add_argument("--resume", action="store_true", help="Reuse successful page OCR files if they already exist.")
    parser.add_argument("--skip-ocr", action="store_true", help="Only rebuild analysis JSON from existing page files.")
    return parser.parse_args()


def main() -> int:
    run_started_dt = datetime.now()
    run_started_perf = time.perf_counter()
    args = parse_args()
    pdf_path = Path(args.pdf)
    if not pdf_path.exists():
        print(f"PDF not found: {pdf_path}", file=sys.stderr)
        return 2

    total_pages = len(PdfReader(str(pdf_path)).pages)
    try:
        page_numbers = select_pages(args, total_pages)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    if not page_numbers:
        print("No pages selected.", file=sys.stderr)
        return 2

    page_label = args.run_label or page_selection_label(page_numbers)
    run_dir = make_run_dir(Path(args.output_dir), pdf_path, page_label)
    pages_dir = run_dir / "pages"
    images_dir = run_dir / "page_images"
    pages_dir.mkdir(parents=True, exist_ok=True)
    if args.save_page_images:
        images_dir.mkdir(parents=True, exist_ok=True)

    manifest = {
        "source_pdf": str(pdf_path),
        "pdf_name": pdf_path.name,
        "total_pdf_pages": total_pages,
        "pages": page_numbers,
        "page_selection": page_label,
        "mode": args.mode,
        "save_page_images": args.save_page_images,
        "dpi": args.dpi,
        "sleep_between_pages": args.sleep_between_pages,
        "ocr_url": args.ocr_url,
        "started_at": run_started_dt.isoformat(timespec="seconds"),
        "run_dir": str(run_dir),
    }
    write_json(run_dir / "manifest.json", manifest)

    if not args.skip_ocr:
        processor = OCRProcessor(
            ocr_url=args.ocr_url,
            timeout=args.timeout,
            max_retries=1,
            retry_delay=2,
            dpi=args.dpi,
            max_tokens=args.max_tokens,
        )
        if not processor.check_service():
            print(f"OCR service is not reachable: {args.ocr_url}", file=sys.stderr)
            return 3

        for current_index, page_number in enumerate(page_numbers, 1):
            page_json = pages_dir / f"page_{page_number:04d}.json"
            if args.resume and is_successful_page(page_json):
                print(f"[skip] page {page_number}: existing successful OCR")
                if args.save_page_images:
                    save_page_image(pdf_path, images_dir, page_number, args.dpi)
                continue

            if args.save_page_images:
                save_page_image(pdf_path, images_dir, page_number, args.dpi)

            print(f"[ocr] page {page_number} ({current_index}/{len(page_numbers)})")
            started = time.time()
            result = processor.process_file(
                str(pdf_path),
                [OCRFormat.TEXT],
                page_range=(page_number, page_number),
            )
            page_record = build_page_record(page_number, result, started)
            write_json(page_json, page_record)
            (pages_dir / f"page_{page_number:04d}.txt").write_text(
                page_record.get("text", ""),
                encoding="utf-8",
            )

            if page_record["success"]:
                print(f"      ok, chars={len(page_record.get('text', ''))}, seconds={page_record['seconds']:.1f}")
            else:
                print(f"      failed: {page_record.get('error')}")

            if args.sleep_between_pages > 0 and current_index < len(page_numbers):
                print(f"      low-load rest: {args.sleep_between_pages}s")
                time.sleep(args.sleep_between_pages)

    completed_at = datetime.now()
    elapsed_seconds = time.perf_counter() - run_started_perf
    analysis = build_analysis(
        pdf_path,
        run_dir,
        pages_dir,
        page_numbers,
        args.mode,
        args.save_page_images,
        run_started_dt,
        completed_at,
        elapsed_seconds,
    )
    write_json(run_dir / "analysis.json", analysis)
    write_json(run_dir / "questions.json", analysis["questions"])
    write_json(run_dir / "page_items.json", analysis["page_items"])
    (run_dir / "all_pages.txt").write_text(analysis["combined_text"], encoding="utf-8")

    print()
    print(f"Analysis done: {run_dir}")
    print(f"Pages: {analysis['summary']['successful_pages']} successful, {analysis['summary']['failed_pages']} failed")
    print(f"Questions: {analysis['summary']['questions']}, warnings: {analysis['summary']['questions_with_warnings']}")
    print(f"Elapsed: {format_duration(elapsed_seconds)}")
    return 0


def select_pages(args: argparse.Namespace, total_pages: int) -> List[int]:
    if args.pages:
        return parse_page_selection(args.pages, total_pages)
    start_page = max(1, args.start_page)
    end_page = min(args.end_page or total_pages, total_pages)
    if end_page < start_page:
        return []
    return list(range(start_page, end_page + 1))


def parse_page_selection(selection: str, total_pages: int) -> List[int]:
    pages = set()
    for part in selection.replace(" ", "").split(","):
        if not part:
            continue
        if "-" in part:
            start_raw, end_raw = part.split("-", 1)
            start = int(start_raw)
            end = int(end_raw)
            if end < start:
                raise ValueError(f"Invalid page range: {part}")
            pages.update(range(start, end + 1))
        else:
            pages.add(int(part))
    return sorted(page for page in pages if 1 <= page <= total_pages)


def format_duration(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours:
        return f"{hours}h {minutes}m {secs}s"
    if minutes:
        return f"{minutes}m {secs}s"
    return f"{secs}s"


def page_selection_label(page_numbers: List[int]) -> str:
    if not page_numbers:
        return "none"
    if page_numbers == list(range(page_numbers[0], page_numbers[-1] + 1)):
        return f"p{page_numbers[0]}-{page_numbers[-1]}"
    if len(page_numbers) <= 8:
        return "p" + "_".join(str(page) for page in page_numbers)
    return f"p{page_numbers[0]}-{page_numbers[-1]}_custom{len(page_numbers)}"


def make_run_dir(output_dir: Path, pdf_path: Path, page_label: str) -> Path:
    safe_name = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in pdf_path.stem)[:80]
    return output_dir / f"{safe_name}_{page_label}"


def is_successful_page(page_json: Path) -> bool:
    if not page_json.exists():
        return False
    try:
        data = json.loads(page_json.read_text(encoding="utf-8"))
        return bool(data.get("success")) and bool((data.get("text") or "").strip())
    except Exception:
        return False


def build_page_record(page_number: int, result: Dict[str, object], started: float) -> Dict[str, object]:
    text = ""
    error: Optional[str] = None
    success = bool(result.get("success"))

    pages = result.get("pages") or []
    if pages:
        page = pages[0]
        text = page.get("text", "") or ""
        success = bool(page.get("success"))
        error = page.get("error")
    elif not success:
        error = result.get("error")

    return {
        "page_number": page_number,
        "success": success,
        "text": text,
        "error": error,
        "seconds": round(time.time() - started, 2),
        "processed_at": datetime.now().isoformat(timespec="seconds"),
    }


def build_analysis(
    pdf_path: Path,
    run_dir: Path,
    pages_dir: Path,
    page_numbers: List[int],
    mode: str,
    include_page_images: bool,
    started_at: datetime,
    completed_at: datetime,
    elapsed_seconds: float,
) -> Dict[str, object]:
    page_records = load_page_records(pages_dir, page_numbers)
    successful_pages = [p for p in page_records if p.get("success")]
    failed_pages = [p for p in page_records if not p.get("success")]
    combined_text = "\n\n".join(p.get("text", "") for p in successful_pages if p.get("text"))
    questions: List[Dict[str, object]]
    page_items: List[Dict[str, object]] = []

    if mode in ("auto", "mcq"):
        questions = [q.to_dict() for q in parse_questions(combined_text)]
        annotate_question_pages(questions, successful_pages)
        toc_sections = extract_toc_sections(successful_pages)
        annotate_question_sections(questions, toc_sections)
        if include_page_images:
            attach_page_images(questions)
    else:
        questions = []
        toc_sections = extract_toc_sections(successful_pages)
        page_items = build_page_items(successful_pages, mode, include_page_images)

    ocr_seconds = sum(float(p.get("seconds") or 0) for p in successful_pages)
    avg_success_seconds = ocr_seconds / len(successful_pages) if successful_pages else 0.0

    summary = {
        "successful_pages": len(successful_pages),
        "failed_pages": len(failed_pages),
        "mode": mode,
        "questions": len(questions),
        "questions_with_warnings": sum(1 for q in questions if q.get("warnings")),
        "toc_sections": len(toc_sections),
        "page_items": len(page_items),
    }

    return {
        "source_pdf": str(pdf_path),
        "run_dir": str(run_dir),
        "mode": mode,
        "timing": {
            "started_at": started_at.isoformat(timespec="seconds"),
            "completed_at": completed_at.isoformat(timespec="seconds"),
            "elapsed_seconds": round(elapsed_seconds, 3),
            "elapsed_human": format_duration(elapsed_seconds),
            "ocr_success_seconds": round(ocr_seconds, 3),
            "avg_success_page_seconds": round(avg_success_seconds, 3),
        },
        "summary": summary,
        "pages": page_records,
        "toc_sections": toc_sections,
        "page_items": page_items,
        "questions": questions,
        "combined_text": combined_text,
    }


def load_page_records(pages_dir: Path, page_numbers: List[int]) -> List[Dict[str, object]]:
    records: List[Dict[str, object]] = []
    for page_number in page_numbers:
        page_json = pages_dir / f"page_{page_number:04d}.json"
        if not page_json.exists():
            records.append({
                "page_number": page_number,
                "success": False,
                "text": "",
                "error": "not processed",
            })
            continue
        records.append(json.loads(page_json.read_text(encoding="utf-8")))
    return records


def annotate_question_pages(questions: List[Dict[str, object]], pages: List[Dict[str, object]]) -> None:
    for question in questions:
        needle = (question.get("question") or "").strip()[:30]
        if not needle:
            continue
        matching_pages = [
            p["page_number"]
            for p in pages
            if needle in (p.get("text") or "")
        ]
        if matching_pages:
            question["source_page_start"] = min(matching_pages)
            question["source_page_end"] = max(matching_pages)


def extract_toc_sections(pages: List[Dict[str, object]]) -> List[Dict[str, object]]:
    sections: List[Dict[str, object]] = []
    seen = set()
    table_toc_pages = find_table_toc_pages(pages)

    for page in pages:
        text = page.get("text") or ""
        page_number = page.get("page_number")
        if int(page_number or 0) in table_toc_pages:
            for title, page_label in extract_toc_table_rows(str(text)):
                add_toc_section(sections, seen, title, page_label, page_number)
        for raw_line in str(text).splitlines():
            line = normalize_toc_line(raw_line)
            match = TOC_LINE_RE.match(line)
            if not match:
                continue
            add_toc_section(sections, seen, match.group("title"), match.group("page"), page.get("page_number"))

    resolve_toc_pdf_pages(sections, pages)
    sections.sort(key=lambda item: int(item.get("_sort_key") or item.get("pdf_page_start") or item.get("printed_page_start") or 0))
    for section in sections:
        section.pop("_sort_key", None)
    return sections


def find_table_toc_pages(pages: List[Dict[str, object]]) -> set[int]:
    marker_pages = []
    available_pages = []
    for page in pages:
        try:
            page_number = int(page.get("page_number") or 0)
        except Exception:
            continue
        text = str(page.get("text") or "")
        available_pages.append(page_number)
        if re.search(r"CONTENTS|目\s*錄|目录", text, re.IGNORECASE):
            marker_pages.append(page_number)
    if marker_pages:
        start = min(marker_pages)
        return {page for page in available_pages if start <= page <= start + 4}
    return {page for page in available_pages if page <= 5}


def extract_toc_table_rows(text: str) -> List[tuple[str, str]]:
    rows: List[tuple[str, str]] = []
    if "<tr" not in text.lower() or "<td" not in text.lower():
        return rows
    for row in HTML_TR_RE.findall(text):
        cells = [strip_html(cell) for cell in HTML_TD_RE.findall(row)]
        if len(cells) < 2:
            continue
        title = cells[0]
        page_label = cells[-1]
        if title and page_label:
            rows.append((title, page_label))
    return rows


def add_toc_section(
    sections: List[Dict[str, object]],
    seen: set,
    raw_title: str,
    raw_page_label: str,
    toc_page: object,
) -> None:
    title = clean_toc_title(raw_title)
    page_label = normalize_toc_page_label(raw_page_label)
    if not title or not page_label:
        return
    if len(title) < 2 or len(title) > 100:
        return
    if re.match(r"^\d{1,3}[\.\)]", title):
        return

    printed_page = int(page_label) if page_label.isdigit() else None
    sort_key = printed_page if printed_page is not None else toc_code_sort_key(page_label)
    if sort_key <= 0:
        return

    key = (title, page_label)
    if key in seen:
        return
    seen.add(key)

    section: Dict[str, object] = {
        "title": title,
        "source_label": title,
        "toc_page": toc_page,
        "toc_code": page_label,
        "_sort_key": sort_key,
    }
    if printed_page is not None:
        section["printed_page_start"] = printed_page
    sections.append(section)


def resolve_toc_pdf_pages(sections: List[Dict[str, object]], pages: List[Dict[str, object]]) -> None:
    if not sections:
        return
    searchable_pages = [
        (int(page.get("page_number") or 0), str(page.get("text") or ""))
        for page in pages
        if page.get("success") and page.get("text")
    ]
    max_toc_page = max((int(section.get("toc_page") or 0) for section in sections), default=0)
    for section in sections:
        code = str(section.get("toc_code") or "").strip()
        if not code or code.isdigit():
            continue
        pattern = re.compile(rf"(?<!\d){re.escape(code)}(?!\d)")
        for page_number, text in searchable_pages:
            if page_number <= max_toc_page:
                continue
            if pattern.search(text):
                section["pdf_page_start"] = page_number
                break


def strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_toc_page_label(value: str) -> str:
    value = strip_html(value)
    value = value.replace("－", "-").replace("—", "-").replace("–", "-")
    value = re.sub(r"\s+", "", value)
    match = re.search(r"\d{1,3}(?:-\d{1,3})?|\d{1,4}", value)
    return match.group(0) if match else ""


def toc_code_sort_key(code: str) -> int:
    parts = [int(part) for part in re.findall(r"\d+", code)]
    if not parts:
        return 0
    if len(parts) == 1:
        return parts[0]
    return parts[0] * 10000 + parts[1]


def normalize_toc_line(line: str) -> str:
    line = line.replace("\u3000", " ")
    line = re.sub(r"[·•‧]", ".", line)
    line = re.sub(r"\s+", " ", line).strip()
    return line


def clean_toc_title(title: str) -> str:
    title = re.sub(r"\s*\.{2,}\s*$", "", title).strip()
    title = re.sub(r"^[\-\*\u2022\s]+", "", title).strip()
    title = re.sub(r"\s+", "", title)
    if title.upper() in {"CONTENTS"} or title in {"目錄", "目次", "自序"}:
        return ""
    return title


def annotate_question_sections(questions: List[Dict[str, object]], sections: List[Dict[str, object]]) -> None:
    if not questions or not sections:
        return

    question_pages = [
        int(page)
        for question in questions
        for page in [question.get("source_page_start") or question.get("source_page_end")]
        if isinstance(page, int)
    ]
    if not question_pages:
        return

    offset = min(question_pages) - int(sections[0]["printed_page_start"])
    physical_sections: List[Dict[str, object]] = []
    for index, section in enumerate(sections):
        physical_start = int(section["printed_page_start"]) + offset
        next_start = (
            int(sections[index + 1]["printed_page_start"]) + offset
            if index + 1 < len(sections)
            else None
        )
        physical_end = next_start - 1 if next_start is not None else None
        enriched = dict(section)
        enriched["pdf_page_start"] = physical_start
        enriched["pdf_page_end"] = physical_end
        physical_sections.append(enriched)

    sections[:] = physical_sections

    for question in questions:
        page = question.get("source_page_start") or question.get("source_page_end")
        if not isinstance(page, int):
            continue
        section = find_section_for_page(page, physical_sections)
        if not section:
            continue
        question["section_title"] = section["title"]
        question["source_label"] = section["source_label"]
        question["section_page_start"] = section["pdf_page_start"]
        if section.get("pdf_page_end") is not None:
            question["section_page_end"] = section["pdf_page_end"]


def find_section_for_page(page: int, sections: List[Dict[str, object]]) -> Optional[Dict[str, object]]:
    for section in sections:
        start = int(section["pdf_page_start"])
        end = section.get("pdf_page_end")
        if page >= start and (end is None or page <= int(end)):
            return section
    return None


def attach_page_images(questions: List[Dict[str, object]]) -> None:
    for question in questions:
        start = question.get("source_page_start")
        end = question.get("source_page_end") or start
        if not start:
            continue
        attachments = []
        for page_number in range(int(start), int(end) + 1):
            attachments.append({
                "kind": "page_image",
                "page": page_number,
                "path": f"page_images/page_{page_number:04d}.png",
            })
        question["attachments"] = attachments


def build_page_items(
    pages: List[Dict[str, object]],
    mode: str,
    include_page_images: bool,
) -> List[Dict[str, object]]:
    items = []
    for page in pages:
        page_number = page["page_number"]
        item = {
            "type": "essay" if mode == "essay" else "page",
            "page_number": page_number,
            "text": page.get("text", ""),
            "warnings": [],
        }
        if include_page_images:
            item["attachments"] = [{
                "kind": "page_image",
                "page": page_number,
                "path": f"page_images/page_{page_number:04d}.png",
            }]
        items.append(item)
    return items


def save_page_image(pdf_path: Path, images_dir: Path, page_number: int, dpi: int) -> Path:
    image_path = images_dir / f"page_{page_number:04d}.png"
    if image_path.exists():
        return image_path
    images = convert_from_path(str(pdf_path), dpi=dpi, first_page=page_number, last_page=page_number)
    images[0].save(image_path, "PNG")
    return image_path


def write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
