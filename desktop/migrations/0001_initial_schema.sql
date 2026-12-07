CREATE TABLE competition_levels (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE CHECK (code IN ('REGIONAL', 'STATE')),
    name TEXT NOT NULL UNIQUE
);
INSERT INTO competition_levels (code, name) VALUES
    ('REGIONAL', 'Regional'),
    ('STATE', 'State');

CREATE TABLE colleges (
    id INTEGER PRIMARY KEY,
    college_code TEXT NOT NULL UNIQUE CHECK (length(trim(college_code)) > 0),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    district TEXT,
    address TEXT,
    contact_person TEXT,
    contact_phone TEXT,
    contact_email TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_colleges_name ON colleges(name COLLATE NOCASE);
CREATE INDEX idx_colleges_active ON colleges(is_active);
