from dataclasses import dataclass, field
from typing import Literal

Difficulty = Literal["pending", "hard", "medium", "easy"]


def extract_homework_name(question_id: str) -> str:
    """Extract homework/set name from IDs like 'Assignment9 #11', falling back to 'General'."""
    cleaned = question_id.strip()
    if " #" in cleaned:
        prefix = cleaned.split(" #", 1)[0].strip()
        return prefix or "General"
    if "#" in cleaned:
        prefix = cleaned.split("#", 1)[0].strip()
        return prefix or "General"
    return "General"


@dataclass(frozen=True)
class CompletionEvent:
    user_id: str
    question_id: str
    attempts: int
    time_spent: float


@dataclass
class QuestionStats:
    question_id: str
    correct_users: int = 0
    total_attempts: int = 0
    total_time: float = 0.0
    avg_attempts: float = 0.0
    avg_time: float = 0.0
    difficulty: Difficulty = "pending"


@dataclass
class HomeworkGroup:
    homework: str
    questions: list[QuestionStats] = field(default_factory=list)
    question_count: int = 0
    avg_attempts: float = 0.0
    avg_time: float = 0.0