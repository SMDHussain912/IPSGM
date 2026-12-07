# IPSGM Desktop

Offline, single-user desktop application. SQLite is the only database; no database server or cloud service is required.

## Run
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
python -m pip install -r requirements.txt
python main.py

## Tests
python -m unittest discover -s tests -v

The database is stored in the OS user-data directory. Set IPSGM_DATA_DIR to override it.
Linux: ~/.local/share/ipsgm-desktop/ipsgm.sqlite3
Windows: %LOCALAPPDATA%/IPSGM Desktop/ipsgm.sqlite3

Current scope: Phase 0 foundation — configuration, logging, SQLite connection factory, SQL migrations, initial college/competition-level schema, and a minimal desktop shell.
