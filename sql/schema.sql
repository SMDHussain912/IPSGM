CREATE TABLE IF NOT EXISTS registrations (
 id BIGSERIAL PRIMARY KEY, reference VARCHAR(40) UNIQUE NOT NULL, full_name VARCHAR(100) NOT NULL,
 date_of_birth DATE NOT NULL, gender VARCHAR(10) NOT NULL CHECK(gender IN ('BOYS','GIRLS')),
 mobile VARCHAR(10) NOT NULL, institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL DEFAULT '', branch VARCHAR(100) NOT NULL, academic_year SMALLINT, pin_no VARCHAR(20) NOT NULL,
 sports_categories TEXT[] NOT NULL,
 selected_events TEXT[] NOT NULL, body_weight_kg NUMERIC(5,2)
);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS pin_no VARCHAR(20);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS sports_categories TEXT[] NOT NULL DEFAULT ARRAY['ATHLETICS']::TEXT[];
DO $migration$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registrations' AND column_name='sports_category') THEN EXECUTE 'UPDATE registrations SET sports_categories=ARRAY[sports_category] WHERE sports_category IN (''ATHLETICS'',''GAMES'')'; END IF; END $migration$;
ALTER TABLE registrations DROP COLUMN IF EXISTS sports_category;
DROP INDEX IF EXISTS registrations_pin_stage_unique;
DROP INDEX IF EXISTS registrations_created_at_idx;
ALTER TABLE registrations DROP COLUMN IF EXISTS email;
ALTER TABLE registrations DROP COLUMN IF EXISTS stage;
ALTER TABLE registrations DROP COLUMN IF EXISTS fee_amount_paise;
ALTER TABLE registrations DROP COLUMN IF EXISTS terms_accepted;
ALTER TABLE registrations DROP COLUMN IF EXISTS is_regular_student;
ALTER TABLE registrations DROP COLUMN IF EXISTS created_at;
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_number;
ALTER TABLE registrations DROP COLUMN IF EXISTS academic_year;
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_date;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_name;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_mobile;

CREATE UNIQUE INDEX IF NOT EXISTS registrations_pin_unique ON registrations(pin_no) WHERE pin_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_institution_idx ON registrations(institution_name);
CREATE INDEX IF NOT EXISTS registrations_district_idx ON registrations(district);
CREATE INDEX IF NOT EXISTS registrations_pin_no_idx ON registrations(pin_no);
 
-- Separate staff registration records; CFMS ID is unique per staff member.
CREATE TABLE IF NOT EXISTS staff_registrations (
 id BIGSERIAL PRIMARY KEY,
 reference VARCHAR(40) UNIQUE NOT NULL,
 cfms_id CHAR(8) NOT NULL UNIQUE,
 full_name VARCHAR(100) NOT NULL,
 gender VARCHAR(8) NOT NULL CHECK(gender IN ('MEN','WOMEN')),
 designation VARCHAR(100) NOT NULL,
 mobile VARCHAR(10) NOT NULL,
 institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL,
 selected_events TEXT[] NOT NULL,
 eligibility_confirmed BOOLEAN NOT NULL DEFAULT FALSE
);
ALTER TABLE staff_registrations DROP COLUMN IF EXISTS email;
ALTER TABLE staff_registrations DROP COLUMN IF EXISTS fee_amount_paise;
ALTER TABLE staff_registrations DROP COLUMN IF EXISTS created_at;
CREATE INDEX IF NOT EXISTS staff_registrations_institution_idx ON staff_registrations(institution_name);

ALTER TABLE registrations ADD COLUMN IF NOT EXISTS academic_year SMALLINT;
