import tempfile
import unittest
from pathlib import Path

from openpyxl import Workbook

from ipsgm.services.excel_workbook_inspector import ExcelWorkbookInspector, WorkbookInspectionError


class ExcelWorkbookInspectorTests(unittest.TestCase):
    def test_inspects_sheet_names_dimensions_and_preview(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "college.xlsx"
            workbook = Workbook()
            sheet = workbook.active
            sheet.title = "Entries"
            sheet.append(["PIN", "Student Name"])
            sheet.append(["26010-CM-001", "A Student"])
            workbook.create_sheet("Instructions")
            workbook.save(path)
            result = ExcelWorkbookInspector.inspect(path)
            self.assertEqual(result["sheet_count"], 2)
            self.assertEqual(result["sheets"][0]["name"], "Entries")
            self.assertEqual(result["sheets"][0]["max_row"], 2)
            self.assertEqual(result["sheets"][0]["preview"][1], ["26010-CM-001", "A Student"])

    def test_rejects_unsupported_file_type(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "college.xls"
            path.write_text("not an xlsx file")
            with self.assertRaises(WorkbookInspectionError):
                ExcelWorkbookInspector.inspect(path)


if __name__ == "__main__":
    unittest.main()
