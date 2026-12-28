import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('the review overview returns count and sum of rows visible to the caller', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create table public.room_reviews (room_id text, rating integer, visible boolean);
      alter table public.room_reviews enable row level security;
      grant select (room_id, rating) on public.room_reviews to anon, authenticated;
      create policy read_public on public.room_reviews for select to anon using (visible);
      create policy read_all on public.room_reviews for select to authenticated using (true);
      insert into public.room_reviews values ('room-a', 2, true), ('room-a', 5, true),
        ('room-a', 4, false), ('room-b', 1, false);
    `)
    const migration = new URL('../../supabase/migrations/20261202144401_add_room_review_overview.sql', import.meta.url)
    await db.exec(await readFile(migration, 'utf8'))

    const sql = 'select room_id, review_count::int, rating_total::int from room_review_overview order by room_id'
    await db.exec('set role anon')
    assert.deepEqual((await db.query(sql)).rows, [
      { room_id: 'room-a', review_count: 2, rating_total: 7 },
    ])

    await db.exec('set role authenticated')
    assert.deepEqual((await db.query(sql)).rows, [
      { room_id: 'room-a', review_count: 3, rating_total: 11 },
      { room_id: 'room-b', review_count: 1, rating_total: 1 },
    ])
  } finally {
    await db.close()
  }
})
