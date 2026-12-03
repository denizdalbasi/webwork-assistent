"""Regression tests for the opt-in WeBWorK leaderboard."""

from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from system.leaderboard import Leaderboard


class LeaderboardTests(unittest.TestCase):
    def setUp(self):
        # Keep test data isolated from the app's leaderboard database.
        directory = self.enterContext(TemporaryDirectory())
        self.path = Path(directory) / "leaderboard.db"
        self.board = Leaderboard(self.path)
        self.alex = self.board.join("Alex")

    def record(
        self, token, *, assignment="homework-1", question="q1", session="page-1",
        milliseconds=1000, attempts=1, completed=True,
    ):
        return self.board.record(
            token, assignment=assignment, question=question, session=session,
            milliseconds=milliseconds, attempts=attempts, completed=completed,
        )

    def test_username_is_unique_regardless_of_case(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.board.join("aLeX")
        self.assertEqual(self.board.standings(self.alex, "homework-1"), [])

    def test_nonmembers_cannot_read_or_record_activity(self):
        self.assertIsNone(self.board.standings("unknown", "homework-1"))
        self.assertFalse(self.record("unknown"))
        self.assertEqual(self.board.standings(self.alex, "homework-1"), [])

    def test_totals_deduplicate_completed_questions_and_separate_assignments(self):
        self.record(self.alex, attempts=2)
        self.record(self.alex, session="page-2", milliseconds=1500)
        self.record(self.alex, question="q2", milliseconds=2000, attempts=3, completed=False)
        self.record(self.alex, assignment="homework-2", milliseconds=9000)

        reopened = Leaderboard(self.path)
        self.assertEqual(reopened.standings(self.alex, "homework-1"), [
            {"username": "Alex", "milliseconds": 4500, "attempts": 6, "completed": 1},
        ])
        self.assertEqual(reopened.standings(self.alex, "homework-2"), [
            {"username": "Alex", "milliseconds": 9000, "attempts": 1, "completed": 1},
        ])

    def test_retrying_or_reordering_snapshots_keeps_latest_totals(self):
        for milliseconds, attempts, completed in (
            (500, 1, False), (2000, 2, True), (2000, 2, True), (800, 1, False),
        ):
            self.assertTrue(self.record(
                self.alex, milliseconds=milliseconds, attempts=attempts, completed=completed,
            ))
        self.assertEqual(self.board.standings(self.alex, "homework-1"), [
            {"username": "Alex", "milliseconds": 2000, "attempts": 2, "completed": 1},
        ])

    def test_ranking_uses_completions_then_attempts_then_time(self):
        self.record(self.alex, milliseconds=3000, attempts=2)
        blair = self.board.join("Blair")
        self.record(blair, milliseconds=2000, attempts=2)
        casey = self.board.join("Casey")
        self.record(casey, milliseconds=1000, attempts=3)
        drew = self.board.join("Drew")
        self.record(drew, milliseconds=500, completed=False)
        eli = self.board.join("Eli")
        self.record(eli, milliseconds=5000, attempts=4)
        self.record(eli, question="q2", milliseconds=5000, attempts=4)

        rows = self.board.standings(self.alex, "homework-1")
        self.assertEqual(
            [row["username"] for row in rows], ["Eli", "Blair", "Alex", "Casey", "Drew"],
        )

    def test_leaving_removes_activity_and_releases_username(self):
        riley = self.board.join("Riley")
        self.record(self.alex)
        self.record(self.alex, assignment="homework-2")
        self.record(riley)

        self.board.leave(self.alex)

        self.assertIsNone(self.board.standings(self.alex, "homework-1"))
        self.assertFalse(self.record(self.alex))
        self.assertEqual(self.board.standings(riley, "homework-1"), [
            {"username": "Riley", "milliseconds": 1000, "attempts": 1, "completed": 1},
        ])
        self.assertEqual(self.board.standings(riley, "homework-2"), [])
        replacement = self.board.join("alex")
        self.assertEqual(self.board.standings(replacement, "homework-2"), [])
