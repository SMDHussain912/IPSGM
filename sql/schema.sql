CREATE TABLE IF NOT EXISTS registrations (
 id BIGSERIAL PRIMARY KEY, reference VARCHAR(40) UNIQUE NOT NULL, full_name VARCHAR(100) NOT NULL,
 date_of_birth DATE NOT NULL, gender VARCHAR(10) NOT NULL CHECK(gender IN ('BOYS','GIRLS')),
 mobile VARCHAR(10) NOT NULL, email VARCHAR(254) NOT NULL, institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL, branch VARCHAR(100) NOT NULL, pin_no VARCHAR(20) NOT NULL,
 stage VARCHAR(12) NOT NULL DEFAULT 'REGIONAL' CHECK(stage IN ('REGIONAL')),
 sports_category VARCHAR(12) NOT NULL CHECK(sports_category IN ('ATHLETICS','GAMES')),
 selected_events TEXT[] NOT NULL, fee_amount_paise INTEGER NOT NULL, terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
 is_regular_student BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS pin_no VARCHAR(20);
DO $ BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registrations' AND column_name='admission_number') THEN
  ALTER TABLE registrations ALTER COLUMN admission_number DROP NOT NULL;
 END IF;
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registrations' AND column_name='admission_date') THEN
  ALTER TABLE registrations ALTER COLUMN admission_date DROP NOT NULL;
 END IF;
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registrations' AND column_name='parent_name') THEN
  ALTER TABLE registrations ALTER COLUMN parent_name DROP NOT NULL;
 END IF;
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registrations' AND column_name='parent_mobile') THEN
  ALTER TABLE registrations ALTER COLUMN parent_mobile DROP NOT NULL;
 END IF;
END $;
CREATE UNIQUE INDEX IF NOT EXISTS registrations_pin_stage_unique ON registrations(pin_no,stage) WHERE pin_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_institution_idx ON registrations(institution_name);
CREATE INDEX IF NOT EXISTS registrations_district_idx ON registrations(district);
CREATE INDEX IF NOT EXISTS registrations_created_at_idx ON registrations(created_at);
CREATE INDEX IF NOT EXISTS registrations_pin_no_idx ON registrations(pin_no);
