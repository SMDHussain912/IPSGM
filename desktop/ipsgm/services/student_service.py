from __future__ import annotations

import json
import sqlite3
from typing import Any

from ipsgm.repositories.event_repository import EventRepository
from ipsgm.repositories.student_repository import StudentRepository
from ipsgm.services.participant_eligibility_service import ParticipantEligibilityService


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

    def _competition_level_id(self, level: str) -> int:
        row = self.connection.execute(
            "SELECT id FROM competition_levels WHERE code = ?", (level,)
        ).fetchone()
        if row is None:
            raise ValueError(f"Competition level is not configured: {level.title()}.")
        return int(row["id"])

    @staticmethod
    def _eligibility_student(student: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
        payload = dict(student)
        for field in (
            "regular_student",
            "industrial_training",
            "industrial_training_in_academic_schedule",
        ):
            if payload.get(field) is not None:
                payload[field] = bool(payload[field])
        return payload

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
        gender_value = str(data.get("gender") or "").strip().casefold()
        gender_aliases = {
            "m": "Male", "male": "Male", "boy": "Male",
            "f": "Female", "female": "Female", "girl": "Female",
            "other": "Other",
        }
        gender = gender_aliases.get(gender_value)
        if gender_value and gender is None:
            raise ValueError("Gender must be Male, Female or Other.")
        payload = {
            "college_id": int(data["college_id"]),
            "pin_number": str(data["pin_number"]).strip().upper(),
            "participant_name": " ".join(str(data["participant_name"]).split()),
            "gender": gender,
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
        if level not in {"REGIONAL", "STATE"}:
            raise ValueError("Competition level must be Regional or State.")
        student = self.students.get(student_id)
        if student is None:
            raise ValueError("Student not found.")
        level_id = self._competition_level_id(level)
        registrations = self.events.list_student_registrations(student_id, level_id)
        result = self.eligibility.evaluate(
            self._eligibility_student(student),
            level.title(),
            proposed_events=[dict(row) for row in registrations],
        )
        self.connection.execute(
            """INSERT INTO eligibility_checks
               (student_id, competition_level_id, status, rule_version, reference_date, details_json)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                student_id, level_id, result["status"], result["rule_version"],
                result["reference_date"], json.dumps(result, ensure_ascii=False),
            ),
        )
        return result

    def register_for_event(
        self, student_id: int, event_id: int, competition_level: str
    ) -> int:
        level = competition_level.strip().upper()
        if level not in {"REGIONAL", "STATE"}:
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

        level_id = self._competition_level_id(level)
        current = [dict(row) for row in self.events.list_student_registrations(student_id, level_id)]
        proposed = dict(event)
        proposed["competition_level"] = level.title()
        evaluation = self.eligibility.evaluate(
            self._eligibility_student(student), level.title(), proposed_events=current + [proposed]
        )
        if evaluation["status"] == "INELIGIBLE":
            raise ValueError("Registration blocked: " + "; ".join(evaluation["errors"]))
        return self.events.register(student_id, event_id, level_id)


    def update_student(self, student_id: int, data: dict[str, Any]) -> bool:
        required = ("participant_name",)
        if any(data.get(key) in (None, "") for key in required):
            raise ValueError("Participant name is required.")
        gender_value = str(data.get("gender") or "").strip().casefold()
        gender_aliases = {
            "m": "Male", "male": "Male", "boy": "Male",
            "f": "Female", "female": "Female", "girl": "Female",
            "other": "Other",
        }
        gender = gender_aliases.get(gender_value)
        if gender_value and gender is None:
            raise ValueError("Gender must be Male, Female or Other.")
        payload = {
            "participant_name": " ".join(str(data["participant_name"]).split()),
            "gender": gender,
            "date_of_birth": data.get("date_of_birth") or None,
            "year_or_branch": data.get("year_or_branch") or None,
            "mobile": data.get("mobile") or None,
            "regular_student": self._bool_or_none(data.get("regular_student")),
            "industrial_training": self._bool_or_none(data.get("industrial_training")),
            "industrial_training_in_academic_schedule": self._bool_or_none(
                data.get("industrial_training_in_academic_schedule")
            ),
        }
        if not self.students.update(student_id, payload):
            raise ValueError("Active student record not found.")
        return True

    def deactivate_student(self, student_id: int) -> bool:
        if not self.students.deactivate(student_id):
            raise ValueError("Active student record not found.")
        return True
