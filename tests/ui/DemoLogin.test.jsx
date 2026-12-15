// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ signInWithOtp: vi.fn(), verifyOtp: vi.fn(), registerPasskey: vi.fn(), signInWithPasskey: vi.fn(), from: vi.fn() }))
vi.mock('../../src/services/roomAccess', () => ({ fetchAcademicUnits: async () => [
  { id: 'science', name: '理学部', parent_id: null },
] }))
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth, from: auth.from }, setKeepSignedIn: vi.fn() }))
vi.mock('../../src/components/auth/SecurityChallenge', () => ({ default: () => <p>通常アカウントのCAPTCHA</p> }))

let LoginDialog, demoAccount
function storage() {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
}

beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'normal-captcha')
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('sessionStorage', storage())
  ;({ default: LoginDialog } = await import('../../src/components/auth/LoginDialog.jsx'))
  ;({ demoAccount } = await import('../../src/demo/account.js'))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('reserved login bypasses email and CAPTCHA, creates a local profile and explains scope once in a popup', async () => {
  const onClose = vi.fn()
  render(<LoginDialog open onClose={onClose} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  fireEvent.change(screen.getByLabelText('大学のメールアドレス'), { target: { value: 'demo@example.com' } })
  expect(screen.queryByText('通常アカウントのCAPTCHA')).toBeNull()
  expect(screen.queryByRole('checkbox', { name: 'メールアドレスを記憶する' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'パスキーでログイン' })).toBeNull()
  const form = screen.getByLabelText('大学のメールアドレス').closest('form')
  await act(async () => fireEvent.submit(form))
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
  expect(auth.from).not.toHaveBeenCalled()
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(screen.getAllByRole('dialog', { name: 'デモアカウントのご案内' })).toHaveLength(1)
  expect(screen.getByRole('dialog', { name: 'デモアカウントのご案内' }).textContent).toContain('このタブだけ')
  expect(demoAccount.profile().nickname).toBe('デモアカウント')
  expect(auth.registerPasskey).not.toHaveBeenCalled()
  expect(auth.signInWithPasskey).not.toHaveBeenCalled()
  expect(localStorage.getItem('ryu-charge:remembered-email')).toBeNull()
})

it('the previously remembered demo address is ignored and a blank-email passkey uses real auth', async () => {
  localStorage.setItem('ryu-charge:remembered-email', 'demo@example.com')
  localStorage.setItem('ryu-charge:last-account-kind', 'demo')
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
  vi.stubGlobal('PublicKeyCredential', class {})
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('navigator', Object.create(navigator, { credentials: { value: { create() {}, get() {} } } }))
  vi.resetModules()
  const { default: LoginWithoutCaptcha } = await import('../../src/components/auth/LoginDialog.jsx')
  auth.signInWithPasskey.mockResolvedValue({ data: { user: { email: 'student@ie.u-ryukyu.ac.jp' } }, error: null })
  const onClose = vi.fn()
  render(<LoginWithoutCaptcha open onClose={onClose} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  expect(screen.getByLabelText('大学のメールアドレス').value).toBe('')
  const button = screen.getByRole('button', { name: 'パスキーでログイン', exact: true })
  expect(button.disabled).toBe(false)
  await act(async () => fireEvent.click(button))
  expect(auth.signInWithPasskey).toHaveBeenCalledTimes(1)
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(demoAccount.isActive()).toBe(false)
})

it('a demo login leaves an existing university address available for the next login', async () => {
  const key = 'ryu-charge:remembered-email'
  localStorage.setItem(key, 'student@ie.u-ryukyu.ac.jp')
  render(<LoginDialog open onClose={() => {}} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  const input = screen.getByLabelText('大学のメールアドレス')
  expect(input.value).toBe('student@ie.u-ryukyu.ac.jp')
  fireEvent.change(input, { target: { value: 'demo@example.com' } })
  await act(async () => fireEvent.submit(input.closest('form')))
  expect(localStorage.getItem(key)).toBe('student@ie.u-ryukyu.ac.jp')
})

it('the reserved email cannot accidentally create a production signup', async () => {
  render(<LoginDialog open initialMode="signup" onClose={() => {}} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  fireEvent.change(screen.getByLabelText('大学のメールアドレス'), { target: { value: 'demo@example.com' } })
  fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: '試用' } })
  await act(async () => fireEvent.submit(screen.getByLabelText('大学のメールアドレス').closest('form')))
  expect(screen.getByRole('alert').textContent).toContain('このアドレスはデモ用')
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
  expect(demoAccount.isActive()).toBe(false)
})
