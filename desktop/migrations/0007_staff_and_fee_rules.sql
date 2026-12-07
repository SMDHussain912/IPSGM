-- Staff participation and official fee schedule from IPSGM 2026-27 guidelines.
ALTER TABLE colleges ADD COLUMN student_strength INTEGER
    CHECK (student_strength IS NULL OR student_strength >= 0);

CREATE TABLE staff_members (
    id INTEGER PRIMARY KEY,
    college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE RESTRICT,
    staff_code TEXT,
    full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
    gender TEXT CHECK (gender IN ('Male', 'Female', 'Other') OR gender IS NULL),
    designation TEXT,
    mobile TEXT,
    staff_category TEXT NOT NULL CHECK (staff_category IN ('PARTICIPATING_FACULTY', 'OFFICIATING')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    source_import_batch TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_staff_college ON staff_members(college_id, is_active);
CREATE INDEX idx_staff_name ON staff_members(full_name COLLATE NOCASE);

CREATE TABLE staff_events (
    id INTEGER PRIMARY KEY,
    event_code TEXT NOT NULL UNIQUE,
    event_name TEXT NOT NULL,
    gender_category TEXT NOT NULL CHECK (gender_category IN ('Male', 'Female')),
    chest_short_code TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

INSERT INTO staff_events (event_code,event_name,gender_category,chest_short_code) VALUES
('staff-men-table-tennis','Table Tennis (Singles & Doubles)','Male','staff-tt'),
('staff-men-badminton','Badminton (Singles & Doubles)','Male','staff-badminton'),
('staff-men-cricket','Cricket','Male','staff-cricket'),
('staff-women-table-tennis','Table Tennis (Singles & Doubles)','Female','staff-tt'),
('staff-women-badminton','Badminton (Singles & Doubles)','Female','staff-badminton');

CREATE TABLE staff_event_participation_limits (
    staff_event_id INTEGER PRIMARY KEY REFERENCES staff_events(id) ON DELETE RESTRICT,
    max_on_field INTEGER NOT NULL CHECK (max_on_field > 0),
    max_substitutes INTEGER NOT NULL DEFAULT 0 CHECK (max_substitutes >= 0),
    source_page INTEGER NOT NULL DEFAULT 8
);

INSERT INTO staff_event_participation_limits (staff_event_id,max_on_field,max_substitutes)
SELECT id,
       CASE WHEN event_code LIKE '%cricket' THEN 11 ELSE 3 END,
       CASE WHEN event_code LIKE '%cricket' THEN 4 ELSE 0 END
FROM staff_events;

CREATE TABLE staff_event_assignments (
    id INTEGER PRIMARY KEY,
    staff_id INTEGER NOT NULL REFERENCES staff_members(id) ON DELETE RESTRICT,
    staff_event_id INTEGER NOT NULL REFERENCES staff_events(id) ON DELETE RESTRICT,
    competition_level_id INTEGER NOT NULL REFERENCES competition_levels(id) ON DELETE RESTRICT,
    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (staff_id, staff_event_id, competition_level_id)
);
CREATE INDEX idx_staff_assignments_level_event
    ON staff_event_assignments(competition_level_id, staff_event_id);

CREATE TABLE fee_rules (
    id INTEGER PRIMARY KEY,
    charge_code TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    person_type TEXT NOT NULL CHECK (person_type IN ('STUDENT', 'FACULTY', 'OFFICIATING_FACULTY', 'INSTITUTION')),
    level_code TEXT CHECK (level_code IN ('REGIONAL', 'STATE') OR level_code IS NULL),
    billing_basis TEXT NOT NULL CHECK (billing_basis IN (
        'PER_PERSON_PER_LEVEL', 'PER_EVENT_PER_LEVEL',
        'PER_PERSON_PER_DAY', 'PER_STUDENT_INSTITUTION_MINIMUM'
    )),
    amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
    minimum_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (minimum_amount_paise >= 0),
    source_page INTEGER NOT NULL
);

INSERT INTO fee_rules
(charge_code,description,person_type,level_code,billing_basis,amount_paise,minimum_amount_paise,source_page) VALUES
('STUDENT_REGIONAL','Student participation fee - Regional','STUDENT','REGIONAL','PER_PERSON_PER_LEVEL',40000,0,9),
('STUDENT_STATE','Student participation fee - State','STUDENT','STATE','PER_PERSON_PER_LEVEL',60000,0,9),
('FACULTY_EVENT','Participating faculty fee per event per level','FACULTY',NULL,'PER_EVENT_PER_LEVEL',50000,0,9),
('PARTICIPANT_ACCOMMODATION_DAY','Accommodation per participant/team member per day','STUDENT',NULL,'PER_PERSON_PER_DAY',40000,0,9),
('OFFICIATING_FACULTY_HONORARIUM_DAY','Honorarium paid to each officiating umpire/referee per day','OFFICIATING_FACULTY',NULL,'PER_PERSON_PER_DAY',50000,0,10),
('INSTITUTION_CONTRIBUTION','Institution contribution per enrolled student, minimum applies','INSTITUTION',NULL,'PER_STUDENT_INSTITUTION_MINIMUM',5000,75000,10);

