// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { sessionFixture } from '../../../../tests/support/session'
import { useAccount } from '../useAccount'
import { useAuth } from '../../auth/AuthContext'

afterEach(cleanup)

it('requires an auth provider instead of silently granting an anonymous session', () => {
  expect(() => renderHook(() => useAuth())).toThrow('AuthProvider がありません')
})

it('removes stale profile permissions after a rejected refresh and recovers on retry', async () => {
  const user = { id: 'me', email: 'me@ie.u-ryukyu.ac.jp', user_metadata: {}, app_metadata: {} }
  const profile = { id: 'me', nickname: '学生', faculty_id: 's' }
  const { wrapper } = sessionFixture('me')
  reply([profile])
  const { result, rerender } = renderHook(enabled => useAccount(enabled ? user : null), { wrapper, initialProps: true })
  await waitFor(() => expect(result.current.status).toBe('ready'))
  reply({ message: 'forbidden' }, 403)
  await act(async () => { await result.current.reloadProfile() })
  await waitFor(() => expect(result.current.status).toBe('error'))
  expect(result.current.profile).toBeNull()
  reply([{ ...profile, nickname: '更新後' }])
  await act(async () => { await result.current.reloadProfile() })
  await waitFor(() => expect(result.current.profile?.nickname).toBe('更新後'))
  rerender(false)
  await act(async () => { await result.current.reloadProfile() })
  expect(result.current.status).toBe('idle')
  expect(result.current.profile).toBeNull()
  expect(requests).toHaveLength(3)
})
