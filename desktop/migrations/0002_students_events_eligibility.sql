-- Student identity, event catalogue, registrations and eligibility history.
CREATE TABLE students (
    id INTEGER PRIMARY KEY,
    college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE RESTRICT,
    pin_number TEXT NOT NULL CHECK (length(trim(pin_number)) > 0),
    participant_name TEXT NOT NULL CHECK (length(trim(participant_name)) > 0),
    gender TEXT CHECK (gender IN ('Male', 'Female', 'Other') OR gender IS NULL),
    date_of_birth TEXT,
    year_or_branch TEXT,
    mobile TEXT,
    regular_student INTEGER CHECK (regular_student IN (0, 1) OR regular_student IS NULL),
    industrial_training INTEGER CHECK (industrial_training IN (0, 1) OR industrial_training IS NULL),
    industrial_training_in_academic_schedule INTEGER CHECK (
        industrial_training_in_academic_schedule IN (0, 1)
        OR industrial_training_in_academic_schedule IS NULL
    ),
    source_import_batch TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (college_id, pin_number)
);
CREATE INDEX idx_students_pin ON students(pin_number);
CREATE INDEX idx_students_name ON students(participant_name COLLATE NOCASE);
CREATE INDEX idx_students_college ON students(college_id, is_active);

CREATE TABLE events (
    id INTEGER PRIMARY KEY,
    event_code TEXT NOT NULL UNIQUE CHECK (length(trim(event_code)) > 0),
    event_name TEXT NOT NULL CHECK (length(trim(event_name)) > 0),
    sport_type TEXT NOT NULL CHECK (sport_type IN ('athletics', 'games')),
    event_type TEXT CHECK (event_type IN ('track', 'field') OR event_type IS NULL),
    gender_category TEXT CHECK (
        gender_category IN ('Male', 'Female', 'Mixed', 'Open') OR gender_category IS NULL
    ),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (sport_type = 'athletics' OR event_type IS NULL)
);
CREATE INDEX idx_events_name ON events(event_name COLLATE NOCASE);
CREATE INDEX idx_events_active ON events(is_active);

CREATE TABLE event_registrations (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    competition_level_id INTEGER NOT NULL REFERENCES competition_levels(id) ON DELETE RESTRICT,
    registration_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (registration_status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN')),
    chest_number TEXT UNIQUE,
    registered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (student_id, event_id, competition_level_id)
);
CREATE INDEX idx_registrations_level_event ON event_registrations(competition_level_id, event_id);
CREATE INDEX idx_registrations_student_level ON event_registrations(student_id, competition_level_id);

CREATE TABLE eligibility_checks (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
    competition_level_id INTEGER NOT NULL REFERENCES competition_levels(id) ON DELETE RESTRICT,
    status TEXT NOT NULL CHECK (status IN ('ELIGIBLE', 'INELIGIBLE', 'NEEDS_REVIEW')),
    rule_version TEXT NOT NULL,
    reference_date TEXT NOT NULL,
    details_json TEXT NOT NULL,
    checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_eligibility_student_level ON eligibility_checks(student_id, competition_level_id, checked_at);
