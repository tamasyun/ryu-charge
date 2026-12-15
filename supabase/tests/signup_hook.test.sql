BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(12);

SELECT is(public.enforce_ryukyu_email_signup('{"user":{"user_metadata":{"faculty_id":"engineering"},"email":"student@u-ryukyu.ac.jp"}}'),
  '{}'::jsonb, 'Allows the university domain');
SELECT is(public.enforce_ryukyu_email_signup('{"user":{"user_metadata":{"faculty_id":"engineering"},"email":"student+tag@IE.U-RYUKYU.AC.JP"}}'),
  '{}'::jsonb, 'Allows a university subdomain regardless of case');

SELECT is(
  public.enforce_ryukyu_email_signup(jsonb_build_object('user', jsonb_build_object('email', email)))
    #>> '{error,http_code}',
  '403', description
)
FROM (VALUES
  ('student@example.net', 'Denies non-university email'),
  ('student@u-ryukyu.ac.jp.example.net', 'Denies a lookalike domain'),
  ('student@fake-u-ryukyu.ac.jp', 'Denies a lookalike suffix'),
  ('student@u-ryukyu.ac.jp@example.net', 'Denies an invalid address'),
  (NULL, 'Denies signup without an email address')
) AS cases(email, description);

SELECT is(
  public.enforce_ryukyu_email_signup(jsonb_build_object('user', jsonb_build_object(
    'email', 'student@u-ryukyu.ac.jp', 'user_metadata', jsonb_build_object('faculty_id', faculty)
  ))) #>> '{error,http_code}', '400', description
)
FROM (VALUES
  (NULL, 'Denies missing faculty'),
  ('engineering-department', 'Denies a department'),
  ('unknown', 'Denies an unknown faculty')
) AS cases(faculty, description);

SELECT ok(has_function_privilege('supabase_auth_admin', 'public.enforce_ryukyu_email_signup(jsonb)', 'EXECUTE'),
  'Supabase Auth can execute the hook');
SELECT ok(NOT EXISTS (
  SELECT FROM unnest(ARRAY['anon', 'authenticated', 'service_role']::name[]) AS role_name
  WHERE has_function_privilege(role_name, 'public.enforce_ryukyu_email_signup(jsonb)', 'EXECUTE')
), 'Data API roles cannot execute the hook');

SELECT * FROM finish();
ROLLBACK;
