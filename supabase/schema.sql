-- Run this once in Supabase SQL Editor before deploying the Supabase-backed app.
CREATE TABLE IF NOT EXISTS public.registrations (
 id BIGSERIAL PRIMARY KEY,
 reference VARCHAR(40) UNIQUE NOT NULL,
 full_name VARCHAR(100) NOT NULL,
 date_of_birth DATE NOT NULL,
 gender VARCHAR(10) NOT NULL CHECK(gender = 'BOYS'),
 mobile VARCHAR(10) NOT NULL,
 institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL DEFAULT '',
 branch VARCHAR(100) NOT NULL,
 academic_year SMALLINT,
 pin_no VARCHAR(20) NOT NULL,
 sports_categories TEXT[] NOT NULL,
 selected_events TEXT[] NOT NULL,
 body_weight_kg NUMERIC(5,2)
);
DROP INDEX IF EXISTS registrations_pin_stage_unique;
DROP INDEX IF EXISTS registrations_created_at_idx;
ALTER TABLE public.registrations
 DROP COLUMN IF EXISTS email,
 DROP COLUMN IF EXISTS stage,
 DROP COLUMN IF EXISTS fee_amount_paise,
 DROP COLUMN IF EXISTS terms_accepted,
 DROP COLUMN IF EXISTS is_regular_student,
 DROP COLUMN IF EXISTS created_at;
CREATE UNIQUE INDEX IF NOT EXISTS registrations_pin_unique ON public.registrations(pin_no);
CREATE INDEX IF NOT EXISTS registrations_institution_idx ON public.registrations(institution_name);
CREATE INDEX IF NOT EXISTS registrations_district_idx ON public.registrations(district);
CREATE INDEX IF NOT EXISTS registrations_pin_no_idx ON public.registrations(pin_no);
CREATE TABLE IF NOT EXISTS public.staff_registrations (
 id BIGSERIAL PRIMARY KEY,
 reference VARCHAR(40) UNIQUE NOT NULL,
 cfms_id CHAR(8) NOT NULL UNIQUE,
 full_name VARCHAR(100) NOT NULL,
 gender VARCHAR(8) NOT NULL CHECK(gender = 'MEN'),
 designation VARCHAR(100) NOT NULL,
 mobile VARCHAR(10),
 institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL,
 selected_events TEXT[] NOT NULL,
 eligibility_confirmed BOOLEAN NOT NULL DEFAULT FALSE
);
ALTER TABLE public.staff_registrations
 DROP COLUMN IF EXISTS email,
 DROP COLUMN IF EXISTS fee_amount_paise,
 DROP COLUMN IF EXISTS created_at;
CREATE INDEX IF NOT EXISTS staff_registrations_institution_idx ON public.staff_registrations(institution_name);
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_registrations ENABLE ROW LEVEL SECURITY;

-- Existing installations: restore required student DOB and mobile fields.
ALTER TABLE public.registrations DROP CONSTRAINT IF EXISTS registrations_mobile_check;
ALTER TABLE public.registrations ADD CONSTRAINT registrations_mobile_check CHECK (mobile ~ '^[0-9]{10}
ALTER TABLE public.staff_registrations ALTER COLUMN mobile DROP NOT NULL;
ALTER TABLE public.registrations DROP CONSTRAINT IF EXISTS registrations_gender_check;
ALTER TABLE public.registrations ADD CONSTRAINT registrations_gender_check CHECK (gender = 'BOYS');

ALTER TABLE public.staff_registrations DROP CONSTRAINT IF EXISTS staff_registrations_gender_check;
ALTER TABLE public.staff_registrations ADD CONSTRAINT staff_registrations_gender_check CHECK (gender = 'MEN');
);
ALTER TABLE public.staff_registrations ALTER COLUMN mobile DROP NOT NULL;
ALTER TABLE public.registrations DROP CONSTRAINT IF EXISTS registrations_gender_check;
ALTER TABLE public.registrations ADD CONSTRAINT registrations_gender_check CHECK (gender = 'BOYS');

ALTER TABLE public.staff_registrations DROP CONSTRAINT IF EXISTS staff_registrations_gender_check;
ALTER TABLE public.staff_registrations ADD CONSTRAINT staff_registrations_gender_check CHECK (gender = 'MEN');

ALTER TABLE public.registrations ADD COLUMN IF NOT EXISTS academic_year SMALLINT;
ALTER TABLE public.registrations ALTER COLUMN district SET DEFAULT '';
