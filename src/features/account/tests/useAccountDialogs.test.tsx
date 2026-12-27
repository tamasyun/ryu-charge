// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { sessionFixture } from '../../../../tests/support/session'
import { required } from '../../../../tests/support/required.mts'
import { useAccountDialogs } from '../useAccountDialogs'

afterEach(cleanup)

function setup(id: string | null = 'me') {
  const { wrapper, session } = sessionFixture(id)
  const handlers = { onLoginRequested: vi.fn(), onProfileChanged: vi.fn(), onAccountDeleted: vi.fn(), onError: vi.fn() }
  const { result } = renderHook(() => useAccountDialogs(handlers), { wrapper })
  return { result, session, ...handlers }
}

it('restores focus to the original button, with a fallback if the opener disappeared', () => {
  const f = setup(null)
  const first = document.createElement('button')
  first.className = 'auth-button'
  const second = document.createElement('button')
  document.body.append(first, second)
  try {
    second.focus()
    act(() => f.result.current.openLogin(null, 'signup'))
    const login = f.result.current.dialogProps.login
    expect(login).toMatchObject({ open: true, initialMode: 'signup' })
    first.focus()
    act(() => login.onClose())
    login.onAfterClose()
    expect(document.activeElement).toBe(second)
    second.remove()
    login.onAfterClose()
    expect(document.activeElement).toBe(first)
  } finally {
    first.remove()
    second.remove()
  }
})

it.each([true, false])('clears pending intents on deletion, confirmed=%s', confirmed => {
  const f = setup()
  act(() => f.result.current.openRequest({ id: 'req' }))
  const settings = required(f.result.current.dialogProps.settings)
  expect(settings).toMatchObject({ open: true, requestTarget: { id: 'req' } })
  act(() => settings.onDeleted(confirmed))
  expect(f.session.clearAccount).toHaveBeenCalledOnce()
  expect(f.onAccountDeleted).toHaveBeenCalledOnce()
  expect(f.onLoginRequested).toHaveBeenCalledWith(null)
  expect(f.result.current.dialogProps.settings?.open).toBe(false)
  expect(f.result.current.dialogProps.notice).toContain(confirmed ? '削除しました' : '再ログイン')
})

it('does not propagate a stale profile save following a session switch', () => {
  const f = setup()
  const settings = required(f.result.current.dialogProps.settings)
  const profile = { id: 'me', nickname: '更新' }
  settings.onSaved(profile)
  f.session.isCurrentSession.mockReturnValue(false)
  settings.onSaved({ ...profile, nickname: '古い値' })
  expect(f.session.updateProfile).toHaveBeenCalledExactlyOnceWith(profile)
  expect(f.onProfileChanged).toHaveBeenCalledExactlyOnceWith(profile)
})

it('blocks concurrent logout and permits retry after a failed sign-out', async () => {
  const f = setup()
  const pending = Promise.withResolvers<{ error: Error | null }>()
  f.session.signOut.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ error: null })
  let first: Promise<boolean | undefined> | undefined
  act(() => { first = f.result.current.headerProps.onSignOut() })
  expect(f.result.current.headerProps.signingOut).toBe(true)
  await f.result.current.headerProps.onSignOut()
  expect(f.session.signOut).toHaveBeenCalledOnce()
  await act(async () => {
    pending.resolve({ error: new Error('接続失敗') })
    await first
  })
  expect(f.onError).toHaveBeenLastCalledWith('接続失敗')
  expect(f.result.current.headerProps.signingOut).toBe(false)
  await act(async () => { expect(await f.result.current.headerProps.onSignOut()).toBe(true) })
  expect(f.onLoginRequested).toHaveBeenCalledWith(null)
})

it('retries a failed profile load without asking a signed-in user to sign in again', () => {
  const { session, wrapper } = sessionFixture('student', 'error')
  const handlers = { onLoginRequested: vi.fn(), onProfileChanged: vi.fn(), onAccountDeleted: vi.fn(), onError: vi.fn() }
  const { result } = renderHook(() => useAccountDialogs(handlers), { wrapper })
  act(() => result.current.openLogin())
  expect(session.reloadProfile).toHaveBeenCalledOnce()
  expect(result.current.dialogProps.login.open).toBe(false)
})

it('unlocks logout and reports a safe message for a non-Error rejection', async () => {
  const f = setup()
  f.session.signOut.mockRejectedValueOnce('private transport detail')
  await act(async () => { await f.result.current.headerProps.onSignOut() })
  expect(f.onError).toHaveBeenLastCalledWith('ログアウトに失敗しました。')
  expect(f.result.current.headerProps.signingOut).toBe(false)
  expect(f.onLoginRequested).not.toHaveBeenCalled()
})

it('leaves a signed-in profile intact when a delayed login action arrives', () => {
  const f = setup()
  act(() => f.result.current.openLogin())
  expect(f.result.current.dialogProps.login.open).toBe(false)
  expect(f.session.reloadProfile).not.toHaveBeenCalled()
  expect(f.session.clearAccount).not.toHaveBeenCalled()
})

it('restores login focus to the header when an SVG held focus instead of an HTML control', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('tabindex', '0')
  const button = document.createElement('button')
  button.className = 'auth-button'
  document.body.append(svg, button)
  try {
    const guest = setup(null)
    svg.focus()
    expect(document.activeElement).toBe(svg)
    act(() => guest.result.current.openLogin())
    const login = guest.result.current.dialogProps.login
    expect(login.returnFocusRef.current).toBeNull()
    act(() => login.onClose())
    login.onAfterClose()
    expect(document.activeElement).toBe(button)

    const member = setup()
    svg.focus()
    act(() => member.result.current.openRequest({ id: 'req' }))
    expect(required(member.result.current.dialogProps.settings).returnFocusRef.current).toBeNull()
  } finally {
    svg.remove()
    button.remove()
  }
})

it('discards stale account deletion and sign-out errors after switching sessions', async () => {
  const f = setup()
  const settings = required(f.result.current.dialogProps.settings)
  const pending = Promise.withResolvers<{ error: Error }>()
  f.session.signOut.mockReturnValueOnce(pending.promise)
  act(() => { void f.result.current.headerProps.onSignOut() })
  f.session.isCurrentSession.mockReturnValue(false)
  act(() => settings.onDeleted())
  await act(async () => pending.resolve({ error: new Error('古いエラー') }))
  expect(f.session.clearAccount).not.toHaveBeenCalled()
  expect(f.onAccountDeleted).not.toHaveBeenCalled()
  expect(f.onError).toHaveBeenCalledExactlyOnceWith('')
  expect(f.result.current.dialogProps.notice).toBe('')
})

it('does not let a previous logout cancel or unlock the current account’s sign-out', async () => {
  const { wrapper, session } = sessionFixture('one')
  const handlers = { onLoginRequested: vi.fn(), onProfileChanged: vi.fn(), onAccountDeleted: vi.fn(), onError: vi.fn() }
  const first = Promise.withResolvers<{ error: null }>()
  const second = Promise.withResolvers<{ error: null }>()
  session.signOut.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
  const hook = renderHook(() => useAccountDialogs(handlers), { wrapper })
  act(() => { void hook.result.current.headerProps.onSignOut() })
  session.authState = { ...session.authState, scope: { userId: 'two' } }
  session.isCurrentSession.mockReturnValueOnce(false)
  hook.rerender()
  expect(hook.result.current.headerProps.signingOut).toBe(false)
  act(() => { void hook.result.current.headerProps.onSignOut() })
  await act(async () => first.resolve({ error: null }))
  expect(handlers.onLoginRequested).not.toHaveBeenCalled()
  expect(hook.result.current.headerProps.signingOut).toBe(true)
  await act(async () => second.resolve({ error: null }))
  expect(handlers.onLoginRequested).toHaveBeenCalledExactlyOnceWith(null)
  expect(hook.result.current.headerProps.signingOut).toBe(false)
})
