-- Run this once in Supabase SQL Editor before deploying the Supabase-backed app.
CREATE TABLE IF NOT EXISTS public.registrations (
 id BIGSERIAL PRIMARY KEY,
 reference VARCHAR(40) UNIQUE NOT NULL,
 full_name VARCHAR(100) NOT NULL,
 date_of_birth DATE NOT NULL,
 gender VARCHAR(10) NOT NULL CHECK(gender IN ('BOYS','GIRLS')),
 mobile VARCHAR(10) NOT NULL,
 email VARCHAR(254) NOT NULL,
 institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL,
 branch VARCHAR(100) NOT NULL,
 pin_no VARCHAR(20) NOT NULL,
 stage VARCHAR(12) NOT NULL DEFAULT 'REGIONAL' CHECK(stage IN ('REGIONAL','STATE')),
 sports_categories TEXT[] NOT NULL,
 selected_events TEXT[] NOT NULL,
 fee_amount_paise INTEGER NOT NULL,
 terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
 is_regular_student BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS registrations_pin_stage_unique ON public.registrations(pin_no,stage);
CREATE INDEX IF NOT EXISTS registrations_institution_idx ON public.registrations(institution_name);
CREATE INDEX IF NOT EXISTS registrations_district_idx ON public.registrations(district);
CREATE INDEX IF NOT EXISTS registrations_created_at_idx ON public.registrations(created_at);
CREATE INDEX IF NOT EXISTS registrations_pin_no_idx ON public.registrations(pin_no);
CREATE TABLE IF NOT EXISTS public.staff_registrations (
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
CREATE INDEX IF NOT EXISTS staff_registrations_institution_idx ON public.staff_registrations(institution_name);
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_registrations ENABLE ROW LEVEL SECURITY;
