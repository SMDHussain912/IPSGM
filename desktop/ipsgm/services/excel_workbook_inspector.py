from __future__ import annotations

from pathlib import Path
from typing import Any

from openpyxl import load_workbook

SUPPORTED_EXTENSIONS = {".xlsx", ".xlsm"}


class WorkbookInspectionError(ValueError):
    """Raised when a workbook cannot be safely inspected."""


class ExcelWorkbookInspector:
    """Reads workbook structure without changing the source file or database."""

    @staticmethod
    def inspect(path: str | Path, preview_rows: int = 12) -> dict[str, Any]:
        source = Path(path)
        if source.suffix.lower() not in SUPPORTED_EXTENSIONS:
            raise WorkbookInspectionError("Unsupported file type. Select an .xlsx or .xlsm workbook.")
        if not source.is_file():
            raise WorkbookInspectionError("The selected workbook does not exist.")
        if preview_rows < 1 or preview_rows > 100:
            raise WorkbookInspectionError("Preview rows must be between 1 and 100.")
        try:
            workbook = load_workbook(source, read_only=True, data_only=True)
        except Exception as exc:
            raise WorkbookInspectionError("Could not open this workbook. It may be damaged or password-protected.") from exc
        try:
            sheets = []
            for worksheet in workbook.worksheets:
                rows = []
                for row in worksheet.iter_rows(min_row=1, max_row=preview_rows, values_only=True):
                    rows.append([ExcelWorkbookInspector._display(value) for value in row])
                sheets.append({
                    "name": worksheet.title,
                    "max_row": worksheet.max_row,
                    "max_column": worksheet.max_column,
                    "preview": rows,
                })
            return {"file_name": source.name, "sheet_count": len(sheets), "sheets": sheets}
        finally:
            workbook.close()

    @staticmethod
    def _display(value: Any) -> str:
        if value is None:
            return ""
        if hasattr(value, "isoformat"):
            return value.isoformat()
        return str(value)
