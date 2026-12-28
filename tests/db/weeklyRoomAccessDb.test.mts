import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('weekly reports preserve legacy data and enforce ownership and server timestamps', { timeout: 30000 }, async () => {
  const db = new PGlite()
  try {
    const migration = (name: string) => 'supabase/migrations/' + name
    const runFile = async (path: string) => db.exec(await readFile(new URL('../../' + path, import.meta.url), 'utf8'))
    for (const file of [
      'tests/fixtures/account-security-bootstrap.sql',
      migration('20261105164718_add_nickname_profiles_and_authorship.sql'),
      migration('20261106190542_account_security_and_deletion_feat_auth_security.sql'),
      migration('20261124080240_add_room_access_and_academic_units.sql'),
      migration('20261124083301_limit_room_access_to_one_post_per_room.sql'),
    ]) await runFile(file)
    await db.exec('CREATE ROLE supabase_auth_admin NOLOGIN')
    await runFile(migration('20261202063647_enforce_university_email_signup.sql'))
    await runFile(migration('20261215064438_require_signup_faculty.sql'))

    const owner = '00000000-0000-4000-8000-000000000001'
    const other = '00000000-0000-4000-8000-000000000003'
    const session = (id: string) => '1' + id.slice(1)
    await db.exec(`
      INSERT INTO rooms (id, name) VALUES ('r1', '101');
      INSERT INTO profiles (id, nickname, faculty_id) VALUES ('${owner}', '投稿者', 'engineering'), ('${other}', '別の投稿者', NULL);
      INSERT INTO auth.sessions VALUES ('${session(owner)}', '${owner}'), ('${session(other)}', '${other}');
    `)
    async function signIn(id: string) {
      await db.exec(`RESET ROLE; SET ROLE authenticated;
        SET request.jwt.claims = '{"sub":"${id}","session_id":"${session(id)}","email":"test@u-ryukyu.ac.jp"}';`)
    }

    await signIn(owner)
    const { rows: [{ id: legacy }] } = await db.query<{ id: string }>(
      "SELECT save_room_access('r1', ARRAY[1]::smallint[], '09:00', '17:00', ARRAY['engineering']) AS id"
    )
    await db.exec('RESET ROLE; RESET request.jwt.claims')
    await runFile('supabase/migrations/20261215080946_weekly_room_access.sql')

    const open = { day: 1, available: true, start: 540, end: 720, updatedAt: 99999999999999 }
    const closed = { day: 1, available: false, start: 600, end: 660, updatedAt: 0 }
    const save = (periods: typeof open[]) => db.query<{ id: string; periods: typeof open[] }>("INSERT INTO room_access_posts(room_id, periods) VALUES ('r1', $1::jsonb) RETURNING id, periods", [JSON.stringify(periods)])
    await db.exec('SET ROLE anon')
    await assert.rejects(save([open]), { code: '42501' })
    assert.deepEqual((await db.query('SELECT periods, weekdays FROM room_access_posts')).rows, [{ periods: null, weekdays: [1] }])
    await signIn(other)
    await assert.rejects(save([closed]), { code: '42501' })
    await db.query("UPDATE profiles SET faculty_id = 'science' WHERE id = auth.uid()")
    const { rows: [{ id: second, periods: unavailable }] } = await save([closed])
    assert.ok(unavailable[0].updatedAt > 0)
    await signIn(owner)
    await assert.rejects(save([{ ...open, end: 1441 }]), { code: '23514' })
    await assert.rejects(save([]), { code: '23514' })
    const { rows: [{ id: third, periods: available }] } = await save([open, { ...open, start: 780, end: 1020 }])
    assert.equal(available.length, 2)
    assert.ok(available[0].updatedAt < open.updatedAt)
    assert.equal((await db.query<{ count: number }>("SELECT count(*)::integer AS count FROM room_access_posts WHERE room_id = 'r1'")).rows[0].count, 3)

    const update = (id: string, periods: typeof open[]) => db.query<{ periods: typeof open[] }>('UPDATE room_access_posts SET periods = $1::jsonb WHERE id = $2 RETURNING periods', [JSON.stringify(periods), id])
    assert.deepEqual((await update(second, [open])).rows, [])
    assert.deepEqual((await db.query('DELETE FROM room_access_posts WHERE id = $1 RETURNING id', [second])).rows, [])
    await db.exec("SELECT pg_sleep(0.01)")
    const { rows: [{ periods: edited }] } = await update(third, [open, { ...open, start: 780, end: 1080 }])
    assert.equal(edited[0].updatedAt, available[0].updatedAt)
    assert.ok(edited[1].updatedAt > available[1].updatedAt)
    assert.equal((await db.query<{ count: number }>('SELECT count(*)::integer AS count FROM room_access_audiences WHERE post_id = $1', [legacy])).rows[0].count, 1)
    assert.deepEqual((await db.query('DELETE FROM room_access_posts WHERE id = $1 RETURNING id', [third])).rows, [{ id: third }])
    await db.exec('SET ROLE anon')
    assert.equal((await db.query<{ count: number }>('SELECT count(*)::integer AS count FROM room_access_posts')).rows[0].count, 2)
  } finally {
    await db.close()
  }
})
