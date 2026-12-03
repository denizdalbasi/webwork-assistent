from .models import QuestionStats


def difficulty_sort_key(q: QuestionStats) -> tuple:
    """Build a sort key ordering by highest average attempts, highest average time, and lowest question ID."""
    return (-q.avg_attempts, -q.avg_time, q.question_id)


def recalculate_difficulties(questions: list[QuestionStats]) -> list[QuestionStats]:
    """Update averages and assign pending or hard/medium/easy difficulty tiers across all questions."""
    classified: list[QuestionStats] = []

    for q in questions:
        if q.correct_users < 4:
            q.difficulty = "pending"
            if q.correct_users > 0:
                q.avg_attempts = q.total_attempts / q.correct_users
                q.avg_time = q.total_time / q.correct_users
        else:
            q.avg_attempts = q.total_attempts / q.correct_users
            q.avg_time = q.total_time / q.correct_users
            classified.append(q)

    classified.sort(key=difficulty_sort_key)

    n = len(classified)
    base, rem = divmod(n, 3)

    hard_end = base + (1 if rem >= 1 else 0)
    medium_end = hard_end + base + (1 if rem == 2 else 0)

    for i, q in enumerate(classified):
        if i < hard_end:
            q.difficulty = "hard"
        elif i < medium_end:
            q.difficulty = "medium"
        else:
            q.difficulty = "easy"

    return questions