from __future__ import annotations

import sqlite3
from typing import Any


class EventRepository:
    """Persistence for the event catalogue only."""

    def __init__(self, connection: sqlite3.Connection):
        self.connection = connection

    def create_event(self, data: dict[str, Any]) -> int:
        cursor = self.connection.execute(
            """INSERT INTO events
               (event_code, event_name, sport_type, event_type, gender_category, chest_short_code)
               VALUES (:event_code, :event_name, :sport_type, :event_type, :gender_category, :chest_short_code)""",
            data,
        )
        return int(cursor.lastrowid)

    def list_events(self) -> list[sqlite3.Row]:
        return self.connection.execute(
            "SELECT * FROM events WHERE is_active=1 ORDER BY event_name COLLATE NOCASE"
        ).fetchall()
