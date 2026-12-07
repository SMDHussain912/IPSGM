import sqlite3
import tempfile
import unittest
from pathlib import Path

from ipsgm.database.connection import get_connection
from ipsgm.database.migrations import run_migrations
from ipsgm.services.student_service import StudentService


class StudentServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "students.sqlite3"
        self.migrations_dir = Path(__file__).resolve().parents[1] / "migrations"
        self.connection_context = get_connection(self.database_path)
        self.connection = self.connection_context.__enter__()
        run_migrations(self.connection, self.migrations_dir)
        self.connection.execute(
            "INSERT INTO colleges (college_code, name) VALUES ('010', 'Test Polytechnic')"
        )
        self.college_id = self.connection.execute(
            "SELECT id FROM colleges WHERE college_code='010'"
        ).fetchone()["id"]
        self.service = StudentService(self.connection)

    def tearDown(self):
        self.connection_context.__exit__(None, None, None)
        self.temp_dir.cleanup()

    def create_student(self, **overrides):
        data = {
            "college_id": self.college_id,
            "pin_number": "26010-CM-001",
            "participant_name": "Student One",
            "gender": "Male",
            "date_of_birth": "2007-05-01",
            "regular_student": True,
        }
        data.update(overrides)
        return self.service.create_student(data)

    def create_event(self, code, name, event_type=None, category="Male"):
        return self.connection.execute(
            """INSERT INTO events (event_code, event_name, sport_type, event_type, gender_category)
               VALUES (?, ?, 'athletics', ?, ?)""",
            (code, name, event_type, category),
        ).lastrowid

    def test_create_and_retrieve_student(self):
        student_id = self.create_student()
        row = self.connection.execute(
            "SELECT * FROM students WHERE id=?", (student_id,)
        ).fetchone()
        self.assertEqual(row["pin_number"], "26010-CM-001")
        self.assertEqual(row["participant_name"], "Student One")

    def test_duplicate_pin_within_college_is_rejected(self):
        self.create_student()
        with self.assertRaisesRegex(ValueError, "PIN already exists"):
            self.create_student(participant_name="Second Student")

    def test_eligibility_check_is_persisted(self):
        student_id = self.create_student()
        result = self.service.evaluate_eligibility(student_id, "Regional")
        self.assertIn(result["status"], {"ELIGIBLE", "NEEDS_REVIEW"})
        self.assertTrue(any("Student status confirmed" in item for item in result["passed"]))
        saved = self.connection.execute(
            "SELECT status, rule_version, details_json FROM eligibility_checks"
        ).fetchone()
        self.assertEqual(saved["status"], result["status"])
        self.assertIn(result["rule_version"], saved["details_json"])

    def test_student_can_be_updated_without_changing_pin_or_college(self):
        student_id = self.create_student()
        self.service.update_student(student_id, {
            "participant_name": "  Updated   Name ",
            "gender": "Female",
            "date_of_birth": "2007-06-01",
            "year_or_branch": "2nd Year CM",
            "mobile": "9876543210",
            "regular_student": True,
            "industrial_training": False,
            "industrial_training_in_academic_schedule": False,
        })
        row = self.connection.execute(
            "SELECT * FROM students WHERE id=?", (student_id,)
        ).fetchone()
        self.assertEqual(row["participant_name"], "Updated Name")
        self.assertEqual(row["gender"], "Female")
        self.assertEqual(row["pin_number"], "26010-CM-001")
        self.assertEqual(row["college_id"], self.college_id)

    def test_student_can_be_soft_deactivated(self):
        student_id = self.create_student()
        self.assertTrue(self.service.deactivate_student(student_id))
        row = self.connection.execute(
            "SELECT is_active FROM students WHERE id=?", (student_id,)
        ).fetchone()
        self.assertEqual(row["is_active"], 0)
        with self.assertRaisesRegex(ValueError, "not found"):
            self.service.deactivate_student(student_id)

    def test_gender_alias_is_normalized(self):
        student_id = self.create_student(gender="m")
        row = self.connection.execute(
            "SELECT gender FROM students WHERE id=?", (student_id,)
        ).fetchone()
        self.assertEqual(row["gender"], "Male")

    def test_registration_rejects_gender_mismatch(self):
        student_id = self.create_student()
        event_id = self.create_event("100M", "100 Metres", "track", "Female")
        with self.assertRaisesRegex(ValueError, "gender does not match"):
            self.service.register_for_event(student_id, event_id, "Regional")

    def test_registration_blocks_over_limit_athletics_event(self):
        student_id = self.create_student()
        for index in range(3):
            event_id = self.create_event(f"T{index}", f"Track {index}", "track")
            self.service.register_for_event(student_id, event_id, "Regional")
        fourth = self.create_event("T4", "Track 4", "track")
        with self.assertRaisesRegex(ValueError, "maximum is 3"):
            self.service.register_for_event(student_id, fourth, "Regional")

    def test_duplicate_registration_is_rejected_by_database(self):
        student_id = self.create_student()
        event_id = self.create_event("T1", "Track 1", "track")
        self.service.register_for_event(student_id, event_id, "Regional")
        with self.assertRaises(sqlite3.IntegrityError):
            self.service.register_for_event(student_id, event_id, "Regional")


if __name__ == "__main__":
    unittest.main()
