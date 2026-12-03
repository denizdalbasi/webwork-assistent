"""Persistent, opt-in WeBWorK leaderboard records."""

from contextlib import closing, contextmanager
from hashlib import sha256
import os
from pathlib import Path
import secrets
import sqlite3


class Leaderboard:
    def __init__(self, path=None):
        self.path = Path(path or os.getenv("LEADERBOARD_DB_PATH", "data/leaderboard.db"))
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS leaderboard_users (
                    id INTEGER PRIMARY KEY,
                    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                    token_hash TEXT NOT NULL UNIQUE
                );
                CREATE TABLE IF NOT EXISTS leaderboard_sessions (
                    user_id INTEGER NOT NULL REFERENCES leaderboard_users(id) ON DELETE CASCADE,
                    assignment TEXT NOT NULL,
                    question TEXT NOT NULL,
                    session TEXT NOT NULL,
                    milliseconds INTEGER NOT NULL,
                    attempts INTEGER NOT NULL,
                    completed INTEGER NOT NULL,
                    PRIMARY KEY (user_id, assignment, question, session)
                );
                CREATE INDEX IF NOT EXISTS leaderboard_assignment
                    ON leaderboard_sessions(assignment);
            """)

    @contextmanager
    def connection(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")
            yield db

    @staticmethod
    def token_hash(token):
        return sha256(token.encode()).hexdigest()

    def join(self, username):
        token = secrets.token_urlsafe(32)
        with self.connection() as db:
            db.execute(
                "INSERT INTO leaderboard_users(username, token_hash) VALUES (?, ?)",
                (username, self.token_hash(token)),
            )
        return token

    def leave(self, token):
        with self.connection() as db:
            db.execute("DELETE FROM leaderboard_users WHERE token_hash = ?", (self.token_hash(token),))

    def record(self, token, *, assignment, question, session, milliseconds, attempts, completed):
        # Absolute totals let a page retry a snapshot or deliver snapshots out of order.
        with self.connection() as db:
            result = db.execute("""
                INSERT INTO leaderboard_sessions
                    (user_id, assignment, question, session, milliseconds, attempts, completed)
                SELECT id, ?, ?, ?, ?, ?, ? FROM leaderboard_users WHERE token_hash = ?
                ON CONFLICT(user_id, assignment, question, session) DO UPDATE SET
                    milliseconds = max(milliseconds, excluded.milliseconds),
                    attempts = max(attempts, excluded.attempts),
                    completed = max(completed, excluded.completed)
            """, (assignment, question, session, milliseconds, attempts, completed, self.token_hash(token)))
            return result.rowcount == 1

    def standings(self, token, assignment):
        with self.connection() as db:
            user = db.execute(
                "SELECT id FROM leaderboard_users WHERE token_hash = ?", (self.token_hash(token),)
            ).fetchone()
            if user is None:
                return None
            rows = db.execute("""
                SELECT username, sum(milliseconds) AS milliseconds, sum(attempts) AS attempts,
                    count(DISTINCT CASE WHEN completed THEN question END) AS completed
                FROM leaderboard_sessions AS sessions
                JOIN leaderboard_users AS users ON users.id = sessions.user_id
                WHERE assignment = ?
                GROUP BY users.id
                ORDER BY completed DESC, attempts ASC, milliseconds ASC, username ASC
            """, (assignment,))
            return [dict(row) for row in rows]
