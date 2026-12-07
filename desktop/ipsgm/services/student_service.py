from __future__ import annotations

import json
import sqlite3
from typing import Any

from ipsgm.repositories.event_repository import EventRepository
from ipsgm.repositories.student_repository import StudentRepository
from ipsgm.services.participant_eligibility_service import ParticipantEligibilityService


LEVEL_CODES = {"REGIONAL": 1, "STATE": 2}


class StudentService:
    """Coordinates student persistence, event registration and eligibility history."""

    def __init__(
        self,
        connection: sqlite3.Connection,
        eligibility: ParticipantEligibilityService | None = None,
    ):
        self.connection = connection
        self.students = StudentRepository(connection)
        self.events = EventRepository(connection)
        self.eligibility = eligibility or ParticipantEligibilityService()

    @staticmethod
    def _bool_or_none(value: Any) -> int | None:
        if value is None or value == "":
            return None
        if isinstance(value, bool):
            return int(value)
        normalized = str(value).strip().casefold()
        if normalized in {"1", "yes", "true", "y"}:
            return 1
        if normalized in {"0", "no", "false", "n"}:
            return 0
        raise ValueError(f"Expected yes/no value, received: {value}")

    def create_student(self, data: dict[str, Any]) -> int:
        required = ("college_id", "pin_number", "participant_name")
        missing = [key for key in required if data.get(key) in (None, "")]
        if missing:
            raise ValueError("Missing required student fields: " + ", ".join(missing))
        payload = {
            "college_id": int(data["college_id"]),
            "pin_number": str(data["pin_number"]).strip().upper(),
            "participant_name": " ".join(str(data["participant_name"]).split()),
            "gender": data.get("gender") or None,
            "date_of_birth": data.get("date_of_birth") or None,
            "year_or_branch": data.get("year_or_branch") or None,
            "mobile": data.get("mobile") or None,
            "regular_student": self._bool_or_none(data.get("regular_student")),
            "industrial_training": self._bool_or_none(data.get("industrial_training")),
            "industrial_training_in_academic_schedule": self._bool_or_none(
                data.get("industrial_training_in_academic_schedule")
            ),
            "source_import_batch": data.get("source_import_batch") or None,
        }
        try:
            return self.students.create(payload)
        except sqlite3.IntegrityError as exc:
            if "UNIQUE constraint failed: students.college_id, students.pin_number" in str(exc):
                raise ValueError("This PIN already exists for the selected college.") from exc
            raise

    def evaluate_eligibility(self, student_id: int, competition_level: str) -> dict[str, Any]:
        level = competition_level.strip().upper()
        if level not in LEVEL_CODES:
            raise ValueError("Competition level must be Regional or State.")
        student = self.students.get(student_id)
        if student is None:
            raise ValueError("Student not found.")
        registrations = self.events.list_student_registrations(student_id, LEVEL_CODES[level])
        result = self.eligibility.evaluate(
            dict(student),
            level.title(),
            proposed_events=[dict(row) for row in registrations],
        )
        self.connection.execute(
            """INSERT INTO eligibility_checks
               (student_id, competition_level_id, status, rule_version, reference_date, details_json)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                student_id, LEVEL_CODES[level], result["status"], result["rule_version"],
                result["reference_date"], json.dumps(result, ensure_ascii=False),
            ),
        )
        return result

    def register_for_event(
        self, student_id: int, event_id: int, competition_level: str
    ) -> int:
        level = competition_level.strip().upper()
        if level not in LEVEL_CODES:
            raise ValueError("Competition level must be Regional or State.")
        student = self.students.get(student_id)
        if student is None:
            raise ValueError("Student not found.")
        event = self.connection.execute(
            "SELECT * FROM events WHERE id=? AND is_active=1", (event_id,)
        ).fetchone()
        if event is None:
            raise ValueError("Active event not found.")
        if event["gender_category"] in {"Male", "Female"} and student["gender"] != event["gender_category"]:
            raise ValueError("Student gender does not match this event category.")

        current = [dict(row) for row in self.events.list_student_registrations(student_id, LEVEL_CODES[level])]
        proposed = dict(event)
        proposed["competition_level"] = level.title()
        evaluation = self.eligibility.evaluate(
            dict(student), level.title(), proposed_events=current + [proposed]
        )
        if evaluation["status"] == "INELIGIBLE":
            raise ValueError("Registration blocked: " + "; ".join(evaluation["errors"]))
        return self.events.register(student_id, event_id, LEVEL_CODES[level])
