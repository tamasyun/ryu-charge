import { afterEach, expect, it, vi } from 'vitest'
import { reply, requests } from '../support/rest'

const origin = 'https://campus.invalid'
const secret = 'x'.repeat(32)
const config = {
  SUPABASE_URL: 'https://test.invalid',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_fixture' }),
  SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_fixture' }),
  ACCOUNT_ALLOWED_ORIGINS: origin,
  REQUEST_CRON_SECRET: secret, REQUEST_APP_URL: origin,
  REQUEST_MAIL_FROM: 'mail@test.invalid', RESEND_API_KEY: 'test-only',
}

afterEach(() => vi.resetModules())

async function start(name: 'request-mail' | 'delete-account', overrides: Record<string, string | undefined> = {}) {
  const env: Record<string, string | undefined> = { ...config, ...overrides }
  const serve = vi.fn<(handler: (request: Request) => Promise<Response>) => void>()
  vi.stubGlobal('Deno', { env: { get: (key: string) => env[key] }, serve })
  await vi.importActual('../../supabase/functions/' + name + '/index.ts')
  expect(serve).toHaveBeenCalledTimes(1)
  return serve.mock.calls[0][0]
}

it.each([
  { SUPABASE_URL: '' }, { SUPABASE_SECRET_KEYS: undefined },
  { SUPABASE_SECRET_KEYS: '{"default":""}' }, { SUPABASE_SECRET_KEYS: '{"default":42}' },
  { SUPABASE_SECRET_KEYS: 'null' }, { SUPABASE_SECRET_KEYS: '{bad-json' },
  { SUPABASE_SECRET_KEYS: 'true' }, { SUPABASE_SECRET_KEYS: '{"default":"sb_secret_"}' },
  { SUPABASE_SECRET_KEYS: '{"default":"sb_publishable_fixture"}' },
])('fails before serving with missing mail configuration %j', async overrides => {
  await expect(start('request-mail', overrides)).rejects.toThrow('Missing mail server configuration')
  expect(requests).toHaveLength(0)
})

const cron = () => new Request(origin, { method: 'POST', headers: { 'x-request-secret': secret } })

it.each([
  ['REQUEST_CRON_SECRET', undefined, 403], ['REQUEST_CRON_SECRET', 'short', 403],
  ['REQUEST_MAIL_FROM', '', 503], ['RESEND_API_KEY', '', 503], ['REQUEST_APP_URL', 'http://test.invalid', 503],
] as const)('rejects misconfigured %s without claiming a job', async (key, value, status) => {
  const handler = await start('request-mail', { [key]: value })
  expect((await handler(cron())).status).toBe(status)
  expect(requests).toHaveLength(0)
})

it('claims jobs using the service key and only acknowledges successfully delivered notices', async () => {
  const handler = await start('request-mail')
  expect((await handler(new Request(origin))).status).toBe(403)
  expect(requests).toHaveLength(0)
  reply({ message: 'unavailable' }, 403)
  expect((await handler(cron())).status).toBe(503)
  const job = { event: 'done', request_id: 'r', email: 'student@test.invalid', mail_id: 'm' }
  reply([{ ...job, event: 'unknown' }, job, { ...job, mail_id: 'next' }, { ...job, mail_id: 'later' }])
  reply({})
  reply({ message: 'failed' }, 403)
  reply({}, 429)
  const limited = await handler(cron())
  expect(limited.status).toBe(503)
  expect(await limited.json()).toEqual({ claimed: 4, sent: 0 })
  expect(requests.map(req => new URL(req.url).pathname)).toEqual([
    '/rest/v1/rpc/claim_request_mail', '/rest/v1/rpc/claim_request_mail',
    '/emails', '/rest/v1/rpc/ack_request_mail', '/emails',
  ])
  expect(requests[0].headers.get('apikey')).toBe('sb_secret_fixture')
  expect(requests[2].headers.get('Idempotency-Key')).toBe('request/m')
  reply([job])
  reply({})
  reply(null)
  const delivered = await handler(cron())
  expect(delivered.status).toBe(200)
  expect(await delivered.json()).toEqual({ claimed: 1, sent: 1 })
})

it('uses the public key for OTP and the server key only for verified backend requests', async () => {
  const handler = await start('delete-account')
  reply({ id: 'student', email: 'student@test.invalid', email_confirmed_at: '2026-01-01' })
  reply({ message: 'code expired' }, 400)
  const response = await handler(new Request(origin, {
    method: 'POST', headers: { origin, authorization: 'Bearer user-token' },
    body: JSON.stringify({ action: 'verify', code: '12345678' }),
  }))
  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({ code: 'invalid_otp' })
  expect(requests.map(req => [new URL(req.url).pathname, req.headers.get('apikey')])).toEqual([
    ['/auth/v1/user', 'sb_secret_fixture'], ['/auth/v1/verify', 'sb_publishable_fixture'],
  ])
})

it.each([
  { manifest: null },
  { manifest: { unexpected: true } },
  { manifest: [null] },
  { manifest: ['invalid'] },
  { manifest: [[]] },
  { manifest: [{ bucket_id: 42, name: 'path' }] },
  { manifest: [{ bucket_id: 'room-photos', name: null }] },
])('releases the lease without deleting any files or users for invalid storage response $manifest', async ({ manifest }) => {
  const handler = await start('delete-account')
  reply({ id: 'student', email: 'student@test.invalid', email_confirmed_at: '2026-01-01' })
  reply([])
  reply(manifest)
  reply(null)
  const response = await handler(new Request(origin, {
    method: 'POST', headers: { origin, authorization: 'Bearer user-token' },
    body: JSON.stringify({ action: 'delete', confirmation: '削除する', proof: 'a'.repeat(64) }),
  }))
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ code: 'deletion_pending' })
  expect(requests.map(req => new URL(req.url).pathname)).toEqual([
    '/auth/v1/user', '/rest/v1/room_reviews', '/rest/v1/rpc/prepare_account_deletion',
    '/rest/v1/rpc/release_account_deletion_lease',
  ])
})

it.each([{ reviews: null }, { reviews: { unexpected: true } }])('stops before preparing deletion on an invalid review listing $reviews', async ({ reviews }) => {
  const handler = await start('delete-account')
  reply({ id: 'student', email: 'student@test.invalid', email_confirmed_at: '2026-01-01' })
  reply(reviews)
  const response = await handler(new Request(origin, {
    method: 'POST', headers: { origin, authorization: 'Bearer user-token' },
    body: JSON.stringify({ action: 'delete', confirmation: '削除する', proof: 'a'.repeat(64) }),
  }))
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ code: 'deletion_pending' })
  expect(requests.map(req => new URL(req.url).pathname)).toEqual(['/auth/v1/user', '/rest/v1/room_reviews'])
})
