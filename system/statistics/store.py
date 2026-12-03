from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
import sqlite3

from .difficulty import recalculate_difficulties
from .models import CompletionEvent, QuestionStats


class StatisticsStore:

  def __init__(
      self, db_path: str = "data/statistics/statistics.db"
  ) -> None:
    """Initialize the store path and create database tables if they do not exist."""
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    self.db_path = db_path
    self._init_db()

  def _connect(self) -> sqlite3.Connection:
    """Open a SQLite connection configured for WAL mode and concurrent write safety."""
    conn = sqlite3.connect(self.db_path, timeout=5.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    return conn

  @contextmanager
  def _connection(self) -> Iterator[sqlite3.Connection]:
    conn = self._connect()
    try:
      yield conn
    finally:
      conn.close()

  def _init_db(self) -> None:
    """Create the completions and question_stats tables."""
    with self._connection() as conn:
      conn.executescript(
          """
                CREATE TABLE IF NOT EXISTS completions (
                    user_id TEXT NOT NULL,
                    question_id TEXT NOT NULL,
                    attempts INTEGER NOT NULL,
                    time_spent REAL NOT NULL,
                    recorded_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (user_id, question_id)
                );

                CREATE TABLE IF NOT EXISTS question_stats (
                    question_id TEXT PRIMARY KEY,
                    correct_users INTEGER NOT NULL DEFAULT 0,
                    total_attempts INTEGER NOT NULL DEFAULT 0,
                    total_time REAL NOT NULL DEFAULT 0.0,
                    avg_attempts REAL NOT NULL DEFAULT 0.0,
                    avg_time REAL NOT NULL DEFAULT 0.0,
                    difficulty TEXT NOT NULL DEFAULT 'pending'
                );
                """
      )

  def apply_completion(self, event: CompletionEvent) -> bool:
    """Atomically record a new user completion, update aggregates, and recalculate difficulty tiers."""
    with self._connection() as conn:
      try:
        conn.execute("BEGIN IMMEDIATE;")

        cur = conn.execute(
            """
                    INSERT OR IGNORE INTO completions (user_id, question_id, attempts, time_spent)
                    VALUES (?, ?, ?, ?)
                    """,
            (event.user_id, event.question_id, event.attempts, event.time_spent),
        )
        if cur.rowcount == 0:
          conn.execute("COMMIT;")
          return False

        conn.execute(
            """
                    INSERT INTO question_stats (question_id, correct_users, total_attempts, total_time)
                    VALUES (?, 1, ?, ?)
                    ON CONFLICT(question_id) DO UPDATE SET
                        correct_users = correct_users + 1,
                        total_attempts = total_attempts + excluded.total_attempts,
                        total_time = total_time + excluded.total_time
                    """,
            (event.question_id, event.attempts, event.time_spent),
        )

        rows = conn.execute("SELECT * FROM question_stats").fetchall()
        questions = [
            QuestionStats(
                question_id=r["question_id"],
                correct_users=r["correct_users"],
                total_attempts=r["total_attempts"],
                total_time=r["total_time"],
                avg_attempts=r["avg_attempts"],
                avg_time=r["avg_time"],
                difficulty=r["difficulty"],
            )
            for r in rows
        ]

        recalculate_difficulties(questions)

        conn.executemany(
            """
                    UPDATE question_stats
                    SET avg_attempts = ?, avg_time = ?, difficulty = ?
                    WHERE question_id = ?
                    """,
            [
                (q.avg_attempts, q.avg_time, q.difficulty, q.question_id)
                for q in questions
            ],
        )

        conn.execute("COMMIT;")
        return True
      except Exception:
        try:
          conn.execute("ROLLBACK;")
        except sqlite3.Error:
          pass
        raise

  def get_all_stats(self) -> list[QuestionStats]:
    """Return stored statistics and difficulty tiers for all questions."""
    with self._connection() as conn:
      rows = conn.execute(
          "SELECT * FROM question_stats ORDER BY question_id ASC"
      ).fetchall()
      return [
          QuestionStats(
              question_id=r["question_id"],
              correct_users=r["correct_users"],
              total_attempts=r["total_attempts"],
              total_time=r["total_time"],
              avg_attempts=r["avg_attempts"],
              avg_time=r["avg_time"],
              difficulty=r["difficulty"],
          )
          for r in rows
      ]