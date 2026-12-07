-- Individual result entries: one placing and points award per student/event.
-- Existing team/relay result rows are expanded into one result entry per assigned participant.
CREATE TABLE event_result_entries (
    id INTEGER PRIMARY KEY,
    assignment_id INTEGER NOT NULL REFERENCES event_assignments(id) ON DELETE RESTRICT,
    place INTEGER NOT NULL CHECK (place BETWEEN 1 AND 4),
    tied INTEGER NOT NULL DEFAULT 0 CHECK (tied IN (0, 1)),
    result_note TEXT,
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (assignment_id)
);

INSERT INTO event_result_entries (assignment_id, place, tied, result_note, recorded_at)
SELECT rp.assignment_id, r.place, r.tied, r.result_note, r.recorded_at
FROM event_result_participants rp
JOIN event_results r ON r.id=rp.result_id
WHERE NOT EXISTS (
    SELECT 1 FROM event_result_entries e WHERE e.assignment_id=rp.assignment_id
);

CREATE INDEX idx_result_entries_place ON event_result_entries(place, tied);
