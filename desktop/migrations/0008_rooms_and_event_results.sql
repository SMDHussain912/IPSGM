-- Host-college room inventory, college-level room allocation and event result recording.
CREATE TABLE accommodation_rooms (
    id INTEGER PRIMARY KEY,
    host_college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE RESTRICT,
    room_number TEXT NOT NULL CHECK (length(trim(room_number)) > 0),
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    room_type TEXT NOT NULL DEFAULT 'STUDENT'
        CHECK (room_type IN ('STUDENT', 'STAFF', 'MIXED')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (host_college_id, room_number)
);

CREATE TABLE room_allocations (
    id INTEGER PRIMARY KEY,
    room_id INTEGER NOT NULL REFERENCES accommodation_rooms(id) ON DELETE RESTRICT,
    participant_college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE RESTRICT,
    competition_level_id INTEGER NOT NULL REFERENCES competition_levels(id) ON DELETE RESTRICT,
    allocated_beds INTEGER NOT NULL CHECK (allocated_beds > 0),
    occupied_beds INTEGER NOT NULL DEFAULT 0 CHECK (occupied_beds >= 0),
    stay_days INTEGER NOT NULL DEFAULT 0 CHECK (stay_days >= 0),
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (occupied_beds <= allocated_beds),
    UNIQUE (room_id, participant_college_id, competition_level_id)
);
CREATE INDEX idx_room_allocations_college_level
    ON room_allocations(participant_college_id, competition_level_id);

CREATE TABLE event_results (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    competition_level_id INTEGER NOT NULL REFERENCES competition_levels(id) ON DELETE RESTRICT,
    college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE RESTRICT,
    place INTEGER NOT NULL CHECK (place BETWEEN 1 AND 4),
    tied INTEGER NOT NULL DEFAULT 0 CHECK (tied IN (0, 1)),
    result_note TEXT,
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (event_id, competition_level_id, college_id)
);
CREATE INDEX idx_event_results_level_event
    ON event_results(competition_level_id, event_id);
CREATE INDEX idx_event_results_college
    ON event_results(college_id, competition_level_id);

CREATE TABLE event_result_participants (
    id INTEGER PRIMARY KEY,
    result_id INTEGER NOT NULL REFERENCES event_results(id) ON DELETE CASCADE,
    assignment_id INTEGER NOT NULL REFERENCES event_assignments(id) ON DELETE RESTRICT,
    UNIQUE (result_id, assignment_id),
    UNIQUE (assignment_id)
);
