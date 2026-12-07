import tempfile
import unittest
from pathlib import Path

from ipsgm.database.connection import get_connection
from ipsgm.database.migrations import run_migrations
from ipsgm.services.event_service import EventService


class EventServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "events.sqlite3"
        self.connection_context = get_connection(self.database_path)
        self.connection = self.connection_context.__enter__()
        run_migrations(self.connection, Path(__file__).resolve().parents[1] / "migrations")
        self.service = EventService(self.connection)

    def tearDown(self):
        self.connection_context.__exit__(None, None, None)
        self.temp_dir.cleanup()

    def test_create_athletics_event_normalizes_values(self):
        event_id = self.service.create_event({
            "event_code": "  100M-M ",
            "event_name": "  100   Metres ",
            "sport_type": "Athletics",
            "event_type": "Track",
            "gender_category": "male",
        })
        row = self.connection.execute("SELECT * FROM events WHERE id=?", (event_id,)).fetchone()
        self.assertEqual(row["event_code"], "100m-m")
        self.assertEqual(row["event_name"], "100 Metres")
        self.assertEqual(row["sport_type"], "athletics")
        self.assertEqual(row["event_type"], "track")
        self.assertEqual(row["gender_category"], "Male")

    def test_games_event_does_not_store_track_field_type(self):
        event_id = self.service.create_event({
            "event_code": "KBD",
            "event_name": "Kabaddi",
            "sport_type": "Games",
            "event_type": None,
            "gender_category": "Male",
        })
        row = self.connection.execute("SELECT event_type FROM events WHERE id=?", (event_id,)).fetchone()
        self.assertIsNone(row["event_type"])

    def test_athletics_requires_track_or_field(self):
        with self.assertRaisesRegex(ValueError, "classified as Track or Field"):
            self.service.create_event({
                "event_code": "RUN",
                "event_name": "Running",
                "sport_type": "Athletics",
                "event_type": None,
            })


if __name__ == "__main__":
    unittest.main()
