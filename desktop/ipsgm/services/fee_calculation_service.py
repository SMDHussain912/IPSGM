from __future__ import annotations

import sqlite3
from typing import Mapping


class FeeCalculationService:
    """Calculates IPSGM charges using the fee schedule transcribed from pages 9-10."""

    LEVEL_FEES_PAISE = {"REGIONAL": 40000, "STATE": 60000}
    FACULTY_EVENT_FEE_PAISE = 50000
    PARTICIPANT_ACCOMMODATION_PAISE = 40000
    OFFICIATING_FACULTY_DAY_PAISE = 50000
    INSTITUTION_PER_STUDENT_PAISE = 5000
    INSTITUTION_MINIMUM_PAISE = 75000

    def __init__(self, connection: sqlite3.Connection):
        self.connection = connection

    def calculate_college(
        self,
        *,
        college_id: int,
        competition_level: str,
        participant_accommodation_days: Mapping[int, int] | None = None,
        participating_faculty_accommodation_days: Mapping[int, int] | None = None,
        officiating_faculty_accommodation_days: Mapping[int, int] | None = None,
    ) -> dict:
        level = str(competition_level or "").strip().upper()
        if level not in self.LEVEL_FEES_PAISE:
            raise ValueError("Competition level must be Regional or State.")
        college = self.connection.execute(
            "SELECT id, name, student_strength FROM colleges WHERE id=? AND is_active=1",
            (college_id,),
        ).fetchone()
        if college is None:
            raise ValueError("Active college not found.")

        participant_ids = [
            row["student_id"] for row in self.connection.execute(
                """SELECT DISTINCT a.student_id
                   FROM event_assignments a JOIN students s ON s.id=a.student_id
                   WHERE s.college_id=? AND s.is_active=1
                     AND a.competition_level_id=? AND a.is_active=1""",
                (college_id, self._level_id(level)),
            ).fetchall()
        ]
        staff_event_count = self.connection.execute(
            """SELECT COUNT(*) FROM staff_event_assignments a
               JOIN staff_members s ON s.id=a.staff_id
               WHERE s.college_id=? AND s.is_active=1
                 AND a.competition_level_id=?""",
            (college_id, self._level_id(level)),
        ).fetchone()[0]

        lines = []
        student_fee = len(participant_ids) * self.LEVEL_FEES_PAISE[level]
        lines.append(self._line("Student participation fee", len(participant_ids),
                                self.LEVEL_FEES_PAISE[level], student_fee,
                                "One charge per participant per competition level."))
        faculty_fee = int(staff_event_count) * self.FACULTY_EVENT_FEE_PAISE
        lines.append(self._line("Participating faculty event fee", int(staff_event_count),
                                self.FACULTY_EVENT_FEE_PAISE, faculty_fee,
                                "One charge per faculty event assignment at this level."))

        accommodation = participant_accommodation_days or {}
        faculty_accommodation = participating_faculty_accommodation_days or {}
        officiating_accommodation = officiating_faculty_accommodation_days or {}
        participant_days = self._validated_days(accommodation)
        faculty_days = self._validated_days(faculty_accommodation)
        officiating_days = self._validated_days(officiating_accommodation)
        participant_accommodation = participant_days * self.PARTICIPANT_ACCOMMODATION_PAISE
        faculty_accommodation_total = faculty_days * self.PARTICIPANT_ACCOMMODATION_PAISE
        officiating_total = officiating_days * self.OFFICIATING_FACULTY_DAY_PAISE
        lines.extend([
            self._line("Participant accommodation", participant_days,
                       self.PARTICIPANT_ACCOMMODATION_PAISE, participant_accommodation,
                       "Per participant/team member per day."),
            self._line("Participating faculty accommodation", faculty_days,
                       self.PARTICIPANT_ACCOMMODATION_PAISE, faculty_accommodation_total,
                       "Participating faculty treated as team members for accommodation."),
            self._line("Officiating faculty accommodation", officiating_days,
                       self.OFFICIATING_FACULTY_DAY_PAISE, officiating_total,
                       "Per officiating faculty member per day."),
        ])

        if college["student_strength"] is None:
            institution_line = {
                "description": "Institution contribution",
                "quantity": None, "unit_amount": 50, "amount": None,
                "note": "Enter the institution's total enrolled student strength; ₹50 per student, minimum ₹750.",
                "needs_input": True,
            }
            institution_amount = None
        else:
            institution_amount = max(
                int(college["student_strength"]) * self.INSTITUTION_PER_STUDENT_PAISE,
                self.INSTITUTION_MINIMUM_PAISE,
            )
            institution_line = self._line(
                "Institution contribution", int(college["student_strength"]),
                self.INSTITUTION_PER_STUDENT_PAISE, institution_amount,
                "₹50 per enrolled student, minimum ₹750; institution-wide contribution.",
            )
            institution_line["minimum_applied"] = institution_amount == self.INSTITUTION_MINIMUM_PAISE
            institution_line["level_independent"] = True
        lines.append(institution_line)

        level_total = student_fee + faculty_fee + participant_accommodation + faculty_accommodation_total + officiating_total
        total = None if institution_amount is None else level_total + institution_amount
        return {
            "college_id": college_id,
            "college_name": college["name"],
            "competition_level": level.title(),
            "participant_count": len(participant_ids),
            "faculty_event_count": int(staff_event_count),
            "institution_contribution": self._rupees(institution_amount) if institution_amount is not None else None,
            "level_total": self._rupees(level_total),
            "grand_total": self._rupees(total) if total is not None else None,
            "complete": institution_amount is not None,
            "lines": lines,
            "currency": "INR",
        }

    def _level_id(self, code: str) -> int:
        row = self.connection.execute(
            "SELECT id FROM competition_levels WHERE code=?", (code,)
        ).fetchone()
        if row is None:
            raise ValueError(f"Competition level {code.title()} is not configured.")
        return int(row["id"])

    @staticmethod
    def _validated_days(values: Mapping[int, int]) -> int:
        total = 0
        for person_id, days in values.items():
            if int(person_id) <= 0 or int(days) < 0:
                raise ValueError("Accommodation days must be non-negative and linked to valid person IDs.")
            total += int(days)
        return total

    @staticmethod
    def _rupees(paise: int) -> int | float:
        return paise / 100

    @classmethod
    def _line(cls, description: str, quantity: int, unit_paise: int,
              total_paise: int, note: str) -> dict:
        return {
            "description": description,
            "quantity": quantity,
            "unit_amount": cls._rupees(unit_paise),
            "amount": cls._rupees(total_paise),
            "note": note,
        }
