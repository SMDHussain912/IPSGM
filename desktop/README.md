# IPSGM Desktop

Offline, single-user desktop application for managing the Inter Polytechnic Sports and Games Meet.

## Stack
- Python 3.11+
- CustomTkinter
- openpyxl for `.xlsx` and `.xlsm` workbook reading
- SQLite via Python's built-in sqlite3 module
- No remote database or database server

## Setup
```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
python -m pip install -r requirements.txt
python main.py
```

Run these commands from the `desktop/` directory.

## Tests
```bash
python -m unittest discover -s tests -v
```

## Local data
The database is created automatically:
- Linux: `~/.local/share/ipsgm-desktop/ipsgm.sqlite3`
- Windows: `%LOCALAPPDATA%\\IPSGM Desktop\\ipsgm.sqlite3`

Set `IPSGM_DATA_DIR` to use another data directory. Local database files are excluded from Git.

## Implemented
- SQLite connection and migrations
- Competition levels: Regional and State
- College create, list, search, update and soft deactivation
- College code uniqueness and required-field/email validation
- CustomTkinter college management screen
- Adaptive participant workbook parser: scans worksheets for likely header rows, suggests canonical field mappings using aliases/fuzzy matching, and retains source rows for manual mapping
- Editable column mapping screen with per-worksheet field selectors
- Participant data validation for required names/PINs, duplicate PINs, gender normalization, DOB parsing and review warnings
- Optional local LLM mapping assistant through a llama.cpp-compatible local HTTP server
- Participant data validator: normalizes names, PINs, gender and dates; reports missing required fields, duplicate PINs and review warnings without silently guessing

## Next
Phase 2 in progress: adaptive workbook structure detection and mapping suggestions are implemented. Mapping confidence is shown for review; no participant data is imported yet. Next: improve model installation/setup UX, strengthen workbook edge-case handling, then implement eligibility checks and transactional SQLite import.
