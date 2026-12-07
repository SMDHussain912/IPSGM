-- Auditable history for operator-confirmed participant workbook imports.
CREATE TABLE import_batches (
    id TEXT PRIMARY KEY,
    college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE RESTRICT,
    source_file TEXT NOT NULL,
    source_sheet TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'COMPLETED_WITH_SKIPS', 'FAILED')),
    total_rows INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
    inserted_rows INTEGER NOT NULL DEFAULT 0 CHECK (inserted_rows >= 0),
    duplicate_rows INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
    invalid_rows INTEGER NOT NULL DEFAULT 0 CHECK (invalid_rows >= 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_import_batches_college ON import_batches(college_id, created_at);
