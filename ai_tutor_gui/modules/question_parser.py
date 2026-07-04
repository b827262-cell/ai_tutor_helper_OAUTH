import re
from dataclasses import dataclass, asdict
from typing import Dict, List, Optional


QUESTION_START_RE = re.compile(r"(?m)^\s*(\d{1,3})[\.．、]\s+")
OPTION_LINE_RE = re.compile(r"(?m)^\s*[\(（]([A-HＡ-Ｈ])[\)）]\s*(.*)")
OPTION_MARKER_RE = re.compile(r"[\(（]([A-HＡ-Ｈ])[\)）]\s*")
ANSWER_INLINE_RE = re.compile(r"[\(（]([A-HＡ-Ｈ])[\)）]\s*$")
ANSWER_STANDALONE_RE = re.compile(r"(?m)^\s*[\(（]([A-HＡ-Ｈ])[\)）]\s*$")
EXPLANATION_RE = re.compile(r"(?m)^\s*(?:→|⇒|解析[:：]|解[:：]|說明[:：])\s*")
POSSIBLE_CONTINUATION_RE = re.compile(
    r"(?:[:：]|如下|如下[:：]|分錄[:：]|計算如下[:：]|說明如下[:：])\s*$"
)
HTML_TAG_RE = re.compile(r"<[^>]+>")

FULLWIDTH_MAP = str.maketrans({
    "Ａ": "A",
    "Ｂ": "B",
    "Ｃ": "C",
    "Ｄ": "D",
    "Ｅ": "E",
    "Ｆ": "F",
    "Ｇ": "G",
    "Ｈ": "H",
    "．": ".",
    "（": "(",
    "）": ")",
})


@dataclass
class ParsedQuestion:
    question_number: int
    question: str
    options: Dict[str, str]
    answer: Optional[str]
    explanation: str
    raw_text: str
    warnings: List[str]

    def to_dict(self) -> Dict[str, object]:
        return asdict(self)


def normalize_ocr_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.translate(FULLWIDTH_MAP)
    text = re.sub(r"\u3000", " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"(?m)^\s+", "", text)
    return text.strip()


def parse_questions(text: str) -> List[ParsedQuestion]:
    text = normalize_ocr_text(text)
    matches = list(QUESTION_START_RE.finditer(text))
    questions: List[ParsedQuestion] = []

    for index, match in enumerate(matches):
        start = match.start()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        block = text[start:end].strip()
        questions.append(_parse_question_block(block, int(match.group(1))))

    return questions


def _parse_question_block(block: str, question_number: int) -> ParsedQuestion:
    lines = block.splitlines()
    first_line = lines[0] if lines else ""
    first_line = QUESTION_START_RE.sub("", first_line, count=1).strip()

    answer = None
    answer_match = ANSWER_INLINE_RE.search(first_line)
    if answer_match:
        answer = _normalize_answer(answer_match.group(1))
        first_line = ANSWER_INLINE_RE.sub("", first_line).strip()

    standalone_answers = [
        _normalize_answer(match.group(1))
        for match in ANSWER_STANDALONE_RE.finditer(block)
    ]
    if not answer and standalone_answers:
        answer = standalone_answers[-1]

    block_without_standalone_answers = ANSWER_STANDALONE_RE.sub("", block)
    option_matches = _find_option_markers(block_without_standalone_answers)
    explanation_match = EXPLANATION_RE.search(block)

    question_end = len(block)
    if option_matches:
        question_end = min(question_end, option_matches[0].start())
    if explanation_match:
        question_end = min(question_end, explanation_match.start())

    question_text = block[:question_end].strip()
    question_text = QUESTION_START_RE.sub("", question_text, count=1).strip()
    if answer and question_text.endswith(f"({answer})"):
        question_text = question_text[: -(len(answer) + 2)].strip()
    if not question_text and first_line:
        question_text = first_line

    options_end = _find_options_end(
        block_without_standalone_answers,
        option_matches,
        explanation_match.start() if explanation_match else None,
    )
    options = _parse_options(
        block_without_standalone_answers,
        option_matches,
        options_end if options_end is not None else len(block_without_standalone_answers),
    )
    explanation = ""
    if explanation_match:
        explanation = block[explanation_match.end():].strip()
    elif options_end is not None:
        explanation = block_without_standalone_answers[options_end:].strip()

    if not answer:
        answer = _infer_answer_from_explanation(options, explanation)

    warnings = _build_warnings(question_text, options, answer, explanation)

    return ParsedQuestion(
        question_number=question_number,
        question=question_text,
        options=options,
        answer=answer,
        explanation=explanation,
        raw_text=block,
        warnings=warnings,
    )


def _find_option_markers(block: str) -> List[re.Match]:
    markers = list(OPTION_MARKER_RE.finditer(block))
    filtered: List[re.Match] = []

    for marker in markers:
        prev = block[:marker.start()].rstrip()
        line_start = block.rfind("\n", 0, marker.start()) + 1
        before_on_line = block[line_start:marker.start()].strip()
        if not before_on_line or filtered:
            filtered.append(marker)
            continue

        # Skip inline answer markers in the question stem, such as "...? (A)".
        next_char_index = marker.end()
        next_char = block[next_char_index:next_char_index + 1]
        if prev.endswith(("?", "？")) and next_char in ("\n", ""):
            continue

    return filtered


def _parse_options(block: str, option_matches: List[re.Match], explanation_start: int) -> Dict[str, str]:
    options: Dict[str, str] = {}

    for index, match in enumerate(option_matches):
        key = _normalize_answer(match.group(1))
        text_start = match.end()
        next_option_start = option_matches[index + 1].start() if index + 1 < len(option_matches) else explanation_start
        value = block[text_start:next_option_start].strip()
        value = re.sub(r"\n+", " ", value).strip()
        if key:
            options[key] = value

    return _sort_options(options)


def _sort_options(options: Dict[str, str]) -> Dict[str, str]:
    return {key: options[key] for key in "ABCDEFGH" if key in options}


def _find_options_end(
    block: str,
    option_matches: List[re.Match],
    explicit_explanation_start: Optional[int],
) -> Optional[int]:
    if explicit_explanation_start is not None:
        return explicit_explanation_start
    if not option_matches:
        return None

    first_line_start = block.rfind("\n", 0, option_matches[0].start()) + 1
    last_line_start = block.rfind("\n", 0, option_matches[-1].start()) + 1
    if first_line_start == last_line_start:
        line_end = block.find("\n", option_matches[-1].end())
        if line_end != -1:
            return line_end

    last_option = option_matches[-1]
    paragraph_break = block.find("\n\n", last_option.end())
    if paragraph_break != -1:
        return paragraph_break
    return len(block)


def _normalize_answer(answer: str) -> Optional[str]:
    answer = answer.translate(FULLWIDTH_MAP).strip().upper()
    return answer if re.fullmatch(r"[A-H]", answer) else None


def _infer_answer_from_explanation(options: Dict[str, str], explanation: str) -> Optional[str]:
    if not options or not explanation:
        return None

    explanation_norm = _normalize_compare_text(explanation)
    matches = []
    for key, value in options.items():
        value_norm = _normalize_compare_text(value)
        if value_norm and value_norm in explanation_norm:
            matches.append((explanation_norm.rfind(value_norm), key))

    if not matches:
        return None
    matches.sort()
    return matches[-1][1]


def _normalize_compare_text(text: str) -> str:
    text = HTML_TAG_RE.sub("", text)
    text = text.translate(FULLWIDTH_MAP)
    text = text.replace("\\$", "$")
    text = re.sub(r"[,\s。．.，、；;：:（）()]+", "", text)
    return text.strip().upper()


def _build_warnings(
    question_text: str,
    options: Dict[str, str],
    answer: Optional[str],
    explanation: str,
) -> List[str]:
    warnings: List[str] = []
    if not question_text:
        warnings.append("missing question text")
    if len(options) < 4:
        warnings.append(f"only {len(options)} options found")
    if not answer:
        warnings.append("missing answer")
    elif answer not in options:
        warnings.append(f"answer {answer} not found in options")
    if not explanation:
        warnings.append("missing explanation")
    elif POSSIBLE_CONTINUATION_RE.search(explanation.strip()):
        warnings.append("possible continuation")
    return warnings
