from __future__ import annotations

import sqlite3


class EventPointsService:
    """Records event placements and calculates official IPSGM points."""

    SPORTS_POINTS = {1: 5, 2: 3, 3: 2, 4: 1}
    GAMES_POINTS = {1: 10, 2: 5, 3: 3}

    def __init__(self, connection: sqlite3.Connection):
        self.connection = connection

    @classmethod
    def points_for(cls, sport_type: str, place: int, tied: bool = False) -> int:
        sport = str(sport_type or "").strip().casefold()
        position = int(place)
        if sport == "athletics":
            if position == 4 and not tied:
                return 0
            return cls.SPORTS_POINTS.get(position, 0)
        if sport == "games":
            return cls.GAMES_POINTS.get(position, 0)
        raise ValueError("Unknown event category.")

    def record_result(self, *, event_id: int, competition_level: str,
                      college_id: int, place: int, assignment_ids: list[int],
                      tied: bool = False, result_note: str | None = None) -> int:
        if int(place) not in {1, 2, 3, 4}:
            raise ValueError("Place must be 1st, 2nd, 3rd or 4th.")
        if not assignment_ids:
            raise ValueError("Select at least one assigned participant for this result.")
        level_id = self._level_id(competition_level)
        event = self.connection.execute(
            "SELECT * FROM events WHERE id=? AND is_active=1", (event_id,)
        ).fetchone()
        if event is None:
            raise ValueError("Active event not found.")
        college = self.connection.execute(
            "SELECT id FROM colleges WHERE id=? AND is_active=1", (college_id,)
        ).fetchone()
        if college is None:
            raise ValueError("Active college not found.")
        ids = list(dict.fromkeys(int(item) for item in assignment_ids))
        relay = event["sport_type"] == "athletics" and event["event_code"].endswith(("100x4", "400x4"))
        if event["sport_type"] == "athletics" and not relay and len(ids) != 1:
            raise ValueError("An individual athletics result must have exactly one participant.")
        if relay and len(ids) != 4:
            raise ValueError("A relay result must include exactly four assigned participants.")
        capacity = self.connection.execute(
            "SELECT max_on_field + max_substitutes AS total FROM event_participation_limits WHERE event_id=?",
            (event_id,),
        ).fetchone()
        if capacity is not None and len(ids) > int(capacity["total"]):
            raise ValueError(f"This event result cannot contain more than {capacity['total']} participants.")
        placeholders = ",".join("?" for _ in ids)
        valid = self.connection.execute(
            f"""SELECT a.id FROM event_assignments a
                JOIN students s ON s.id=a.student_id
                WHERE a.id IN ({placeholders}) AND a.event_id=?
                  AND a.competition_level_id=? AND a.is_active=1
                  AND s.college_id=? AND s.is_active=1""",
            (*ids, event_id, level_id, college_id),
        ).fetchall()
        if len(valid) != len(ids):
            raise ValueError("Every selected participant must be actively assigned to this event, level and college.")
        existing = self.connection.execute(
            """SELECT id FROM event_results
               WHERE event_id=? AND competition_level_id=? AND college_id=? AND place=?""",
            (event_id, level_id, college_id, int(place)),
        ).fetchone()
        if existing:
            result_id = int(existing["id"])
            self.connection.execute(
                "UPDATE event_results SET place=?, tied=?, result_note=?, recorded_at=CURRENT_TIMESTAMP WHERE id=?",
                (int(place), int(bool(tied)), result_note, result_id),
            )
            self.connection.execute("DELETE FROM event_result_participants WHERE result_id=?", (result_id,))
        else:
            cursor = self.connection.execute(
                """INSERT INTO event_results
                   (event_id, competition_level_id, college_id, place, tied, result_note)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (event_id, level_id, college_id, int(place), int(bool(tied)), result_note),
            )
            result_id = int(cursor.lastrowid)
        for assignment_id in ids:
            self.connection.execute(
                "INSERT INTO event_result_participants (result_id, assignment_id) VALUES (?, ?)",
                (result_id, assignment_id),
            )
        return result_id

    def list_event_results(self, *, competition_level: str | None = None,
                           event_id: int | None = None):
        clauses = []
        params = []
        if competition_level:
            clauses.append("cl.code=?")
            params.append(str(competition_level).strip().upper())
        if event_id is not None:
            clauses.append("r.event_id=?")
            params.append(int(event_id))
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        return self.connection.execute(
            """SELECT r.*, e.event_name, e.sport_type, e.gender_category,
                      c.college_code, c.name AS college_name, cl.name AS competition_level,
                      COUNT(rp.id) AS participant_count
               FROM event_results r
               JOIN events e ON e.id=r.event_id
               JOIN colleges c ON c.id=r.college_id
               JOIN competition_levels cl ON cl.id=r.competition_level_id
               LEFT JOIN event_result_participants rp ON rp.result_id=r.id""" + where +
            " GROUP BY r.id ORDER BY e.event_name, r.place, c.college_code",
            params,
        ).fetchall()

    def participant_points(self, *, competition_level: str | None = None):
        clauses = []
        params = []
        if competition_level:
            clauses.append("cl.code=?")
            params.append(str(competition_level).strip().upper())
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        rows = self.connection.execute(
            """SELECT s.id AS student_id, s.pin_number, s.participant_name,
                      c.college_code, c.name AS college_name,
                      e.event_name, e.sport_type, r.place, r.tied,
                      cl.name AS competition_level
               FROM event_result_participants rp
               JOIN event_assignments a ON a.id=rp.assignment_id
               JOIN event_results r ON r.id=rp.result_id
               JOIN students s ON s.id=a.student_id
               JOIN colleges c ON c.id=s.college_id
               JOIN events e ON e.id=r.event_id
               JOIN competition_levels cl ON cl.id=r.competition_level_id""" + where +
            " ORDER BY s.participant_name, e.event_name",
            params,
        ).fetchall()
        return [
            {**dict(row), "points": self.points_for(row["sport_type"], row["place"], bool(row["tied"]))}
            for row in rows
        ]

    def college_standings(self, *, competition_level: str | None = None,
                          sport_type: str | None = None,
                          gender_category: str | None = None):
        clauses = []
        params = []
        if competition_level:
            clauses.append("cl.code=?")
            params.append(str(competition_level).strip().upper())
        if sport_type:
            clauses.append("e.sport_type=?")
            params.append(str(sport_type).strip().casefold())
        if gender_category:
            clauses.append("e.gender_category=?")
            params.append(str(gender_category).strip().title())
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        rows = self.connection.execute(
            """SELECT c.id AS college_id, c.college_code, c.name AS college_name,
                      SUM(CASE
                        WHEN e.sport_type='athletics' AND r.place=4 AND r.tied=0 THEN 0
                        WHEN e.sport_type='athletics' THEN CASE r.place WHEN 1 THEN 5 WHEN 2 THEN 3 WHEN 3 THEN 2 WHEN 4 THEN 1 ELSE 0 END
                        WHEN e.sport_type='games' THEN CASE r.place WHEN 1 THEN 10 WHEN 2 THEN 5 WHEN 3 THEN 3 ELSE 0 END
                        ELSE 0 END) AS total_points
               FROM event_results r
               JOIN events e ON e.id=r.event_id
               JOIN colleges c ON c.id=r.college_id
               JOIN competition_levels cl ON cl.id=r.competition_level_id""" + where +
            " GROUP BY c.id ORDER BY total_points DESC, c.name COLLATE NOCASE",
            params,
        ).fetchall()
        return [dict(row) for row in rows]

    def _level_id(self, level: str) -> int:
        row = self.connection.execute(
            "SELECT id FROM competition_levels WHERE code=?",
            (str(level or "").strip().upper(),),
        ).fetchone()
        if row is None:
            raise ValueError("Competition level must be Regional or State.")
        return int(row["id"])
