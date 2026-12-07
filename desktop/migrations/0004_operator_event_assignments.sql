-- Replace the student application/approval concept with operator-managed event assignments.
-- Keep the old table as a read-only legacy archive so no existing data is destroyed.
ALTER TABLE event_registrations RENAME TO legacy_event_registrations;

CREATE TABLE event_assignments (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    competition_level_id INTEGER NOT NULL REFERENCES competition_levels(id) ON DELETE RESTRICT,
    chest_number TEXT UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX uq_active_participant_event_level
    ON event_assignments(student_id, event_id, competition_level_id)
    WHERE is_active=1;
CREATE INDEX idx_assignments_level_event
    ON event_assignments(competition_level_id, event_id);
CREATE INDEX idx_assignments_student_level
    ON event_assignments(student_id, competition_level_id);

-- Only old active entries become assignments. Rejected/withdrawn requests remain
-- in legacy_event_registrations for audit and are not treated as assigned participants.
INSERT INTO event_assignments
    (id, student_id, event_id, competition_level_id, chest_number, assigned_at, updated_at)
SELECT id, student_id, event_id, competition_level_id, chest_number, registered_at, updated_at
FROM legacy_event_registrations
WHERE registration_status IN ('PENDING', 'APPROVED');
