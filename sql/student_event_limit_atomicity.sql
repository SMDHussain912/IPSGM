-- Prevent concurrent student registrations from exceeding shared event limits.
-- Team and individual registration writes acquire the same per-PIN transaction lock.
-- Run after supabase/schema.sql and sql/team_registrations.sql.

CREATE OR REPLACE FUNCTION public.enforce_individual_event_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  normalized_pin TEXT;
  sports_count INTEGER;
  games_count INTEGER;
  team_games_count INTEGER;
  sports_limit INTEGER;
BEGIN
  normalized_pin := upper(regexp_replace(NEW.pin_no, '[^A-Za-z0-9]', '', 'g'));
  PERFORM pg_advisory_xact_lock(hashtextextended(normalized_pin, 0));

  SELECT
    count(*) FILTER (WHERE event LIKE 'ATHLETICS|%'),
    count(*) FILTER (WHERE event LIKE 'GAMES|%')
  INTO sports_count, games_count
  FROM unnest(COALESCE(NEW.selected_events, ARRAY[]::TEXT[])) AS selected(event);

  SELECT count(*)
  INTO team_games_count
  FROM public.team_registrations t
  WHERE t.participation_type = 'TEAM'
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        COALESCE(t.playing_members, '[]'::jsonb) ||
        COALESCE(t.substitutes, '[]'::jsonb)
      ) AS roster(member)
      WHERE upper(regexp_replace(COALESCE(member->>'pin_no', ''), '[^A-Za-z0-9]', '', 'g')) = normalized_pin
    );

  sports_limit := CASE WHEN NEW.gender = 'GIRLS' THEN 2 ELSE 3 END;
  IF sports_count > sports_limit OR games_count + team_games_count > 2 THEN
    RAISE EXCEPTION 'This participant has reached the combined event limit (% sports and 2 games).', sports_limit
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_student_team_event_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  member JSONB;
  normalized_pin TEXT;
  sports_count INTEGER;
  games_count INTEGER;
  team_games_count INTEGER;
  sports_limit INTEGER;
BEGIN
  IF NEW.participation_type <> 'TEAM' THEN
    RETURN NEW;
  END IF;

  -- Lock every roster PIN in a stable order to avoid deadlocks between teams.
  FOR normalized_pin IN
    SELECT DISTINCT upper(regexp_replace(COALESCE(roster_member->>'pin_no', ''), '[^A-Za-z0-9]', '', 'g'))
    FROM jsonb_array_elements(
      COALESCE(NEW.playing_members, '[]'::jsonb) ||
      COALESCE(NEW.substitutes, '[]'::jsonb)
    ) AS roster(roster_member)
    WHERE COALESCE(roster_member->>'pin_no', '') <> ''
    ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(normalized_pin, 0));
  END LOOP;

  FOR member IN
    SELECT roster_member
    FROM jsonb_array_elements(
      COALESCE(NEW.playing_members, '[]'::jsonb) ||
      COALESCE(NEW.substitutes, '[]'::jsonb)
    ) AS roster(roster_member)
  LOOP
    normalized_pin := upper(regexp_replace(COALESCE(member->>'pin_no', ''), '[^A-Za-z0-9]', '', 'g'));

    SELECT
      count(*) FILTER (WHERE event LIKE 'ATHLETICS|%'),
      count(*) FILTER (WHERE event LIKE 'GAMES|%')
    INTO sports_count, games_count
    FROM public.registrations r,
      LATERAL unnest(COALESCE(r.selected_events, ARRAY[]::TEXT[])) AS selected(event)
    WHERE upper(regexp_replace(r.pin_no, '[^A-Za-z0-9]', '', 'g')) = normalized_pin;

    SELECT count(*)
    INTO team_games_count
    FROM public.team_registrations t
    WHERE t.participation_type = 'TEAM'
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          COALESCE(t.playing_members, '[]'::jsonb) ||
          COALESCE(t.substitutes, '[]'::jsonb)
        ) AS existing_roster(existing_member)
        WHERE upper(regexp_replace(COALESCE(existing_member->>'pin_no', ''), '[^A-Za-z0-9]', '', 'g')) = normalized_pin
      );

    sports_limit := CASE WHEN NEW.gender = 'GIRLS' THEN 2 ELSE 3 END;
    IF sports_count > sports_limit OR games_count + team_games_count + 1 > 2 THEN
      RAISE EXCEPTION 'A team member has reached the combined event limit (% sports and 2 games).', sports_limit
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS registrations_event_limit_guard ON public.registrations;
CREATE TRIGGER registrations_event_limit_guard
BEFORE INSERT OR UPDATE OF pin_no, gender, selected_events
ON public.registrations
FOR EACH ROW EXECUTE FUNCTION public.enforce_individual_event_limits();

DROP TRIGGER IF EXISTS team_registrations_event_limit_guard ON public.team_registrations;
CREATE TRIGGER team_registrations_event_limit_guard
BEFORE INSERT
ON public.team_registrations
FOR EACH ROW EXECUTE FUNCTION public.enforce_student_team_event_limits();

REVOKE ALL ON FUNCTION public.enforce_individual_event_limits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_student_team_event_limits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_individual_event_limits() TO service_role;
GRANT EXECUTE ON FUNCTION public.enforce_student_team_event_limits() TO service_role;
