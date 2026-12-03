from .models import CompletionEvent, HomeworkGroup, QuestionStats, extract_homework_name
from .store import StatisticsStore


class StatisticsService:
    """Coordinate completion recording, validation, and statistics retrieval."""

    def __init__(self, store: StatisticsStore | None = None) -> None:
        self.store = store or StatisticsStore()

    def record_completion(
        self,
        user_id: str,
        question_id: str,
        attempts: int,
        time_spent: float,
    ) -> bool:
        clean_user = user_id.strip()
        clean_question = question_id.strip()
        if not clean_user or not clean_question:
            raise ValueError("user_id and question_id must be non-empty")
        if attempts < 1 or time_spent < 0:
            raise ValueError("attempts must be >= 1 and time_spent must be >= 0")

        event = CompletionEvent(
            user_id=clean_user,
            question_id=clean_question,
            attempts=attempts,
            time_spent=time_spent,
        )
        return self.store.apply_completion(event)

    def get_statistics(self) -> list[QuestionStats]:
        """Return all stored question statistics and difficulty classifications."""
        return self.store.get_all_stats()

    def get_statistics_by_homework(self) -> list[HomeworkGroup]:
        """Group stored question statistics by homework set."""
        all_stats = self.store.get_all_stats()
        grouped: dict[str, list[QuestionStats]] = {}

        for q in all_stats:
            hw = extract_homework_name(q.question_id)
            grouped.setdefault(hw, []).append(q)

        groups: list[HomeworkGroup] = []
        for hw in sorted(grouped.keys()):
            items = grouped[hw]
            total_q = len(items)
            avg_att = sum(x.avg_attempts for x in items) / total_q if total_q else 0.0
            avg_tm = sum(x.avg_time for x in items) / total_q if total_q else 0.0
            groups.append(
                HomeworkGroup(
                    homework=hw,
                    questions=items,
                    question_count=total_q,
                    avg_attempts=avg_att,
                    avg_time=avg_tm,
                )
            )

        return groups