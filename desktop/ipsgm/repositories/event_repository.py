from __future__ import annotations

import sqlite3
from typing import Any


class EventRepository:
    """Event catalogue and student registration persistence."""

    def __init__(self, connection: sqlite3.Connection):
        self.connection = connection

    def create_event(self, data: dict[str, Any]) -> int:
        cursor = self.connection.execute(
            """INSERT INTO events
               (event_code, event_name, sport_type, event_type, gender_category)
               VALUES (:event_code, :event_name, :sport_type, :event_type, :gender_category)""",
            data,
        )
        return int(cursor.lastrowid)

    def list_events(self) -> list[sqlite3.Row]:
        return self.connection.execute(
            "SELECT * FROM events WHERE is_active=1 ORDER BY event_name COLLATE NOCASE"
        ).fetchall()

    def register(self, student_id: int, event_id: int, competition_level_id: int) -> int:
        cursor = self.connection.execute(
            """INSERT INTO event_registrations
               (student_id, event_id, competition_level_id)
               VALUES (?, ?, ?)""",
            (student_id, event_id, competition_level_id),
        )
        return int(cursor.lastrowid)

    def list_student_registrations(
        self, student_id: int, competition_level_id: int
    ) -> list[sqlite3.Row]:
        return self.connection.execute(
            """SELECT r.*, e.event_code, e.event_name, e.sport_type, e.event_type
               FROM event_registrations r
               JOIN events e ON e.id = r.event_id
               WHERE r.student_id=? AND r.competition_level_id=?
                 AND r.registration_status IN ('PENDING', 'APPROVED')
               ORDER BY e.event_name COLLATE NOCASE""",
            (student_id, competition_level_id),
        ).fetchall()
