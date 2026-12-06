-- College portal accounts and security audit trail.
-- Run through Supabase migrations; the app accesses these tables with its server-only secret key.
CREATE TABLE IF NOT EXISTS public.college_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  institution_name VARCHAR(160) NOT NULL UNIQUE,
  username VARCHAR(40) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  must_change_credentials BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  session_version INTEGER NOT NULL DEFAULT 1 CHECK (session_version >= 1),
  last_login_at TIMESTAMPTZ,
  credentials_changed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT college_accounts_username_format CHECK (username = lower(username))
);
CREATE INDEX IF NOT EXISTS college_accounts_active_idx ON public.college_accounts (is_active);
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_type VARCHAR(20) NOT NULL,
  actor_account_id UUID REFERENCES public.college_accounts(id) ON DELETE SET NULL,
  college_id UUID REFERENCES public.college_accounts(college_id) ON DELETE SET NULL,
  event_type VARCHAR(80) NOT NULL,
  outcome VARCHAR(20) NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS security_audit_logs_college_created_idx ON public.security_audit_logs (college_id, created_at DESC);
CREATE INDEX IF NOT EXISTS security_audit_logs_event_created_idx ON public.security_audit_logs (event_type, created_at DESC);
ALTER TABLE public.college_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
