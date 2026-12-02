BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_ryukyu_email_signup(event jsonb)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  -- Match the complete address with the same domain rule as the posting policies.
  SELECT CASE
    WHEN lower(coalesce(event #>> '{user,email}', '')) ~
      '^[^@[:space:]]+@([a-z0-9-]+[.])*u-ryukyu[.]ac[.]jp$'
    THEN '{}'::jsonb
    ELSE jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Only University of the Ryukyus email addresses are allowed.'
    ))
  END;
$$;

REVOKE ALL ON FUNCTION public.enforce_ryukyu_email_signup(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.enforce_ryukyu_email_signup(jsonb) TO supabase_auth_admin;

COMMIT;
