BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(5);

INSERT INTO public.rooms (id, building_id, name)
VALUES ('local-review-second-room', 'local-sample-building', 'テスト用の別教室');
INSERT INTO auth.users (id, email)
VALUES
  ('f2214178-e6cd-40e7-8d3a-df4990cd3dfe', 'local-review-first@u-ryukyu.ac.jp'),
  ('2b6bbdf0-ec6f-4ed6-a100-a6a2b73c55fa', 'local-review-second@u-ryukyu.ac.jp');

SELECT lives_ok($sql$
  INSERT INTO public.room_reviews (room_id, rating, user_id)
  VALUES ('local-sample-room', 5, 'f2214178-e6cd-40e7-8d3a-df4990cd3dfe')
$sql$, 'A user can review a room');
SELECT throws_ok($sql$
  INSERT INTO public.room_reviews (room_id, rating, user_id)
  VALUES ('local-sample-room', 4, 'f2214178-e6cd-40e7-8d3a-df4990cd3dfe')
$sql$, '23505', NULL, 'The same user cannot review the same room twice');
SELECT lives_ok($sql$
  INSERT INTO public.room_reviews (room_id, rating, user_id)
  VALUES ('local-review-second-room', 4, 'f2214178-e6cd-40e7-8d3a-df4990cd3dfe')
$sql$, 'The same user can review another room');
SELECT lives_ok($sql$
  INSERT INTO public.room_reviews (room_id, rating, user_id)
  VALUES ('local-sample-room', 3, '2b6bbdf0-ec6f-4ed6-a100-a6a2b73c55fa')
$sql$, 'Another user can review the same room');
SELECT lives_ok($sql$
  INSERT INTO public.room_reviews (room_id, rating, user_id)
  VALUES ('local-sample-room', 5, NULL), ('local-sample-room', 3, NULL)
$sql$, 'Historical reviews without an author can share a room');

SELECT * FROM finish();
ROLLBACK;
