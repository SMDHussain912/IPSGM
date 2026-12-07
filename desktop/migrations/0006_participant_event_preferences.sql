-- Preserve event choices supplied by colleges in their participant workbooks.
-- Choices are matched only when the event name/code is unambiguous for the participant gender.
CREATE TABLE participant_event_preferences (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
    import_batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE RESTRICT,
    source_event_name TEXT NOT NULL CHECK (length(trim(source_event_name)) > 0),
    event_id INTEGER REFERENCES events(id) ON DELETE RESTRICT,
    match_status TEXT NOT NULL DEFAULT 'UNMATCHED'
        CHECK (match_status IN ('UNMATCHED', 'MATCHED', 'ASSIGNED')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (student_id, import_batch_id, source_event_name)
);
CREATE INDEX idx_event_preferences_student ON participant_event_preferences(student_id, match_status);
CREATE INDEX idx_event_preferences_event ON participant_event_preferences(event_id, match_status);
