import { expect, test } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { supabase, clearDeletedAccountSession } from '../../../data/supabase'
import { createAccountService } from '../account'
import { passkeyErrorMessage } from '../passkeys'

const service = createAccountService(supabase)
const user = {
  id: 'me', email: 'student@ie.u-ryukyu.ac.jp', app_metadata: {},
  user_metadata: { nickname: '学生', faculty_id: 'science' },
}

test('demo identity never requests an email code, OTP verification or WebAuthn enrollment', async () => {
  const email = 'demo@example.com'
  await expect(service.sendCode({ email, mode: 'login' })).rejects.toThrow('デモ')
  await expect(service.verifyCode({ email, code: '12345678' })).rejects.toThrow('デモ')
  expect(await service.registerInitialPasskey({ ...user, email })).toBe(false)
  await expect(service.updateFaculty({ ...user, email: 'guest@example.com' }, { id: 's', name: '理学部' })).rejects.toThrow('ログイン')
  expect(requests).toHaveLength(0)
})

test.each(['23503', '42501'])('allows faculty reselection after a rejected initial profile (%s)', async code => {
  reply([])
  reply({ code, message: 'denied' }, 403)
  expect(await service.loadProfile(user)).toBeNull()
  expect(await requests[1].json()).toEqual({ id: 'me', nickname: '学生', faculty_id: 'science' })
  expect(requests[1].headers.get('prefer')).toContain('resolution=ignore-duplicates')
})

test('propagates a failed profile read, failed creation and missing confirmation separately', async () => {
  reply({ message: 'read' }, 403)
  await expect(service.loadProfile(user)).rejects.toMatchObject({ message: 'read' })
  reply([])
  reply({ code: '22000', message: 'create' }, 400)
  await expect(service.loadProfile(user)).rejects.toMatchObject({ message: 'create' })
  reply([])
  reply(null)
  reply([])
  await expect(service.loadProfile(user)).rejects.toThrow('保存できません')
})

test('does not enroll a passkey when the server fails to confirm eligibility', async () => {
  reply([{ id: 'me', faculty_id: 's' }])
  reply({ message: 'denied' }, 403)
  await expect(service.registerInitialPasskey(user)).rejects.toMatchObject({ message: 'denied' })
  expect(requests).toHaveLength(2)
  expect(passkeyErrorMessage(null)).toContain('メール認証')
  expect(passkeyErrorMessage({ code: 'ERROR_NOT_ALLOWED' })).toContain('キャンセル')
})

test('clears a previously deleted user locally even when no active session remains', async () => {
  await clearDeletedAccountSession('me')
  expect((await supabase.auth.getSession()).data.session).toBeNull()
  expect(requests).toHaveLength(0)
})

test('a missing faculty does not consume the one-time passkey enrollment claim', async () => {
  reply([{ id: 'me', nickname: '学生', faculty_id: null }])
  expect(await service.registerInitialPasskey(user)).toBe(false)
  expect(requests).toHaveLength(1)
  expect(requests[0].method).toBe('GET')
})
