import { testClient } from '../../../../tests/support/client'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createAccountService } from '../account.ts'
import { isValidNickname, normalizeNickname } from '../../../shared/utils/nickname.ts'

function fixture() {
  const requests: { email: string; options?: { captchaToken?: string } }[] = []
  const profiles = new Map<string, import('../../auth/AuthContext').Profile>()
  let authError: unknown = null
  let profileError: Error | null = null
  const client = {
    auth: {
      async signInWithOtp(request: typeof requests[number]) { requests.push(request); return { error: authError } },
      async verifyOtp(request: typeof requests[number]) { requests.push(request); return { error: authError } },
    },
    from(table: string) {
      assert.equal(table, 'profiles')
      return {
        select() {
          return { eq(column: string, id: string) {
            assert.equal(column, 'id')
            return { async maybeSingle() { return { data: profiles.get(id) ?? null, error: profileError } } }
          } }
        },
        async upsert(profile: import('../../auth/AuthContext').Profile, options: object) {
          assert.deepEqual(options, { onConflict: 'id', ignoreDuplicates: true })
          if (!profiles.has(profile.id) && !profileError) profiles.set(profile.id, profile)
          return { error: profileError }
        },
      }
    },
  }
  return {
    account: createAccountService(testClient(client)), requests, profiles,
    failAuth(error: unknown) { authError = error },
    failProfile(error: Error | null) { profileError = error },
  }
}

const user = { app_metadata: {}, id: 'user-1', email: 'student@ie.u-ryukyu.ac.jp', user_metadata: { faculty_id: 'science', nickname: '  りゅう  ' } }

test('login forbids automatic signup and never submits a nickname', async () => {
  const { account, requests } = fixture()
  assert.equal(await account.sendCode({ email: ' STUDENT@IE.U-RYUKYU.AC.JP ', mode: 'login', nickname: '別名' }), user.email)
  assert.deepEqual(requests, [{ email: user.email, options: { shouldCreateUser: false } }])
})

test('signup sends a normalized nickname, and resending preserves the registration request', async () => {
  const { account, requests } = fixture()
  const request = { email: user.email, mode: 'signup', facultyId: 'science', nickname: '　りゅう　' }
  await account.sendCode(request)
  await account.sendCode(request)
  assert.deepEqual(requests, Array(2).fill({ email: user.email, options: { shouldCreateUser: true, data: { nickname: 'りゅう', faculty_id: 'science' } } }))
})

test('invalid names, modes and university lookalike domains never reach the auth API', async () => {
  const { account, requests } = fixture()
  for (const nickname of ['', '　 ', 'あ'.repeat(21), '改\n行']) {
    await assert.rejects(account.sendCode({ email: user.email, mode: 'signup', facultyId: 'science', nickname }))
  }
  await assert.rejects(account.sendCode({ email: 'x@u-ryukyu.ac.jp.example.com', mode: 'login' }))
  await assert.rejects(account.sendCode({ email: user.email, mode: 'other' }))
  assert.equal(requests.length, 0)
  assert.equal(isValidNickname('😀'.repeat(20)), true)
  assert.equal(isValidNickname('😀'.repeat(21)), false)
  assert.equal(normalizeNickname('　りゅう '), 'りゅう')
})

test('login and signup pass each fresh CAPTCHA token without changing OTP options', async () => {
  for (const mode of ['login', 'signup']) {
    const { account, requests } = fixture()
    const request = { email: user.email, mode, facultyId: 'science', nickname: '　りゅう　' }
    await account.sendCode({ ...request, captchaToken: 'first-token' })
    await account.sendCode({ ...request, captchaToken: 'resend-token' })
    assert.deepEqual(requests, ['first-token', 'resend-token'].map(captchaToken => ({
      email: user.email,
      options: {
        shouldCreateUser: mode === 'signup',
        ...(mode === 'signup' ? { data: { nickname: 'りゅう', faculty_id: 'science' } } : {}),
        captchaToken,
      },
    })))
    assert.equal('captchaToken' in request, false)
  }
})

test('CAPTCHA rejection is propagated without retrying the API without a token', async () => {
  const f = fixture()
  const error = { code: 'captcha_failed', status: 400 }
  f.failAuth(error)
  await assert.rejects(
    f.account.sendCode({ email: user.email, mode: 'login', captchaToken: 'rejected-token' }),
    actual => actual === error,
  )
  assert.equal(f.requests.length, 1)
  assert.equal(f.requests[0].options?.captchaToken, 'rejected-token')
})

test('both modes use the same eight-digit OTP verification and propagate auth failures', async () => {
  const f = fixture()
  for (const code of ['123456', '123456789', 'abcdefgh']) {
    await assert.rejects(f.account.verifyCode({ email: user.email, code }))
  }
  assert.equal(f.requests.length, 0)
  await f.account.verifyCode({ email: user.email, code: '12345678' })
  assert.deepEqual(f.requests, [{ email: user.email, token: '12345678', type: 'email' }])
  const error = new Error('otp expired')
  f.failAuth(error)
  await assert.rejects(f.account.verifyCode({ email: user.email, code: '12345678' }), error)
  await assert.rejects(f.account.sendCode({ email: user.email, mode: 'login' }), error)
})

test('verified signup initializes a public profile and survives a reload', async () => {
  const { account, profiles } = fixture()
  assert.deepEqual(await account.loadProfile(user), { id: user.id, nickname: 'りゅう', faculty_id: 'science' })
  assert.equal(profiles.size, 1)
  assert.deepEqual(await account.loadProfile(user), { id: user.id, nickname: 'りゅう', faculty_id: 'science' })
})

test('re-registration and concurrent initial setup preserve an existing nickname', async () => {
  const { account, profiles } = fixture()
  profiles.set(user.id, { id: user.id, nickname: '元の名前', faculty_id: 'engineering' })
  assert.equal((await account.loadProfile(user))?.nickname, '元の名前')
  assert.deepEqual(await account.initializeProfile(user, '別名', 'science'), {
    id: user.id, nickname: '元の名前', faculty_id: 'engineering',
  })
  assert.equal(profiles.size, 1)
})

test('legacy accounts require initial setup and failed saves can be retried', async () => {
  const f = fixture()
  const legacy = { ...user, user_metadata: {} }
  assert.equal(await f.account.loadProfile(legacy), null)
  const error = new Error('database unavailable')
  f.failProfile(error)
  await assert.rejects(f.account.initializeProfile(legacy, 'りゅう', 'science'), error)
  f.failProfile(null)
  assert.equal((await f.account.initializeProfile(legacy, 'りゅう', 'science')).nickname, 'りゅう')
  assert.equal(f.profiles.size, 1)
})

test('signup and profile setup require a faculty, while login ignores signup details', async () => {
  const { account, requests, profiles } = fixture()
  for (const facultyId of [null, undefined, '', ' ', 1]) {
    await assert.rejects(account.sendCode({ email: user.email, mode: 'signup', nickname: 'りゅう', facultyId }), /学部/)
    await assert.rejects(account.initializeProfile(user, 'りゅう', facultyId), /学部/)
  }
  assert.equal(await account.loadProfile({ ...user, user_metadata: { nickname: 'りゅう' } }), null)
  assert.equal(profiles.size, 0)
  await account.sendCode({ email: user.email, mode: 'login', facultyId: 'science' })
  assert.deepEqual(requests, [{ email: user.email, options: { shouldCreateUser: false } }])
})

test('an authenticated address alone never creates a public profile', async () => {
  const { account, profiles } = fixture()
  assert.equal(await account.loadProfile({ id: user.id, email: user.email, app_metadata: {} }), null)
  assert.equal(profiles.size, 0)
})
