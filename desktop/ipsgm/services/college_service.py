from __future__ import annotations

import sqlite3
from typing import Any

from ipsgm.database.connection import get_connection
from ipsgm.repositories.college_repository import CollegeRepository

FIELDS = ("college_code", "name", "district", "address", "contact_person", "contact_phone", "contact_email")


class CollegeService:
    """Validates college input and coordinates SQLite operations."""

    @staticmethod
    def _normalize(data: dict[str, Any]) -> dict[str, str | None]:
        normalized = {field: (str(data.get(field) or "").strip() or None) for field in FIELDS}
        raw_strength = data.get("student_strength")
        if raw_strength in (None, ""):
            normalized["student_strength"] = None
        else:
            try:
                normalized["student_strength"] = int(raw_strength)
            except (TypeError, ValueError) as exc:
                raise ValueError("Total student strength must be a whole number.") from exc
            if normalized["student_strength"] < 0:
                raise ValueError("Total student strength cannot be negative.")
        normalized["college_code"] = (normalized["college_code"] or "").upper()
        normalized["name"] = normalized["name"] or ""
        if not normalized["college_code"]:
            raise ValueError("College code is required.")
        if not normalized["name"]:
            raise ValueError("College name is required.")
        if len(normalized["college_code"]) > 20:
            raise ValueError("College code cannot exceed 20 characters.")
        if len(normalized["name"]) > 200:
            raise ValueError("College name cannot exceed 200 characters.")
        if normalized["contact_email"]:
            from re import fullmatch
            if not fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", normalized["contact_email"]):
                raise ValueError("Enter a valid contact email address.")
        return normalized

    def create_college(self, data: dict[str, Any]) -> int:
        normalized = self._normalize(data)
        try:
            with get_connection() as connection:
                return CollegeRepository(connection).create(normalized)
        except sqlite3.IntegrityError as exc:
            if "colleges.college_code" in str(exc):
                raise ValueError("That college code already exists.") from exc
            raise

    def list_colleges(self, search: str = "", include_inactive: bool = False):
        with get_connection() as connection:
            return [dict(row) for row in CollegeRepository(connection).list(search, include_inactive)]

    def get_college(self, college_id: int):
        with get_connection() as connection:
            row = CollegeRepository(connection).get(college_id)
            return dict(row) if row else None

    def update_college(self, college_id: int, data: dict[str, Any]) -> None:
        normalized = self._normalize(data)
        try:
            with get_connection() as connection:
                if not CollegeRepository(connection).update(college_id, normalized):
                    raise ValueError("College was not found or is inactive.")
        except sqlite3.IntegrityError as exc:
            if "colleges.college_code" in str(exc):
                raise ValueError("That college code already exists.") from exc
            raise

    def deactivate_college(self, college_id: int) -> None:
        with get_connection() as connection:
            if not CollegeRepository(connection).deactivate(college_id):
                raise ValueError("College was not found or is already inactive.")
