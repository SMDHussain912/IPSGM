import tempfile
import unittest
from pathlib import Path

from ipsgm.database.connection import get_connection
from ipsgm.database.migrations import run_migrations


class DatabaseFoundationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test.sqlite3"
        self.migrations_dir = Path(__file__).resolve().parents[1] / "migrations"

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_initial_schema_and_seed_levels(self):
        with get_connection(self.database_path) as connection:
            applied = run_migrations(connection, self.migrations_dir)
            self.assertEqual(applied, ["0001_initial_schema.sql", "0002_students_events_eligibility.sql", "0003_participant_import_batches.sql", "0004_operator_event_assignments.sql"])
            rows = connection.execute("SELECT code FROM competition_levels ORDER BY id").fetchall()
            self.assertEqual([row["code"] for row in rows], ["REGIONAL", "STATE"])
            self.assertIsNotNone(connection.execute("SELECT name FROM sqlite_master WHERE name='colleges'").fetchone())
            self.assertIsNotNone(connection.execute("SELECT name FROM sqlite_master WHERE name='event_assignments'").fetchone())
            self.assertIsNotNone(connection.execute("SELECT name FROM sqlite_master WHERE name='legacy_event_registrations'").fetchone())

    def test_migrations_are_idempotent(self):
        with get_connection(self.database_path) as connection:
            self.assertEqual(len(run_migrations(connection, self.migrations_dir)), 4)
            self.assertEqual(run_migrations(connection, self.migrations_dir), [])

    def test_foreign_keys_enabled(self):
        with get_connection(self.database_path) as connection:
            self.assertEqual(connection.execute("PRAGMA foreign_keys").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main()
