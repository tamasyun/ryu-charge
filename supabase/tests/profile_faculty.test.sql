BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(9);

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('10000000-0000-4000-8000-000000000001', 'legacy@u-ryukyu.ac.jp', now()),
  ('10000000-0000-4000-8000-000000000002', 'new@u-ryukyu.ac.jp', now());
INSERT INTO auth.sessions (id, user_id) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002');
INSERT INTO public.profiles (id, nickname) VALUES ('10000000-0000-4000-8000-000000000001', '既存');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002","email":"new@u-ryukyu.ac.jp","role":"authenticated"}';
SELECT throws_ok($$INSERT INTO profiles (id, nickname) VALUES (auth.uid(), '新規')$$,
  '42501', NULL, 'A new profile requires a faculty');
SELECT throws_ok($$INSERT INTO profiles (id, nickname, faculty_id) VALUES (auth.uid(), '新規', 'engineering-department')$$,
  '42501', NULL, 'A department cannot be used as a faculty');
SELECT lives_ok($$INSERT INTO profiles (id, nickname, faculty_id) VALUES (auth.uid(), '新規', 'engineering')$$,
  'Owner can register a faculty');
SELECT throws_ok($$UPDATE profiles SET faculty_id = NULL WHERE id = auth.uid()$$,
  '42501', NULL, 'Faculty cannot be cleared');
SELECT throws_ok($$UPDATE profiles SET faculty_id = 'engineering-department' WHERE id = auth.uid()$$,
  '42501', NULL, 'Owner cannot change faculty to a department');
UPDATE profiles SET faculty_id = 'science' WHERE nickname = '既存';
SELECT is((SELECT faculty_id FROM profiles WHERE nickname = '既存'), NULL, 'Other profiles cannot be changed');

SET LOCAL request.jwt.claims TO '{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001","email":"legacy@u-ryukyu.ac.jp","role":"authenticated"}';
SELECT lives_ok($$UPDATE profiles SET faculty_id = 'science' WHERE id = auth.uid()$$,
  'Legacy owner can complete the profile');
SET LOCAL ROLE anon;
SELECT is((SELECT u.name FROM profiles p JOIN academic_units u ON p.faculty_id = u.id WHERE p.nickname = '既存'),
  '理学部', 'Visitors can read the faculty with the existing nickname');
SELECT throws_ok($$UPDATE profiles SET faculty_id = 'medicine'$$,
  '42501', NULL, 'Visitors cannot change any faculty');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
