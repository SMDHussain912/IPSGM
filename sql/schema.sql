CREATE TABLE IF NOT EXISTS registrations (
 id BIGSERIAL PRIMARY KEY, reference VARCHAR(40) UNIQUE NOT NULL, full_name VARCHAR(100) NOT NULL,
 date_of_birth DATE NOT NULL, gender VARCHAR(10) NOT NULL CHECK(gender IN ('BOYS','GIRLS')),
 mobile VARCHAR(10) NOT NULL, email VARCHAR(254) NOT NULL, institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL, branch VARCHAR(100) NOT NULL, pin_no VARCHAR(20) NOT NULL,
 stage VARCHAR(12) NOT NULL DEFAULT 'DISTRICT' CHECK(stage IN ('DISTRICT','REGIONAL','STATE')),
 sports_categories TEXT[] NOT NULL,
 selected_events TEXT[] NOT NULL, fee_amount_paise INTEGER NOT NULL, terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
 is_regular_student BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS pin_no VARCHAR(20);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS sports_categories TEXT[] NOT NULL DEFAULT ARRAY['ATHLETICS']::TEXT[];
DO $migration$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registrations' AND column_name='sports_category') THEN EXECUTE 'UPDATE registrations SET sports_categories=ARRAY[sports_category] WHERE sports_category IN (''ATHLETICS'',''GAMES'')'; END IF; END $migration$;
ALTER TABLE registrations DROP COLUMN IF EXISTS sports_category;
ALTER TABLE registrations ALTER COLUMN stage SET DEFAULT 'DISTRICT';
ALTER TABLE registrations DROP CONSTRAINT IF EXISTS registrations_stage_check;
UPDATE registrations SET stage='DISTRICT' WHERE stage='INSTITUTION';
ALTER TABLE registrations ADD CONSTRAINT registrations_stage_check CHECK(stage IN ('DISTRICT','REGIONAL','STATE'));
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_number;
ALTER TABLE registrations DROP COLUMN IF EXISTS academic_year;
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_date;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_name;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_mobile;

CREATE UNIQUE INDEX IF NOT EXISTS registrations_pin_stage_unique ON registrations(pin_no,stage) WHERE pin_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_institution_idx ON registrations(institution_name);
CREATE INDEX IF NOT EXISTS registrations_district_idx ON registrations(district);
CREATE INDEX IF NOT EXISTS registrations_created_at_idx ON registrations(created_at);
CREATE INDEX IF NOT EXISTS registrations_pin_no_idx ON registrations(pin_no);
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_number;
ALTER TABLE registrations DROP COLUMN IF EXISTS academic_year;
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_date;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_name;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_mobile;

 
-- Separate staff registration records; CFMS ID is unique per staff member.
CREATE TABLE IF NOT EXISTS staff_registrations (
 id BIGSERIAL PRIMARY KEY,
 reference VARCHAR(40) UNIQUE NOT NULL,
 cfms_id CHAR(8) NOT NULL UNIQUE,
 full_name VARCHAR(100) NOT NULL,
 gender VARCHAR(8) NOT NULL CHECK(gender IN ('MEN','WOMEN')),
 designation VARCHAR(100) NOT NULL,
 mobile VARCHAR(10) NOT NULL,
 email VARCHAR(254) NOT NULL,
 institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL,
 selected_events TEXT[] NOT NULL,
 fee_amount_paise INTEGER NOT NULL,
 eligibility_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS staff_registrations_institution_idx ON staff_registrations(institution_name);
