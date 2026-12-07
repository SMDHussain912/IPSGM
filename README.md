# IPSGM Desktop Management

Offline, single-operator desktop application for the Inter Polytechnic Sports and Games Meet.

## Current platform
- Python 3.11+
- CustomTkinter desktop UI
- SQLite local database (Python standard library; no external database server)
- Windows and Linux targets

## Run
```bash
cd desktop
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
python -m pip install -r requirements.txt
python main.py
```

## Tests
```bash
cd desktop
python -m unittest discover -s tests -v
```

Application data is stored in the operating-system user data directory. Set `IPSGM_DATA_DIR` to override it. The database is created automatically on first launch.

## Development status
- [x] Phase 0: desktop foundation and SQLite migrations
- [x] Phase 1: college CRUD, search, validation and soft deactivation
- [ ] Phase 2: college-specific Excel import and preview
- [ ] Phase 3: student records and eligibility
- [ ] Phase 4: events and participation
- [ ] Phase 5: chest numbers
- [ ] Phase 6: finance and accommodation
- [ ] Phase 7: results and points
- [ ] Phase 8: reports and exports
- [ ] Phase 9: packaging and release testing

No web server or remote database is part of this desktop application.
