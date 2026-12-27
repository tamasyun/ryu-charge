import type { Database } from '../../src/shared/lib/database.types'
import { testClient } from '../support/client'
import { readDeleteAccountConfig } from '../../supabase/functions/delete-account/config.ts'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createDeleteAccountHandler, hashProof, reviewImagePath } from '../../supabase/functions/delete-account/handler.ts'

const origin = 'https://charge.example.com'
const supabaseUrl = 'https://project.supabase.co'
const user = { id: 'user-1', email: 'student@ie.u-ryukyu.ac.jp', email_confirmed_at: '2026-11-01T00:00:00Z' }
const proof = 'a'.repeat(64)

function fixture({ failAt, authError, otpError, otpUser = user, rpcError, storageError, deleteError, files = [], reviews = [] }: {
  failAt?: 'getUser' | 'account_deletion_status' | 'issue_account_deletion_proof' | 'revoke' | 'reviews'
  authError?: { message: string }; otpError?: { code: string }; otpUser?: typeof user
  rpcError?: { code: string }; storageError?: Error; deleteError?: Error
  files?: {bucket_id: string; name: string}[]; reviews?: {id: string; image_url: string | null}[]
} = {}) {
  const calls: unknown[][] = []
  const admin = {
    auth: {
      async getUser(token: string) {
        calls.push(['getUser', token])
        if (failAt === 'getUser') throw new Error('offline')
        return { data: { user }, error: authError }
      },
      admin: {
        async signOut(token: string, scope: string) {
          calls.push(['revoke', token, scope])
          return { error: failAt === 'revoke' ? new Error('offline') : null }
        },
        async deleteUser(id: string, soft: boolean) { calls.push(['deleteUser', id, soft]); return { error: deleteError } },
      },
    },
    async rpc(name: string, params?: object) {
      calls.push([name, params])
      if (failAt === name) return { data: null, error: { code: 'offline' } }
      return { data: name === 'prepare_account_deletion' ? files : name === 'account_deletion_status' ? true : null,
        error: name === 'prepare_account_deletion' ? rpcError : null }
    },
    from() {
      return { select() {
        return { eq(column: string, id: string) {
          assert.equal(column, 'user_id')
          assert.equal(id, user.id)
          return { order() {
            return { async range(start: number, end: number) {
              calls.push(['reviews', start, end])
              if (failAt === 'reviews') return { data: null, error: new Error('offline') }
              return { data: reviews.slice(start, end + 1), error: null }
            } }
          } }
        } }
      } }
    },
    storage: { from(bucket: string) { return { async remove(paths: string[]) { calls.push(['remove', bucket, paths]); return { error: storageError } } } } },
  }
  const createVerifier = () => ({ auth: { async verifyOtp(params: object) {
    calls.push(['verifyOtp', params])
    return { data: otpError ? null : { user: otpUser, session: { access_token: 'temporary-session' } }, error: otpError }
  } } })
  const handler = createDeleteAccountHandler({ admin: testClient<Database>(admin), createVerifier: () => testClient<Database>(createVerifier()), supabaseUrl, allowedOrigins: [origin] })
  async function request(body: unknown, { token = 'valid-jwt', requestOrigin = origin, method = 'POST' } = {}) {
    return handler(new Request('https://server/functions/v1/delete-account', {
      method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), origin: requestOrigin, 'content-type': 'application/json' },
      ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
    }))
  }
  return { request, calls }
}

test('only exact project Storage URLs become review-image paths', () => {
  assert.equal(reviewImagePath(`${supabaseUrl}/storage/v1/object/public/review-images/reviews/a%20b.jpg`, supabaseUrl), 'reviews/a b.jpg')
  for (const value of ['https://evil.example/reviews/a.jpg', `${supabaseUrl}/storage/v1/object/public/other/a.jpg`,
    `${supabaseUrl}/storage/v1/object/public/review-images/%2e%2e%2fa.jpg`, 'invalid', null]) {
    assert.equal(reviewImagePath(value, supabaseUrl), null)
  }
})

test('missing JWT, rejected JWT, disallowed origins and missing confirmation do not delete anything', async () => {
  for (const opts of [{ token: '' }, { requestOrigin: 'https://evil.example' }]) {
    const f = fixture()
    const res = await f.request({ action: 'delete', proof, confirmation: '削除する' }, opts)
    assert.ok([401, 403].includes(res.status))
    assert.equal(f.calls.some(([name]) => name === 'deleteUser' || name === 'prepare_account_deletion'), false)
  }
  const expired = fixture({ authError: { message: 'expired' } })
  assert.equal((await expired.request({ action: 'verify', code: '12345678' })).status, 401)
  const f = fixture()
  assert.equal((await f.request({ action: 'delete', proof, confirmation: 'delete' })).status, 400)
  assert.equal(f.calls.some(([name]) => name === 'deleteUser'), false)
})

test('deletion reauthentication verifies the canonical email and stores only a hash, not a session', async () => {
  const f = fixture()
  const res = await f.request({ action: 'verify', code: '12345678', userId: 'victim', email: 'victim@example.com' })
  assert.equal(res.status, 200)
  const result = await res.json()
  assert.match(result.proof, /^[0-9a-f]{64}$/)
  assert.equal(result.session, undefined)
  assert.deepEqual(f.calls.find(([method]) => method === 'verifyOtp')?.[1], { email: user.email, token: '12345678', type: 'email' })
  assert.deepEqual(f.calls.find(([method]) => method === 'revoke'), ['revoke', 'temporary-session', 'local'])
  assert.deepEqual(f.calls.find(([method]) => method === 'issue_account_deletion_proof')?.[1], { p_user_id: user.id, p_proof_hash: await hashProof(result.proof) })
})

test('wrong or replayed OTP and different verified user cannot issue a deletion proof', async () => {
  for (const opts of [{ otpError: { code: 'otp_expired' } }, { otpUser: { ...user, id: 'other' } }]) {
    const f = fixture(opts)
    assert.equal((await f.request({ action: 'verify', code: '12345678' })).status, 400)
    assert.equal(f.calls.some(([method]) => method === 'issue_account_deletion_proof'), false)
  }
})

test('expired proof requires reauthentication before Storage or Auth mutation', async () => {
  const f = fixture({ rpcError: { code: '28000' } })
  const res = await f.request({ action: 'delete', proof, confirmation: '削除する' })
  assert.equal(res.status, 403)
  assert.equal((await res.json()).code, 'reauth_required')
  assert.equal(f.calls.some(([method]) => method === 'remove' || method === 'deleteUser'), false)
})

test('all photo batches are removed before deleting the exact authenticated user', async () => {
  const files = Array.from({ length: 205 }, (_, index) => ({ bucket_id: 'review-images', name: `reviews/${index}.jpg` }))
  files.push({ bucket_id: 'room-photos', name: 'room/a.jpg' })
  const f = fixture({ files, reviews: [{ id: '1', image_url: `${supabaseUrl}/storage/v1/object/public/review-images/reviews/1.jpg` }] })
  const res = await f.request({ action: 'delete', proof, confirmation: '削除する', userId: 'victim' })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { deleted: true })
  const removals = f.calls.filter(([method]) => method === 'remove')
  assert.deepEqual(removals.map(([, , paths]) => { assert.ok(Array.isArray(paths)); return paths.length }), [100, 100, 5, 1])
  assert.ok(f.calls.findIndex(([method]) => method === 'deleteUser') > f.calls.findLastIndex(([method]) => method === 'remove'))
  assert.deepEqual(f.calls.find(([method]) => method === 'deleteUser'), ['deleteUser', user.id, false])
})

test('Storage failure keeps Auth and the deletion manifest available for retry', async () => {
  const f = fixture({ files: [{ bucket_id: 'review-images', name: 'reviews/a.jpg' }], storageError: new Error('Storage unavailable') })
  const res = await f.request({ action: 'delete', proof, confirmation: '削除する' })
  assert.equal(res.status, 503)
  assert.equal((await res.json()).code, 'deletion_pending')
  assert.equal(f.calls.some(([method]) => method === 'deleteUser'), false)
  assert.equal(f.calls.at(-1)?.[0], 'release_account_deletion_lease')
})

test('Auth deletion failure is retryable, and review photos are paginated', async () => {
  const f = fixture({ deleteError: new Error('db trigger failure'), reviews: Array.from({ length: 501 }, (_, index) => ({ id: String(index), image_url: null })) })
  assert.equal((await f.request({ action: 'delete', proof, confirmation: '削除する' })).status, 503)
  assert.deepEqual(f.calls.filter(([method]) => method === 'reviews'), [['reviews', 0, 499], ['reviews', 500, 999]])
  assert.equal(f.calls.at(-1)?.[0], 'release_account_deletion_lease')
})

test('the Edge Function uses separate default publishable and secret keys from the runtime', () => {
  const env: Record<string, string | undefined> = {
    SUPABASE_URL: 'https://db.example.test',
    ACCOUNT_ALLOWED_ORIGINS: ' https://app.example.test,https://preview.example.test ',
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_test' }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_test' }),
  }
  assert.deepEqual(readDeleteAccountConfig(name => env[name]), {
    supabaseUrl: env.SUPABASE_URL,
    allowedOrigins: ['https://app.example.test', 'https://preview.example.test'],
    publicKey: 'sb_publishable_test',
    serviceKey: 'sb_secret_test',
  })
  const production: typeof env = { ...env, SUPABASE_URL: 'https://gpamidyeyyprvahxloyd.supabase.co' }
  assert.equal(readDeleteAccountConfig(name => production[name]).allowedOrigins[0], 'https://app.example.test')
  delete production.ACCOUNT_ALLOWED_ORIGINS
  assert.deepEqual(readDeleteAccountConfig(name => production[name]).allowedOrigins, ['https://ryu-charge.vercel.app'])
  assert.throws(() => readDeleteAccountConfig(name => name === 'SUPABASE_URL' ? env.SUPABASE_URL : production[name]), {
    message: 'Account deletion server configuration is incomplete',
  })
  for (const keys of [undefined, '{broken sensitive value', 'null', '{"default":"sb_publishable_test"}']) {
    env.SUPABASE_SECRET_KEYS = keys
    assert.throws(() => readDeleteAccountConfig(name => env[name]), {
      message: /^SUPABASE_SECRET_KEYS (must contain|is missing)/,
    })
  }
})

test('allowed preflight and unsupported methods do not reach Auth', async () => {
  const f = fixture()
  const options = await f.request(null, { method: 'OPTIONS', token: '' })
  assert.equal(options.status, 204)
  assert.equal(options.headers.get('access-control-allow-origin'), origin)
  assert.equal((await f.request(null, { method: 'GET' })).status, 405)
  assert.deepEqual(f.calls, [])
})

test('the 8192 character limit includes JSON delimiters and invalid inputs stop before verification', async () => {
  const f = fixture()
  assert.equal((await f.request('x'.repeat(8190))).status, 400)
  assert.equal((await f.request('x'.repeat(8191))).status, 413)
  for (const input of [null, { action: 'verify', code: '1234567' }, { action: 'verify', code: 12345678 },
    { action: 'delete', confirmation: '削除する', proof: proof.slice(1) }]) {
    assert.equal((await f.request(input)).status, 400)
  }
  assert.ok(f.calls.every(([name]) => name === 'getUser'))
})

test('status uses the verified identity and does not turn service errors into a negative answer', async () => {
  const f = fixture()
  const status = await f.request({ action: 'status', user_id: 'someone-else' })
  assert.equal(status.status, 200)
  assert.deepEqual(await status.json(), { pending: true })
  assert.deepEqual(f.calls.at(-1), ['account_deletion_status', { p_user_id: user.id }])
  for (const failAt of ['getUser', 'account_deletion_status'] as const) {
    const failed = fixture({ failAt })
    const response = await failed.request({ action: 'status' })
    assert.equal(response.status, 503)
    assert.equal(Object.hasOwn(await response.json(), 'pending'), false)
  }
})

test('failure to revoke a temporary session or persist proof never returns proof', async () => {
  for (const failAt of ['revoke', 'issue_account_deletion_proof'] as const) {
    const f = fixture({ failAt })
    const response = await f.request({ action: 'verify', code: '12345678' })
    assert.equal(response.status, 503)
    assert.equal(Object.hasOwn(await response.json(), 'proof'), false)
    assert.equal(f.calls.some(([name]) => name === 'issue_account_deletion_proof'), failAt !== 'revoke')
  }
})

test('failure to enumerate review photos stops before preparing deletion', async () => {
  const f = fixture({ failAt: 'reviews' })
  const response = await f.request({ action: 'delete', confirmation: '削除する', proof })
  assert.equal(response.status, 503)
  assert.deepEqual(f.calls, [['getUser', 'valid-jwt'], ['reviews', 0, 499]])
})

test('a failed deletion transaction does not remove objects or revoke the account', async () => {
  const f = fixture({ rpcError: { code: '57014' }, files: [{ bucket_id: 'room-photos', name: 'room/photo.webp' }] })
  const result = await f.request({ action: 'delete', proof, confirmation: '削除する' })
  assert.equal(result.status, 503)
  assert.deepEqual(f.calls.map(([name]) => name), ['getUser', 'reviews', 'prepare_account_deletion'])
})
