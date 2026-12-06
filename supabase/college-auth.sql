-- Run in Supabase SQL Editor before enabling college logins.
CREATE TABLE IF NOT EXISTS public.college_accounts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), username VARCHAR(40) NOT NULL,
 institution_name VARCHAR(160) NOT NULL, password_hash TEXT NOT NULL,
 must_change_credentials BOOLEAN NOT NULL DEFAULT TRUE, is_active BOOLEAN NOT NULL DEFAULT TRUE,
 session_version INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), credentials_changed_at TIMESTAMPTZ,
 CONSTRAINT college_accounts_username_format CHECK (username ~ '^[a-z0-9._-]{5,40}$'),
 CONSTRAINT college_accounts_institution_nonempty CHECK (length(trim(institution_name)) > 0),
 CONSTRAINT college_accounts_hash_format CHECK (password_hash ~ '^scrypt\\$[a-fA-F0-9]{32,128}\\$[a-fA-F0-9]{128}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS college_accounts_username_unique ON public.college_accounts (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS college_accounts_institution_unique ON public.college_accounts (lower(trim(institution_name)));
ALTER TABLE public.college_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.college_accounts FROM anon, authenticated;
GRANT ALL ON public.college_accounts TO service_role;
