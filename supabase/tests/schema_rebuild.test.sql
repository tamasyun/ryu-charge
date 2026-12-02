BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(11);

SELECT ok(
  to_regclass('public.building_reviews') IS NULL,
  'A rebuilt database has no legacy building reviews table'
);

SELECT is(
  (SELECT count(*) FROM storage.buckets WHERE id IN ('review-images', 'room-photos')
    AND public AND file_size_limit = 5242880
    AND allowed_mime_types @> ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]),
  2::bigint, 'Both photo buckets have the expected limits'
);
SELECT is(
  (SELECT origin FROM account_private.photo_storage_settings),
  'http://127.0.0.1:54321', 'Seed selects the local Storage origin'
);

CREATE TABLE public.rebuild_rls_check (id int);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.rebuild_rls_check'::regclass),
  'The automatic RLS trigger protects new public tables'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE'),
  'The DDL trigger function has no client execute privilege'
);

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES ('5a640408-a899-476e-924d-add7c82a9c01', 'local-review-test@u-ryukyu.ac.jp', now());
INSERT INTO auth.sessions (id, user_id)
VALUES ('62a00c9f-9201-4129-a51e-9dbb422abcc0', '5a640408-a899-476e-924d-add7c82a9c01');
INSERT INTO public.profiles (id, nickname)
VALUES ('5a640408-a899-476e-924d-add7c82a9c01', '開発用テスト');

SET LOCAL request.jwt.claims TO '{"sub":"5a640408-a899-476e-924d-add7c82a9c01","session_id":"62a00c9f-9201-4129-a51e-9dbb422abcc0","email":"local-review-test@u-ryukyu.ac.jp","role":"authenticated"}';
SET LOCAL ROLE authenticated;

SELECT lives_ok($sql$
  INSERT INTO public.room_reviews (room_id, rating, comment, image_url)
  VALUES ('local-sample-room', 5, NULL, 'http://127.0.0.1:54321/storage/v1/object/public/review-images/reviews/ok.webp')
$sql$, 'A review accepts the local Storage URL and an omitted comment');
SELECT throws_ok($sql$
  INSERT INTO public.room_reviews (room_id, rating, image_url)
  VALUES ('local-sample-room', 5, 'https://unapproved.example/storage/v1/object/public/review-images/reviews/invalid.webp')
$sql$, '42501', NULL, 'A review rejects an unapproved Storage origin');
SELECT lives_ok($sql$
  INSERT INTO public.room_photos (room_id, storage_path, image_url)
  VALUES ('local-sample-room', 'local-sample-room/ok.webp', 'http://127.0.0.1:54321/storage/v1/object/public/room-photos/local-sample-room/ok.webp')
$sql$, 'A room photo accepts a matching local Storage URL');
SELECT throws_ok($sql$
  INSERT INTO public.room_photos (room_id, storage_path, image_url)
  VALUES ('local-sample-room', 'local-sample-room/invalid.webp', 'https://unapproved.example/storage/v1/object/public/room-photos/local-sample-room/invalid.webp')
$sql$, '42501', NULL, 'A room photo rejects an unapproved Storage origin');
SELECT throws_ok($sql$
  INSERT INTO public.room_photos (room_id, storage_path)
  VALUES ('local-sample-room', 'other-room/invalid.webp')
$sql$, '42501', NULL, 'A room photo rejects the directory of another room');
SELECT throws_ok($sql$
  UPDATE account_private.photo_storage_settings SET origin = 'https://unapproved.example'
$sql$, '42501', NULL, 'An authenticated client cannot change the allowed origin');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
