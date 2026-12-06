-- IPSGM Branch 3: college identity, authentication and security audit tables.
-- Run once in Supabase SQL Editor. This migration does not modify/delete registrations.

-- 1) Canonical college directory, seeded from existing registration data.
CREATE TABLE IF NOT EXISTS public.colleges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_name VARCHAR(160) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT colleges_institution_nonempty CHECK (length(trim(institution_name)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS colleges_institution_name_unique
  ON public.colleges (lower(trim(institution_name)));

INSERT INTO public.colleges (institution_name)
SELECT DISTINCT trim(institution_name)
FROM public.registrations
WHERE institution_name IS NOT NULL AND length(trim(institution_name)) > 0
ON CONFLICT DO NOTHING;

-- 2) One account per college. Keep institution_name for compatibility with
-- the current server routes; college_id is the canonical relationship.
CREATE TABLE IF NOT EXISTS public.college_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID,
  username VARCHAR(40) NOT NULL,
  institution_name VARCHAR(160) NOT NULL,
  password_hash TEXT NOT NULL,
  must_change_credentials BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  session_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  credentials_changed_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  CONSTRAINT college_accounts_username_format CHECK (username ~ '^[a-z0-9._-]{5,40}$'),
  CONSTRAINT college_accounts_institution_nonempty CHECK (length(trim(institution_name)) > 0),
  CONSTRAINT college_accounts_hash_format CHECK (password_hash ~ '^scrypt\$[a-fA-F0-9]{32,128}\$[a-fA-F0-9]{128}$')
);

ALTER TABLE public.college_accounts
  ADD COLUMN IF NOT EXISTS college_id UUID,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

UPDATE public.college_accounts ca
SET college_id = c.id
FROM public.colleges c
WHERE ca.college_id IS NULL
  AND lower(trim(ca.institution_name)) = lower(trim(c.institution_name));

-- Include colleges which have existing accounts but no student registration yet.
INSERT INTO public.colleges (institution_name)
SELECT DISTINCT trim(ca.institution_name)
FROM public.college_accounts ca
WHERE ca.institution_name IS NOT NULL AND length(trim(ca.institution_name)) > 0
ON CONFLICT DO NOTHING;

UPDATE public.college_accounts ca
SET college_id = c.id
FROM public.colleges c
WHERE ca.college_id IS NULL
  AND lower(trim(ca.institution_name)) = lower(trim(c.institution_name));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'college_accounts_college_id_fkey'
  ) THEN
    ALTER TABLE public.college_accounts
      ADD CONSTRAINT college_accounts_college_id_fkey
      FOREIGN KEY (college_id) REFERENCES public.colleges(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS college_accounts_username_unique
  ON public.college_accounts (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS college_accounts_one_account_per_college
  ON public.college_accounts (college_id) WHERE college_id IS NOT NULL;

-- 3) Append-only security audit trail. Never store passwords, password hashes,
-- session tokens, or raw authentication secrets in this table.
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_type VARCHAR(20) NOT NULL CHECK (actor_type IN ('COLLEGE', 'ADMIN', 'SYSTEM')),
  actor_account_id UUID,
  college_id UUID REFERENCES public.colleges(id) ON DELETE SET NULL,
  event_type VARCHAR(60) NOT NULL,
  outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'DENIED', 'INFO')),
  ip_address INET,
  user_agent TEXT,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS security_audit_logs_created_at_idx
  ON public.security_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS security_audit_logs_actor_idx
  ON public.security_audit_logs (actor_type, actor_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS security_audit_logs_college_idx
  ON public.security_audit_logs (college_id, created_at DESC);

-- All access goes through the trusted server using the Supabase service role.
ALTER TABLE public.colleges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.college_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.colleges FROM anon, authenticated;
REVOKE ALL ON public.college_accounts FROM anon, authenticated;
REVOKE ALL ON public.security_audit_logs FROM anon, authenticated;
GRANT ALL ON public.colleges TO service_role;
GRANT ALL ON public.college_accounts TO service_role;
GRANT ALL ON public.security_audit_logs TO service_role;

-- Prevent accidental alteration of the audit history, including by application code.
CREATE OR REPLACE FUNCTION public.prevent_security_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'security_audit_logs is append-only';
END;
$function$;

DROP TRIGGER IF EXISTS security_audit_logs_no_mutation ON public.security_audit_logs;
CREATE TRIGGER security_audit_logs_no_mutation
BEFORE UPDATE OR DELETE ON public.security_audit_logs
FOR EACH ROW EXECUTE FUNCTION public.prevent_security_audit_log_mutation();
