from __future__ import annotations

import sqlite3
from typing import Any

from ipsgm.repositories.event_repository import EventRepository


class EventService:
    """Validates and manages the IPSGM event catalogue."""

    SPORT_TYPES = {"athletics", "games"}
    EVENT_TYPES = {"track", "field"}
    GENDER_CATEGORIES = {"Male", "Female", "Mixed", "Open"}

    def __init__(self, connection: sqlite3.Connection):
        self.repository = EventRepository(connection)

    @classmethod
    def normalize(cls, data: dict[str, Any]) -> dict[str, str | None]:
        code = str(data.get("event_code") or "").strip().lower()
        name = " ".join(str(data.get("event_name") or "").split())
        sport_type = str(data.get("sport_type") or "").strip().casefold()
        event_type = str(data.get("event_type") or "").strip().casefold() or None
        gender = str(data.get("gender_category") or "").strip().title() or None

        if not code:
            raise ValueError("Event code is required.")
        if not name:
            raise ValueError("Event name is required.")
        if sport_type not in cls.SPORT_TYPES:
            raise ValueError("Sport type must be Athletics or Games.")
        if sport_type == "athletics" and event_type not in cls.EVENT_TYPES:
            raise ValueError("Athletics events must be classified as Track or Field.")
        if sport_type == "games" and event_type is not None:
            raise ValueError("Games events cannot have a Track/Field classification.")
        if gender is not None and gender not in cls.GENDER_CATEGORIES:
            raise ValueError("Gender category must be Male, Female, Mixed or Open.")
        return {
            "event_code": code,
            "event_name": name,
            "sport_type": sport_type,
            "event_type": event_type if sport_type == "athletics" else None,
            "gender_category": gender,
            "chest_short_code": str(data.get("chest_short_code") or code).strip().lower(),
        }

    def create_event(self, data: dict[str, Any]) -> int:
        return self.repository.create_event(self.normalize(data))

    def list_events(self):
        return self.repository.list_events()
