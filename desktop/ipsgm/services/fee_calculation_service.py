from __future__ import annotations

import sqlite3
from typing import Mapping


class FeeCalculationService:
    """Calculates college dues and separately reports host-paid officiating honorarium."""

    LEVEL_FEES_PAISE = {"REGIONAL": 40000, "STATE": 60000}
    FACULTY_EVENT_FEE_PAISE = 50000
    PARTICIPANT_ACCOMMODATION_PAISE = 40000
    OFFICIATING_HONORARIUM_PAISE = 50000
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
        officiating_faculty_days: Mapping[int, int] | None = None,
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
        level_id = self._level_id(level)

        participant_ids = [
            row["student_id"] for row in self.connection.execute(
                """SELECT DISTINCT a.student_id
                   FROM event_assignments a JOIN students s ON s.id=a.student_id
                   WHERE s.college_id=? AND s.is_active=1
                     AND a.competition_level_id=? AND a.is_active=1""",
                (college_id, level_id),
            ).fetchall()
        ]
        staff_event_count = int(self.connection.execute(
            """SELECT COUNT(*) FROM staff_event_assignments a
               JOIN staff_members s ON s.id=a.staff_id
               WHERE s.college_id=? AND s.is_active=1
                 AND a.competition_level_id=?""",
            (college_id, level_id),
        ).fetchone()[0])

        lines = []
        student_fee = len(participant_ids) * self.LEVEL_FEES_PAISE[level]
        lines.append(self._line(
            "Student participation fee", len(participant_ids),
            self.LEVEL_FEES_PAISE[level], student_fee,
            "Charged once per participant per competition level, regardless of event count.",
        ))
        faculty_fee = staff_event_count * self.FACULTY_EVENT_FEE_PAISE
        lines.append(self._line(
            "Participating faculty event fee", staff_event_count,
            self.FACULTY_EVENT_FEE_PAISE, faculty_fee,
            "Charged for each participating faculty event at this competition level.",
        ))

        student_days = self._validated_days(participant_accommodation_days or {})
        faculty_days = self._validated_days(participating_faculty_accommodation_days or {})
        accommodation_days = student_days + faculty_days
        accommodation_total = accommodation_days * self.PARTICIPANT_ACCOMMODATION_PAISE
        lines.append(self._line(
            "Participant/team-member accommodation", accommodation_days,
            self.PARTICIPANT_ACCOMMODATION_PAISE, accommodation_total,
            "₹400 per participant/team member per day. Student and participating faculty days are included.",
        ))

        if college["student_strength"] is None:
            institution_amount = None
            institution_line = {
                "description": "Institution contribution",
                "quantity": None, "unit_amount": 50, "amount": None,
                "note": "Enter total enrolled student strength; ₹50 per enrolled student, minimum ₹750.",
                "needs_input": True, "level_independent": True,
            }
        else:
            institution_amount = max(
                int(college["student_strength"]) * self.INSTITUTION_PER_STUDENT_PAISE,
                self.INSTITUTION_MINIMUM_PAISE,
            )
            institution_line = self._line(
                "Institution contribution", int(college["student_strength"]),
                self.INSTITUTION_PER_STUDENT_PAISE, institution_amount,
                "₹50 per enrolled student, minimum ₹750; institution-wide and not repeated per competition level.",
            )
            institution_line["minimum_applied"] = institution_amount == self.INSTITUTION_MINIMUM_PAISE
            institution_line["level_independent"] = True
        lines.append(institution_line)

        level_total = student_fee + faculty_fee + accommodation_total
        college_total = None if institution_amount is None else level_total + institution_amount

        officiating_days = self._validated_days(officiating_faculty_days or {})
        host_honorarium = officiating_days * self.OFFICIATING_HONORARIUM_PAISE
        host_expenses = [self._line(
            "Officiating umpire/referee honorarium", officiating_days,
            self.OFFICIATING_HONORARIUM_PAISE, host_honorarium,
            "₹500 per officiating umpire/referee per day, paid by the host institution; not a college participation fee.",
        )]

        return {
            "college_id": college_id,
            "college_name": college["name"],
            "competition_level": level.title(),
            "participant_count": len(participant_ids),
            "faculty_event_count": staff_event_count,
            "level_dues": self._rupees(level_total),
            "institution_contribution": self._rupees(institution_amount) if institution_amount is not None else None,
            "total_college_dues": self._rupees(college_total) if college_total is not None else None,
            "complete": institution_amount is not None,
            "lines": lines,
            "host_expenses": host_expenses,
            "host_expense_total": self._rupees(host_honorarium),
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
