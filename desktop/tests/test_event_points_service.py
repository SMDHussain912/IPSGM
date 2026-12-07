import tempfile
import unittest
from pathlib import Path

from ipsgm.database.connection import get_connection
from ipsgm.database.migrations import run_migrations
from ipsgm.services.event_points_service import EventPointsService


class EventPointsServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.context = get_connection(Path(self.temp_dir.name) / "points.sqlite3")
        self.connection = self.context.__enter__()
        run_migrations(self.connection, Path(__file__).resolve().parents[1] / "migrations")
        self.college_id = self.connection.execute(
            "INSERT INTO colleges (college_code,name) VALUES ('010','Test College')"
        ).lastrowid
        self.level_id = self.connection.execute(
            "SELECT id FROM competition_levels WHERE code='REGIONAL'"
        ).fetchone()["id"]
        self.event_id = self.connection.execute(
            "SELECT id FROM events WHERE event_code='game-b-kabaddi'"
        ).fetchone()["id"]
        self.assignment_ids = []
        for index in range(2):
            student_id = self.connection.execute(
                """INSERT INTO students (college_id,pin_number,participant_name,gender)
                   VALUES (?,?,?,'Male')""",
                (self.college_id, f"PIN-{index}", f"Player {index}"),
            ).lastrowid
            assignment_id = self.connection.execute(
                """INSERT INTO event_assignments
                   (student_id,event_id,competition_level_id,chest_number)
                   VALUES (?,?,?,?)""",
                (student_id, self.event_id, self.level_id, f"010-kbd-0{index+1}"),
            ).lastrowid
            self.assignment_ids.append(assignment_id)
        self.service = EventPointsService(self.connection)

    def tearDown(self):
        self.context.__exit__(None, None, None)
        self.temp_dir.cleanup()

    def test_team_result_awards_points_once_to_college_and_to_each_player(self):
        self.service.record_result(
            event_id=self.event_id, competition_level="Regional",
            college_id=self.college_id, place=1,
            assignment_ids=self.assignment_ids,
        )
        standings = self.service.college_standings(competition_level="Regional")
        self.assertEqual(standings[0]["total_points"], 10)
        players = self.service.participant_points(competition_level="Regional")
        self.assertEqual(len(players), 2)
        self.assertEqual([row["points"] for row in players], [10, 10])

    def test_sports_fourth_place_scores_only_when_tied(self):
        sports_event = self.connection.execute(
            "SELECT id FROM events WHERE event_code='ath-b-100m'"
        ).fetchone()["id"]
        student_id = self.connection.execute(
            """INSERT INTO students (college_id,pin_number,participant_name,gender)
               VALUES (?,'PIN-SPORT','Runner','Male')""",
            (self.college_id,),
        ).lastrowid
        assignment_id = self.connection.execute(
            """INSERT INTO event_assignments
               (student_id,event_id,competition_level_id,chest_number)
               VALUES (?,?,?,'010-100m-01')""",
            (student_id, sports_event, self.level_id),
        ).lastrowid
        self.service.record_result(
            event_id=sports_event, competition_level="Regional",
            college_id=self.college_id, place=4, assignment_ids=[assignment_id],
            tied=False,
        )
        self.assertEqual(self.service.college_standings(sport_type="athletics")[0]["total_points"], 0)
        self.service.record_result(
            event_id=sports_event, competition_level="Regional",
            college_id=self.college_id, place=4, assignment_ids=[assignment_id],
            tied=True,
        )
        self.assertEqual(self.service.college_standings(sport_type="athletics")[0]["total_points"], 1)

    def test_two_individual_athletes_from_one_college_can_place_in_same_event(self):
        event_id = self.connection.execute(
            "SELECT id FROM events WHERE event_code='ath-b-100m'"
        ).fetchone()["id"]
        assignment_ids = []
        for index in range(2):
            student_id = self.connection.execute(
                """INSERT INTO students (college_id,pin_number,participant_name,gender)
                   VALUES (?,?,?,'Male')""",
                (self.college_id, f"PIN-R{index}", f"Runner {index}"),
            ).lastrowid
            assignment_ids.append(self.connection.execute(
                """INSERT INTO event_assignments
                   (student_id,event_id,competition_level_id,chest_number)
                   VALUES (?,?,?,?)""",
                (student_id, event_id, self.level_id, f"010-100m-0{index+1}"),
            ).lastrowid)
        self.service.record_result(
            event_id=event_id, competition_level="Regional",
            college_id=self.college_id, place=1, assignment_ids=[assignment_ids[0]],
        )
        self.service.record_result(
            event_id=event_id, competition_level="Regional",
            college_id=self.college_id, place=3, assignment_ids=[assignment_ids[1]],
        )
        standings = self.service.college_standings(sport_type="athletics")
        self.assertEqual(standings[0]["total_points"], 7)

    def test_games_fourth_place_has_no_points(self):
        self.assertEqual(EventPointsService.points_for("games", 4), 0)


if __name__ == "__main__":
    unittest.main()
