"""
Generate prepared chapter aids for Smart Books from a local analysis run.

The output is designed to be included in smart_book_package.json and imported
into Manus so student quick buttons can read cached content without spending AI
tokens at question time.
"""

import argparse
import json
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional


DEFAULT_BASE_URL = "http://localhost:11434/v1/chat/completions"
DEFAULT_MODEL = "qwen2.5:14b"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate prepared chapter summaries and exam aids.")
    parser.add_argument("run_dir", help="Path to full_pdf_analysis_outputs/... run directory.")
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL, help="OpenAI-compatible chat completions URL.")
    parser.add_argument("--model", default=DEFAULT_MODEL, help="Local LLM model name.")
    parser.add_argument("--timeout", type=int, default=900, help="Request timeout in seconds.")
    parser.add_argument("--sleep", type=int, default=10, help="Seconds to rest between chapters.")
    parser.add_argument("--max-chars", type=int, default=18000, help="Max chapter text characters sent to the model.")
    parser.add_argument("--overwrite", action="store_true", help="Regenerate existing chapter aids.")
    parser.add_argument("--limit", type=int, default=0, help="Only process the first N chapters. 0 means all.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    run_dir = Path(args.run_dir)
    if not run_dir.exists():
        print(f"Run directory not found: {run_dir}")
        return 2

    package_dir = run_dir / "smart_book_package"
    package_path = package_dir / "smart_book_package.json"
    if not package_path.exists():
        print(f"Package not found: {package_path}")
        print("Run export_smart_book_package.py first.")
        return 2

    package = read_json(package_path)
    chapters = package.get("chapters") or []
    pages = package.get("pages") or []
    if not chapters:
        print("No chapters found in package. Generate/import outline first.")
        return 2
    if not pages:
        print("No pages found in package. Run page OCR first.")
        return 2

    output_path = package_dir / "prepared_chapter_aids.json"
    existing = read_json(output_path) if output_path.exists() else []
    existing_by_key = {aid_key(item): item for item in existing if aid_key(item) and not item.get("error")}

    selected_chapters = chapters[: args.limit] if args.limit > 0 else chapters
    results: List[Dict[str, object]] = []
    generated = 0
    skipped = 0
    failed = 0

    for index, chapter in enumerate(selected_chapters, 1):
        key = aid_key(chapter)
        if key in existing_by_key and not args.overwrite:
            results.append(existing_by_key[key])
            skipped += 1
            print(f"[skip] {index}/{len(selected_chapters)} {chapter.get('title')}")
            continue

        title = str(chapter.get("title") or f"Chapter {index}")
        chapter_text = collect_chapter_text(chapter, pages, package_dir, args.max_chars)
        if not chapter_text.strip():
            failed += 1
            results.append({
                "chapterNumber": chapter.get("chapterNumber"),
                "title": title,
                "startPage": chapter.get("startPage"),
                "endPage": chapter.get("endPage"),
                "error": "empty chapter text",
            })
            print(f"[fail] {title}: empty chapter text")
            continue

        print(f"[llm] {index}/{len(selected_chapters)} {title}")
        try:
            aid = call_llm(
                base_url=args.base_url,
                model=args.model,
                timeout=args.timeout,
                chapter=chapter,
                chapter_text=chapter_text,
            )
            aid.update({
                "chapterNumber": chapter.get("chapterNumber"),
                "title": title,
                "startPage": chapter.get("startPage"),
                "endPage": chapter.get("endPage"),
            })
            results.append(aid)
            generated += 1
            write_json(output_path, merge_existing(existing, results))
            print(f"      ok, summary chars={len(str(aid.get('summary') or ''))}")
        except Exception as exc:
            failed += 1
            results.append({
                "chapterNumber": chapter.get("chapterNumber"),
                "title": title,
                "startPage": chapter.get("startPage"),
                "endPage": chapter.get("endPage"),
                "error": str(exc),
            })
            write_json(output_path, merge_existing(existing, results))
            print(f"      failed: {exc}")

        if args.sleep > 0 and index < len(selected_chapters):
            time.sleep(args.sleep)

    merged = merge_existing(existing, results)
    write_json(output_path, merged)
    package["preparedChapterAids"] = [item for item in merged if not item.get("error")]
    write_json(package_path, package)

    print()
    print(f"Prepared aids: {output_path}")
    print(f"Generated: {generated}, skipped: {skipped}, failed: {failed}")
    print(f"Updated package: {package_path}")
    return 0 if failed == 0 else 1


def aid_key(item: Dict[str, object]) -> str:
    chapter_number = item.get("chapterNumber")
    title = str(item.get("title") or "").strip()
    start = item.get("startPage")
    return f"{chapter_number}|{start}|{title}"


def merge_existing(existing: List[Dict[str, object]], new_items: List[Dict[str, object]]) -> List[Dict[str, object]]:
    merged: Dict[str, Dict[str, object]] = {}
    for item in existing:
        key = aid_key(item)
        if key:
            merged[key] = item
    for item in new_items:
        key = aid_key(item)
        if key:
            merged[key] = item
    return list(merged.values())


def collect_chapter_text(chapter: Dict[str, object], pages: List[Dict[str, object]], package_dir: Path, max_chars: int) -> str:
    start = int(chapter.get("startPage") or 1)
    end = int(chapter.get("endPage") or start)
    chunks: List[str] = []
    for page in pages:
        page_number = int(page.get("page") or 0)
        if page_number < start or page_number > end:
            continue
        text = str(page.get("markdown") or page.get("text") or "").strip()
        md_file = page.get("md_file")
        txt_file = page.get("txt_file")
        if not text and md_file:
            text = read_optional(package_dir / str(md_file))
        if not text and txt_file:
            text = read_optional(package_dir / str(txt_file))
        if text:
            chunks.append(f"\n\n[Page {page_number}]\n{text}")
        if sum(len(chunk) for chunk in chunks) >= max_chars:
            break
    return "\n".join(chunks)[:max_chars]


def call_llm(base_url: str, model: str, timeout: int, chapter: Dict[str, object], chapter_text: str) -> Dict[str, object]:
    title = str(chapter.get("title") or "")
    prompt = f"""
你是一位台灣考試用書編輯與補教老師。請根據下列章節內容，預先生成學生可直接複習的輔助內容。

章節：{title}
頁碼：{chapter.get("startPage")} - {chapter.get("endPage")}

請只回傳 JSON，格式如下：
{{
  "summary": "本章重點摘要，使用繁體中文 Markdown，條列 5-8 點，必要時保留公式/分錄/關鍵定義。",
  "exam_points": "考點整理，使用繁體中文 Markdown，列出常考觀念、出題陷阱、判斷步驟。",
  "common_mistakes": "易錯提醒，使用繁體中文 Markdown，列出常見誤解與避免方式。"
}}

要求：
- 不要編造章節內容沒有的專有名詞。
- 若內容是會計，請保留重要分錄、計算式、認列條件。
- 若 OCR 有錯字，請依上下文修正，但不要改變原意。
- 回答必須是可 JSON.parse 的 JSON，不要包 markdown code fence。

章節內容：
{chapter_text}
""".strip()
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "你只輸出 JSON。"},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "max_tokens": 4096,
    }
    req = urllib.request.Request(
        base_url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code}: {body[:500]}") from exc

    content = data["choices"][0]["message"]["content"]
    parsed = parse_json_object(content)
    return {
        "summary": str(parsed.get("summary") or "").strip(),
        "exam_points": str(parsed.get("exam_points") or "").strip(),
        "common_mistakes": str(parsed.get("common_mistakes") or "").strip(),
        "source": "local_llm",
        "model": model,
        "generatedAt": int(time.time()),
    }


def parse_json_object(text: str) -> Dict[str, object]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        cleaned = cleaned.removeprefix("json").strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start >= 0 and end > start:
            return json.loads(cleaned[start : end + 1])
        raise


def read_optional(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except Exception:
        return ""


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
