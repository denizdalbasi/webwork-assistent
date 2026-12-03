import re
import fitz

QUESTION_START_RE = re.compile(
    r"^(q\.|question\s+\d+|exercise\s+\d+|problem\s+\d+|\d+[\.)])\b",
    re.IGNORECASE,
)


def is_question_line(line: str) -> bool:
    s = line.strip()
    if not s:
        return False
    return s.endswith("?") or bool(QUESTION_START_RE.match(s))


def find_question_pages(pdf_bytes: bytes) -> list[int]:
    """Return 0-based page indices that contain practice questions."""
    matched_pages: list[int] = []
    with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
        for page_idx, page in enumerate(doc):
            text = page.get_text("text") or ""
            if any(is_question_line(line) for line in text.splitlines()):
                matched_pages.append(page_idx)
    return matched_pages

def find_questions(text: str) -> list[str]:
    questions: list[str] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.endswith("?") or line.lower().startswith(("q.", "question ", "exercise ")):
            questions.append(line)
    return questions