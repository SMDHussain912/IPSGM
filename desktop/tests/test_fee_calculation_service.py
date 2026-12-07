import tempfile
import unittest
from pathlib import Path

from ipsgm.database.connection import get_connection
from ipsgm.database.migrations import run_migrations
from ipsgm.services.fee_calculation_service import FeeCalculationService
from ipsgm.services.staff_service import StaffService
from ipsgm.services.room_allocation_service import RoomAllocationService


class FeeCalculationServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.context = get_connection(Path(self.temp_dir.name) / "fees.sqlite3")
        self.connection = self.context.__enter__()
        run_migrations(self.connection, Path(__file__).resolve().parents[1] / "migrations")
        self.college_id = self.connection.execute(
            """INSERT INTO colleges (college_code, name, student_strength)
               VALUES ('010', 'Test Polytechnic', 100)"""
        ).lastrowid
        self.level_id = self.connection.execute(
            "SELECT id FROM competition_levels WHERE code='REGIONAL'"
        ).fetchone()["id"]
        self.student_id = self.connection.execute(
            """INSERT INTO students
               (college_id, pin_number, participant_name, gender, date_of_birth,
                regular_student, industrial_training, industrial_training_in_academic_schedule)
               VALUES (?, 'PIN-001', 'Student One', 'Male', '2007-05-01', 1, 0, 0)""",
            (self.college_id,),
        ).lastrowid
        self.staff = StaffService(self.connection)
        self.faculty_id = self.staff.create_staff(
            college_id=self.college_id, full_name="Faculty One",
            staff_category="PARTICIPATING_FACULTY", gender="Male",
        )
        self.officiating_id = self.staff.create_staff(
            college_id=self.college_id, full_name="Official One",
            staff_category="OFFICIATING", gender="Male",
        )
        self.fees = FeeCalculationService(self.connection)

    def tearDown(self):
        self.context.__exit__(None, None, None)
        self.temp_dir.cleanup()

    def test_student_fee_is_once_per_level_and_faculty_fee_is_per_event(self):
        kabaddi = self.connection.execute(
            "SELECT id FROM events WHERE event_code='game-b-kabaddi'"
        ).fetchone()["id"]
        chess = self.connection.execute(
            "SELECT id FROM events WHERE event_code='game-b-chess'"
        ).fetchone()["id"]
        self.connection.execute(
            """INSERT INTO event_assignments
               (student_id,event_id,competition_level_id,chest_number)
               VALUES (?,?,?,'010-kbd-01')""",
            (self.student_id, kabaddi, self.level_id),
        )
        self.connection.execute(
            """INSERT INTO event_assignments
               (student_id,event_id,competition_level_id,chest_number)
               VALUES (?,?,?,'010-chess-01')""",
            (self.student_id, chess, self.level_id),
        )
        for code in ("staff-men-table-tennis", "staff-men-badminton"):
            event_id = self.connection.execute(
                "SELECT id FROM staff_events WHERE event_code=?", (code,)
            ).fetchone()["id"]
            self.staff.assign_event(
                staff_id=self.faculty_id, staff_event_id=event_id,
                competition_level="Regional",
            )
        result = self.fees.calculate_college(
            college_id=self.college_id, competition_level="Regional"
        )
        self.assertEqual(result["participant_count"], 1)
        self.assertEqual(result["level_dues"], 1400.0)
        self.assertEqual(result["institution_contribution"], 5000.0)
        self.assertEqual(result["total_college_dues"], 6400.0)

    def test_minimum_institution_contribution_applies(self):
        self.connection.execute(
            "UPDATE colleges SET student_strength=10 WHERE id=?", (self.college_id,)
        )
        result = self.fees.calculate_college(
            college_id=self.college_id, competition_level="State"
        )
        self.assertEqual(result["institution_contribution"], 750.0)

    def test_accommodation_and_officiating_honorarium_are_separated(self):
        rooms = RoomAllocationService(self.connection)
        room_id = rooms.create_room(
            host_college_id=self.college_id, room_number="A-101", capacity=10
        )
        allocation_id = rooms.allocate_room(
            room_id=room_id, participant_college_id=self.college_id,
            competition_level="Regional", allocated_beds=5, stay_days=3,
        )
        rooms.set_occupancy(allocation_id, 5)
        result = self.fees.calculate_college(
            college_id=self.college_id,
            competition_level="Regional",
            officiating_faculty_days={self.officiating_id: 2},
        )
        accommodation = next(
            line for line in result["lines"]
            if line["description"] == "Participant/team-member accommodation"
        )
        self.assertEqual(accommodation["amount"], 6000.0)
        self.assertEqual(result["host_expense_total"], 1000.0)
        self.assertNotIn("Officiating umpire/referee honorarium",
                         [line["description"] for line in result["lines"]])


if __name__ == "__main__":
    unittest.main()
