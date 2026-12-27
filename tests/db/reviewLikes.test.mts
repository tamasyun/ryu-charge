import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('review likes are private, unique, removable by the voter and deleted with their parent', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const owner = '00000000-0000-0000-0000-000000000001'
  const voter = '00000000-0000-0000-0000-000000000002'
  const review = '00000000-0000-0000-0000-000000000003'
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
      $$ SELECT current_setting('request.jwt.claims', true)::jsonb $$;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT (auth.jwt()->>'sub')::uuid $$;
    CREATE FUNCTION public.is_active_account() RETURNS boolean LANGUAGE sql STABLE AS
      $$ SELECT (auth.jwt()->>'active')::boolean $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE academic_units (id text, parent_id text);
    CREATE TABLE profiles (id uuid, faculty_id text);
    CREATE TABLE room_reviews (id uuid PRIMARY KEY, room_id text, user_id uuid);
    GRANT SELECT ON academic_units, profiles, room_reviews TO authenticated;
    INSERT INTO auth.users VALUES ('${owner}'), ('${voter}');
    INSERT INTO academic_units VALUES ('faculty', NULL);
    INSERT INTO profiles SELECT id, 'faculty' FROM auth.users;
    INSERT INTO room_reviews VALUES ('${review}', 'r1', '${owner}');
  `)
  await db.exec(await readFile(new URL('../../supabase/migrations/20261222062545_review_likes.sql', import.meta.url), 'utf8'))
  const login = async (sub: string, email = 'test@u-ryukyu.ac.jp', active = true) => {
    await db.exec('SET ROLE authenticated')
    await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub, email, active })])
  }
  const like = () => db.query('INSERT INTO review_likes(review_id) VALUES ($1)', [review])
  const counts = async () => (await db.query("SELECT * FROM review_like_counts('r1')")).rows
  const denied = { code: '42501' }
  await login(owner)
  await assert.rejects(like(), denied)
  await login(voter, 'test@example.org')
  await assert.rejects(like(), denied)
  await login(voter, undefined, false)
  await assert.rejects(like(), denied)
  await db.exec('RESET ROLE; UPDATE profiles SET faculty_id = NULL')
  await login(voter)
  await assert.rejects(like(), denied)
  await db.exec("RESET ROLE; UPDATE profiles SET faculty_id = 'faculty'; SET ROLE authenticated")
  await assert.rejects(db.query('INSERT INTO review_likes VALUES ($1,$2)', [review, owner]), denied)
  await like()
  await assert.rejects(like(), { code: '23505' })
  assert.deepEqual(await counts(), [{ review_id: review, like_count: 1, liked: true }])
  assert.deepEqual((await db.query("SELECT * FROM review_like_counts('r2')")).rows, [])
  await login(owner)
  assert.deepEqual((await db.query('SELECT * FROM review_likes')).rows, [])
  assert.equal((await db.query('DELETE FROM review_likes')).affectedRows, 0)
  await db.exec("SET ROLE anon; SET request.jwt.claims = '{}'")
  await assert.rejects(like(), denied)
  await assert.rejects(db.query('SELECT * FROM review_likes'), denied)
  assert.deepEqual(await counts(), [{ review_id: review, like_count: 1, liked: false }])
  await login(voter)
  assert.equal((await db.query('DELETE FROM review_likes WHERE review_id = $1', [review])).affectedRows, 1)
  await like()
  await db.exec(`RESET ROLE; DELETE FROM auth.users WHERE id = '${voter}'`)
  assert.deepEqual((await db.query('SELECT * FROM review_likes')).rows, [])
  await db.exec(`INSERT INTO auth.users VALUES ('${voter}'); SET ROLE authenticated`)
  await like()
  await db.exec('RESET ROLE; DELETE FROM room_reviews')
  assert.deepEqual((await db.query('SELECT * FROM review_likes')).rows, [])
})
