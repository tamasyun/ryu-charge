import { expect, it } from 'vitest'
import { reply, requests } from '../../../tests/support/rest'
import { createProjectClient } from './createSupabaseClient'
import { Constants } from './database.types'

it('uses only the generated public schema for reads, inserts and RPCs with nullable arguments', async () => {
  // 型生成の対象と PostgREST が実際に参照するスキーマのずれを検出する。
  const schemas = Object.keys(Constants)
  expect(schemas).toEqual(['public'])
  const client = createProjectClient('https://schema-test.invalid', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  reply([{ id: 'r' }])
  const rooms = await client.from('rooms').select('id')
  expect(rooms.data).toEqual([{ id: 'r' }])

  const hours = { room_id: 'r', periods: [{ day: 1, available: true, start: 540, end: 600, updatedAt: 1 }] }
  reply([], 201)
  const inserted = await client.from('room_access_posts').insert(hours)
  expect(inserted.error).toBeNull()

  const request = {
    p_kind: 'building', p_action: 'add', p_proposed: '本館', p_reason: '新設', p_target: null, p_photo: null,
  }
  reply('request-id')
  const submitted = await client.rpc('submit_change_request', request)
  expect(submitted.data).toBe('request-id')
  expect(requests.map(req => [req.method, new URL(req.url).pathname])).toEqual([
    ['GET', '/rest/v1/rooms'],
    ['POST', '/rest/v1/room_access_posts'],
    ['POST', '/rest/v1/rpc/submit_change_request'],
  ])
  for (const req of requests) {
    const header = req.method === 'GET' ? 'Accept-Profile' : 'Content-Profile'
    expect(schemas).toContain(req.headers.get(header))
  }
  expect(await requests[1].json()).toEqual(hours)
  expect(await requests[2].json()).toEqual(request)
})
