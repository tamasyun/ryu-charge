// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { requests } from '../../tests/support/rest'
import { clearDeletedAccountSession, supabase } from './supabase'

const key = 'sb-campus-test-auth-token'
function saveSession(id: string) {
  localStorage.setItem(key, JSON.stringify({
    access_token: 'test-session', refresh_token: 'test-refresh', expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id, app_metadata: {}, user_metadata: {} },
  }))
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.removeItem(key)
})

it('does not sign a different account out after a delayed deletion', async () => {
  await supabase.auth.getSession()
  saveSession('other')
  const signOut = vi.spyOn(supabase.auth, 'signOut')
  await expect(clearDeletedAccountSession('removed')).resolves.toBe(false)
  expect(signOut).not.toHaveBeenCalled()
  expect((await supabase.auth.getSession()).data.session?.user.id).toBe('other')
  expect(requests).toHaveLength(0)
})

it.each([true, false])('limits failed sign-out cleanup to the original storage value, new login=%s', async changed => {
  await supabase.auth.getSession()
  saveSession('removed')
  vi.spyOn(supabase.auth, 'signOut').mockImplementationOnce(async () => {
    if (changed) saveSession('new-login')
    throw new Error('offline')
  })
  await expect(clearDeletedAccountSession('removed')).rejects.toThrow('offline')
  expect((await supabase.auth.getSession()).data.session?.user.id).toBe(changed ? 'new-login' : undefined)
  expect(requests).toHaveLength(0)
})
