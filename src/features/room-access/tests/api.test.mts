import { expect, it } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { fetchAcademicUnits, fetchCampusHours, fetchRoomAccess, saveRoomAccess, deleteRoomAccess } from '../roomAccess'

const period = { day: 7, start: 0, end: 1440, available: true, updatedAt: 2 }
const record = { room_id: 'r', periods: [period] }
const post = { id: 'p', ...record }
const params = (index: number) => new URL(requests[index].url).searchParams

it('reads all hours at the 100-row boundary without requesting authors', async () => {
  reply(Array.from({ length: 100 }, (_, i) => ({ ...post, id: String(i) })))
  reply([post])
  const rows = await fetchCampusHours()
  expect(rows).toHaveLength(101)
  expect(rows.at(-1)).toEqual({ ...post, user_id: null })
  expect(params(0).get('select')).not.toContain('user_id')
  expect(params(1).get('offset')).toBe('100')
  expect(params(1).get('order')).toBe('created_at.desc,id.asc')
})

it('retries only missing columns, preserving room filters and author attribution', async () => {
  const legacy = { id: 'p', room_id: 'r', user_id: 'u', weekdays: [1], starts_at: '10:00', ends_at: '12:00', created_at: '2026-01-01' }
  reply({ code: '42703' }, 400)
  reply([legacy])
  reply([{ id: 'u', nickname: '投稿者', faculty: { name: '理学部' } }])
  expect(await fetchRoomAccess('r')).toEqual({ posts: [{ ...legacy, author_nickname: '投稿者', author_faculty: '理学部' }] })
  expect(params(0).get('select')).toContain('periods')
  expect(params(1).get('select')).not.toContain('periods')
  expect(params(1).get('room_id')).toBe('eq.r')
})

it('distinguishes a missing table from denied access', async () => {
  reply({ code: 'PGRST205' }, 404)
  expect(await fetchRoomAccess('r')).toEqual({ posts: [] })
  reply({ code: '42501' }, 403)
  await expect(fetchCampusHours()).rejects.toMatchObject({ code: '42501' })
  expect(requests).toHaveLength(2)
})

it.each([null, {}, { ...post, id: null }, { ...post, room_id: 1 }, { ...post, periods: '[]' },
  ...[{ day: 0 }, { day: 8 }, { day: 1.5 }, { available: 1 }, { start: -1 }, { end: 1441 },
    { start: 1440 }, { updatedAt: '2026' }].map(value => ({ ...post, periods: [{ ...period, ...value }] })),
  { id: 'p', room_id: 'r', weekdays: ['1'] },
])('rejects malformed schedule %# before rendering', async value => {
  reply([value])
  await expect(fetchCampusHours()).rejects.toThrow('形式が不正')
})

it('validates before writing and sends ordered periods without client timestamps', async () => {
  await expect(saveRoomAccess({ room_id: 'r', periods: [] })).rejects.toThrow('1つ以上')
  expect(requests).toHaveLength(0)
  reply([{ id: 'p' }])
  await saveRoomAccess({ ...record, periods: [period, { ...period, updatedAt: 1, day: 1 }] })
  expect(await requests[0].json()).toEqual({ room_id: 'r', periods: [1, 7].map(day => ({ day, start: 0, end: 1440, available: true })) })
  reply([])
  await expect(saveRoomAccess(record, 'p')).rejects.toThrow('投稿者')
  expect(requests[1].method).toBe('PATCH')
  expect(params(1).get('room_id')).toBe('eq.r')
  expect(params(1).get('id')).toBe('eq.p')
})

it('requires a matching deleted row and propagates permission failures', async () => {
  reply([{ id: 'other' }])
  await expect(deleteRoomAccess('p')).rejects.toThrow('投稿者')
  reply([{ id: 'p' }])
  await deleteRoomAccess('p')
  expect(requests[1].method).toBe('DELETE')
  expect(params(1).get('id')).toBe('eq.p')
  for (const write of [() => deleteRoomAccess('p'), () => saveRoomAccess(record)]) {
    reply({ code: '42501' }, 403)
    await expect(write()).rejects.toMatchObject({ code: '42501' })
  }
  reply({ code: 'PGRST204' }, 400)
  await expect(saveRoomAccess(record)).rejects.toThrow('DBの更新')
})

it('keeps faculty order stable and surfaces lookup errors', async () => {
  const faculty = { id: 'f', parent_id: null, name: '理学部' }
  reply([faculty])
  expect(await fetchAcademicUnits()).toEqual([faculty])
  expect(params(0).get('order')).toBe('sort_order.asc,id.asc')
  reply({ code: '42501' }, 403)
  await expect(fetchAcademicUnits()).rejects.toMatchObject({ code: '42501' })
})

it('handles missing catalog and hours data and keeps the schedule of a deleted author', async () => {
  reply(null)
  expect(await fetchAcademicUnits()).toEqual([])
  reply(null)
  expect(await fetchCampusHours()).toEqual([])
  reply([{ ...post, user_id: null }])
  expect(await fetchRoomAccess('r')).toEqual({ posts: [{ ...post, user_id: null }] })
  expect(requests).toHaveLength(3)
})
