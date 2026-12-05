CREATE TABLE IF NOT EXISTS registrations (
 id BIGSERIAL PRIMARY KEY, reference VARCHAR(40) UNIQUE NOT NULL, full_name VARCHAR(100) NOT NULL,
 date_of_birth DATE NOT NULL, gender VARCHAR(10) NOT NULL CHECK(gender IN ('BOYS','GIRLS')),
 mobile VARCHAR(10) NOT NULL, email VARCHAR(254) NOT NULL, institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL, branch VARCHAR(100) NOT NULL, admission_number VARCHAR(60) NOT NULL,
 academic_year VARCHAR(10) NOT NULL CHECK(academic_year IN ('FIRST','SECOND','THIRD')), admission_date DATE NOT NULL,
 parent_name VARCHAR(100) NOT NULL, parent_mobile VARCHAR(10) NOT NULL,
 stage VARCHAR(12) NOT NULL CHECK(stage IN ('REGIONAL','STATE')),
 sports_category VARCHAR(12) NOT NULL CHECK(sports_category IN ('ATHLETICS','GAMES')),
 selected_events TEXT[] NOT NULL, fee_amount_paise INTEGER NOT NULL, terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
 is_regular_student BOOLEAN NOT NULL DEFAULT FALSE, previous_participations SMALLINT NOT NULL DEFAULT 0,
 regional_event VARCHAR(100), regional_position VARCHAR(40),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS is_regular_student BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS previous_participations SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS regional_event VARCHAR(100);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS regional_position VARCHAR(40);
CREATE INDEX IF NOT EXISTS registrations_institution_idx ON registrations(institution_name);
CREATE INDEX IF NOT EXISTS registrations_district_idx ON registrations(district);
CREATE INDEX IF NOT EXISTS registrations_created_at_idx ON registrations(created_at);
CREATE INDEX IF NOT EXISTS registrations_admission_number_idx ON registrations(admission_number);
