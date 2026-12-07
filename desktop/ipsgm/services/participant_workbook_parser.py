from __future__ import annotations

import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

from openpyxl import load_workbook


# Canonical participant fields and common labels seen in registration sheets.
# This is a starter vocabulary, not a fixed workbook template.
FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "pin_number": ("pin", "pin no", "pin number", "student pin", "roll no", "roll number", "enrollment no", "enrolment no", "admission number", "పిన్ నంబర్"),
    "participant_name": ("name", "student name", "name of student", "name of the student", "participant", "participant name", "competitor name", "పేరు"),
    "gender": ("gender", "sex", "boy girl", "boys/girls", "పురుషుడు స్త్రీ"),
    "date_of_birth": ("dob", "date of birth", "birth date", "పుట్టిన తేదీ"),
    "year_or_branch": ("year", "studying year", "class", "course year", "branch", "department", "కోర్సు"),
    "college_name": ("college", "college name", "institution", "institute name", "polytechnic name", "కళాశాల"),
    "event_name": ("event", "game", "sports", "sport", "event name", "game name", "discipline", "పోటీ"),
    "mobile": ("mobile", "mobile no", "phone", "contact number", "student mobile"),
}

REQUIRED_FIELDS = ("participant_name", "pin_number")


def normalize_header(value: Any) -> str:
    text = str(value or "").strip().lower()
    text = re.sub(r"[\r\n\t]+", " ", text)
    text = re.sub(r"[^\w\s]", " ", text, flags=re.UNICODE)
    return re.sub(r"\s+", " ", text).strip()


@dataclass(frozen=True)
class ColumnMatch:
    source_header: str
    target_field: str
    confidence: float
    method: str


class ParticipantWorkbookParser:
    """Detects likely participant tables and proposes field mappings."""

    def __init__(self, aliases: dict[str, tuple[str, ...]] | None = None):
        self.aliases = aliases or FIELD_ALIASES

    def inspect(self, path: str | Path, scan_rows: int = 30) -> dict[str, Any]:
        source = Path(path)
        if source.suffix.lower() not in {".xlsx", ".xlsm"}:
            raise ValueError("Only .xlsx and .xlsm workbooks are supported.")
        if not source.is_file():
            raise ValueError("The selected workbook does not exist.")
        workbook = load_workbook(source, read_only=True, data_only=True)
        try:
            sheets = []
            for ws in workbook.worksheets:
                header = self._find_header(ws, scan_rows)
                if header is None:
                    sheets.append({"sheet": ws.title, "status": "no_table_detected", "header_row": None, "columns": [], "records": []})
                    continue
                header_row, headers, score = header
                matches = self.suggest_mappings(headers)
                records = self._read_records(ws, header_row, headers, matches)
                sheets.append({
                    "sheet": ws.title,
                    "status": "candidate" if score >= 2 else "review",
                    "header_row": header_row,
                    "header_score": score,
                    "columns": headers,
                    "mappings": [m.__dict__ for m in matches],
                    "unmapped_columns": [h for h in headers if normalize_header(h) and not any(m.source_header == h for m in matches)],
                    "records": records,
                    "record_count": len(records),
                })
            return {"file_name": source.name, "sheets": sheets}
        finally:
            workbook.close()

    def _find_header(self, ws, scan_rows: int):
        best = None
        for row_index, row in enumerate(ws.iter_rows(min_row=1, max_row=scan_rows, values_only=True), start=1):
            values = [str(v).strip() if v is not None else "" for v in row]
            matches = self.suggest_mappings(values)
            score = len({m.target_field for m in matches if m.confidence >= 0.72})
            nonempty = sum(bool(v) for v in values)
            if nonempty >= 2 and (best is None or score > best[2]):
                best = (row_index, values, score)
        return best

    def suggest_mappings(self, headers: list[str]) -> list[ColumnMatch]:
        result: list[ColumnMatch] = []
        used_fields: set[str] = set()
        for header in headers:
            normalized = normalize_header(header)
            if not normalized:
                continue
            best_field, best_score, method = None, 0.0, "fuzzy"
            for field, aliases in self.aliases.items():
                for alias in aliases:
                    candidate = normalize_header(alias)
                    if normalized == candidate:
                        score, current_method = 1.0, "exact_alias"
                    elif candidate in normalized or normalized in candidate:
                        score, current_method = 0.86, "contains"
                    else:
                        score, current_method = SequenceMatcher(None, normalized, candidate).ratio(), "fuzzy"
                    if score > best_score:
                        best_field, best_score, method = field, score, current_method
            if best_field and best_score >= 0.72 and best_field not in used_fields:
                result.append(ColumnMatch(str(header), best_field, round(best_score, 3), method))
                used_fields.add(best_field)
        return result

    @staticmethod
    def _read_records(ws, header_row: int, headers: list[str], matches: list[ColumnMatch]) -> list[dict[str, Any]]:
        column_map = {headers.index(match.source_header): match.target_field for match in matches}
        records = []
        for row in ws.iter_rows(min_row=header_row + 1, values_only=True):
            if not any(value is not None and str(value).strip() for value in row):
                continue
            record = {}
            for index, field in column_map.items():
                if index < len(row):
                    value = row[index]
                    record[field] = value.isoformat() if hasattr(value, "isoformat") else value
            if record:
                records.append(record)
        return records
