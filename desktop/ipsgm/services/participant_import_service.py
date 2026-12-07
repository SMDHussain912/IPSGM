from __future__ import annotations

import sqlite3
import uuid
from typing import Any

from ipsgm.repositories.student_repository import StudentRepository


class ParticipantImportService:
    """Imports operator-approved workbook rows atomically and records an audit batch."""

    STUDENT_FIELDS = {
        "pin_number", "participant_name", "gender", "date_of_birth",
        "year_or_branch", "mobile",
    }

    def __init__(self, connection: sqlite3.Connection):
        self.connection = connection
        self.students = StudentRepository(connection)

    def import_records(
        self,
        *,
        college_id: int,
        source_file: str,
        source_sheet: str,
        records: list[dict[str, Any]],
        invalid_count: int = 0,
    ) -> dict[str, Any]:
        if not records:
            raise ValueError("There are no valid participant records to import.")
        if invalid_count < 0:
            raise ValueError("Invalid row count cannot be negative.")
        college = self.connection.execute(
            "SELECT id, is_active FROM colleges WHERE id=?", (college_id,)
        ).fetchone()
        if college is None or not college["is_active"]:
            raise ValueError("Select an active college before importing participants.")

        batch_id = str(uuid.uuid4())
        inserted = []
        duplicates = []
        for index, record in enumerate(records, start=1):
            pin = str(record.get("pin_number") or "").strip().upper()
            name = " ".join(str(record.get("participant_name") or "").split())
            if not pin or not name:
                raise ValueError(f"Record {index} is missing a required PIN or participant name.")
            existing = self.students.find_by_pin(college_id, pin)
            if existing is not None:
                duplicates.append({"row": index, "pin_number": pin, "student_id": existing["id"]})
                continue
            payload = {key: record.get(key) for key in self.STUDENT_FIELDS}
            payload.update({
                "college_id": college_id,
                "pin_number": pin,
                "participant_name": name,
                "regular_student": None,
                "industrial_training": None,
                "industrial_training_in_academic_schedule": None,
                "source_import_batch": batch_id,
            })
            inserted.append(payload)

        total = len(records) + invalid_count
        status = "COMPLETED_WITH_SKIPS" if duplicates or invalid_count else "COMPLETED"
        # The caller uses get_connection(), which commits only after this method returns.
        # A savepoint ensures this import can roll back without discarding earlier work
        # in an outer transaction.
        self.connection.execute("SAVEPOINT participant_import")
        try:
            for payload in inserted:
                self.students.create(payload)
            self.connection.execute(
                """INSERT INTO import_batches
                   (id, college_id, source_file, source_sheet, status, total_rows,
                    inserted_rows, duplicate_rows, invalid_rows)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (batch_id, college_id, source_file, source_sheet, status, total,
                 len(inserted), len(duplicates), invalid_count),
            )
            self.connection.execute("RELEASE SAVEPOINT participant_import")
        except Exception:
            self.connection.execute("ROLLBACK TO SAVEPOINT participant_import")
            self.connection.execute("RELEASE SAVEPOINT participant_import")
            raise

        return {
            "batch_id": batch_id,
            "status": status,
            "total_rows": total,
            "inserted": len(inserted),
            "duplicates": duplicates,
            "invalid": invalid_count,
        }

    def list_batches(self, college_id: int | None = None):
        if college_id is None:
            return self.connection.execute(
                """SELECT b.*, c.college_code, c.name AS college_name
                   FROM import_batches b JOIN colleges c ON c.id=b.college_id
                   ORDER BY b.created_at DESC"""
            ).fetchall()
        return self.connection.execute(
            """SELECT b.*, c.college_code, c.name AS college_name
               FROM import_batches b JOIN colleges c ON c.id=b.college_id
               WHERE b.college_id=? ORDER BY b.created_at DESC""",
            (college_id,),
        ).fetchall()
