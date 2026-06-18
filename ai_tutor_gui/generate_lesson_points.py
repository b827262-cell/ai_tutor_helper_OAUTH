"""
Generate prepared Smart Book lesson points locally.

The output is designed to be included in smart_book_package.json as
preparedLessonPoints, then imported into Manus to populate lesson_points
without running cloud AI generation.
"""

import argparse
import json
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Dict, List


DEFAULT_BASE_URL = "http://localhost:11434/v1/chat/completions"
DEFAULT_MODEL = "qwen2.5:14b"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate local prepared lesson points for a Smart Book package.")
    parser.add_argument("run_dir", help="Path to full_pdf_analysis_outputs/... run directory.")
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL, help="OpenAI-compatible chat completions URL.")
    parser.add_argument("--model", default=DEFAULT_MODEL, help="Local LLM model name.")
    parser.add_argument("--timeout", type=int, default=900, help="Request timeout in seconds.")
    parser.add_argument("--sleep", type=int, default=10, help="Seconds to rest between chapters.")
    parser.add_argument("--max-chars", type=int, default=14000, help="Max chapter text characters sent to the model.")
    parser.add_argument("--count", type=int, default=6, help="Max lesson points per chapter, recommended 3-8.")
    parser.add_argument("--overwrite", action="store_true", help="Regenerate existing chapter lesson points.")
    parser.add_argument("--limit", type=int, default=0, help="Only process the first N chapters. 0 means all.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    args.count = max(1, min(12, args.count))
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
        print("No pages found in package. Export page text or markdown first.")
        return 2

    output_path = package_dir / "prepared_lesson_points.json"
    existing = read_json(output_path) if output_path.exists() else []
    existing_by_key = {item_key(item): item for item in existing if item_key(item) and not item.get("error")}

    selected_chapters = chapters[: args.limit] if args.limit > 0 else chapters
    results: List[Dict[str, object]] = []
    generated = 0
    skipped = 0
    failed = 0

    for index, chapter in enumerate(selected_chapters, 1):
        key = item_key(chapter)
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
            item = call_llm(
                base_url=args.base_url,
                model=args.model,
                timeout=args.timeout,
                chapter=chapter,
                chapter_text=chapter_text,
                count=args.count,
            )
            item.update({
                "chapterNumber": chapter.get("chapterNumber"),
                "title": title,
                "startPage": chapter.get("startPage"),
                "endPage": chapter.get("endPage"),
            })
            results.append(item)
            generated += 1
            write_json(output_path, merge_existing(existing, results))
            print(f"      ok, points={len(item.get('points') or [])}")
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
    package["preparedLessonPoints"] = [item for item in merged if not item.get("error")]
    write_json(package_path, package)

    total_points = sum(len(item.get("points") or []) for item in package["preparedLessonPoints"])
    print()
    print(f"Prepared lesson points: {output_path}")
    print(f"Generated chapters: {generated}, skipped: {skipped}, failed: {failed}, total points: {total_points}")
    print(f"Updated package: {package_path}")
    return 0 if failed == 0 else 1


def item_key(item: Dict[str, object]) -> str:
    chapter_number = item.get("chapterNumber")
    title = str(item.get("title") or "").strip()
    start = item.get("startPage")
    return f"{chapter_number}|{start}|{title}"


def merge_existing(existing: List[Dict[str, object]], new_items: List[Dict[str, object]]) -> List[Dict[str, object]]:
    merged: Dict[str, Dict[str, object]] = {}
    for item in existing:
        key = item_key(item)
        if key:
            merged[key] = item
    for item in new_items:
        key = item_key(item)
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


def call_llm(base_url: str, model: str, timeout: int, chapter: Dict[str, object], chapter_text: str, count: int) -> Dict[str, object]:
    title = str(chapter.get("title") or "")
    prompt = f"""
你是一位台灣考試用書編輯與補教老師。請根據章節內容整理「短 QA 型態」的知識點，不要生成計算題或正式選擇題。

章節：{title}
頁碼：{chapter.get("startPage")} - {chapter.get("endPage")}
數量上限：{count} 個。內容不足時可以少一些，寧可少而精。

每個知識點必須符合：
- question：一句完整短問題，像「會計的最終目的為何？」這種問答題。
- explanation：直接回答 question 的短答案，1-2 句完整句，80-140 字內，語意完整，不可截斷。
- options：3 個很短的理解確認選項，其中 1 個正確；不要設計成複雜考題。
- 不要生成計算題、分錄金額題、數字代入題、複雜選擇題。
- 不使用「下列何者」、「根據上述」、「以下敘述」等選擇題句型。
- options 每個選項建議 6-18 字，語意完整，不要截斷。
- 若教材是會計，可以保留專有名詞與分錄觀念，但不要要求學生計算金額或比率。

請只回傳 JSON，格式如下：
{{
  "points": [
    {{
      "question": "一句完整短問題？",
      "explanation": "直接回答問題的完整短答案。",
      "options": ["正確概念", "常見誤解", "無關概念"],
      "correctIndex": 0,
      "hint": "一句簡短提示",
      "needsImage": false
    }}
  ]
}}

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
    points = normalize_points(parsed.get("points") or [], count)
    return {
        "points": points,
        "source": "local_llm",
        "model": model,
        "generatedAt": int(time.time()),
    }


def normalize_points(raw_points, count: int) -> List[Dict[str, object]]:
    points: List[Dict[str, object]] = []
    if not isinstance(raw_points, list):
        return points
    for raw in raw_points[:count]:
        if not isinstance(raw, dict):
            continue
        question = str(raw.get("question") or "").strip()
        explanation = str(raw.get("explanation") or raw.get("answer") or "").strip()
        if not question or not explanation:
            continue
        options = raw.get("options")
        if not isinstance(options, list):
            options = []
        options = [str(option).strip() for option in options if str(option).strip()]
        if len(options) < 2:
            options = ["正確概念", "常見誤解", "需要複習"]
        correct_index = raw.get("correctIndex", 0)
        if not isinstance(correct_index, int):
            correct_index = 0
        correct_index = max(0, min(len(options) - 1, correct_index))
        points.append({
            "question": question,
            "explanation": explanation,
            "options": options[:3],
            "correctIndex": correct_index,
            "hint": str(raw.get("hint") or "").strip(),
            "needsImage": bool(raw.get("needsImage")),
        })
    return points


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
