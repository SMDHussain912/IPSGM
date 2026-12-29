-- Run once in the Supabase SQL Editor before using individual student registration.
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS academic_year SMALLINT;
