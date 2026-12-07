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
- Read-only Excel workbook inspection: worksheet names, dimensions and first 12 rows

## Next
Phase 2 in progress: inspect and preview college-specific Excel workbooks. Actual field mapping and participant import will follow review of sample college workbooks.
