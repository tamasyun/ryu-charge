// @vitest-environment jsdom
import { required } from '../../../../tests/support/required.mts'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ signInWithOtp: vi.fn(), verifyOtp: vi.fn(), registerPasskey: vi.fn(), signInWithPasskey: vi.fn(), from: vi.fn() }))
vi.mock('../../room-access/roomAccess', () => ({ fetchAcademicUnits: async () => [
  { id: 'science', name: '理学部', parent_id: null },
] }))
vi.mock('../../../data/supabase', () => ({ supabase: { auth, from: auth.from }, setKeepSignedIn: vi.fn() }))
vi.mock('../SecurityChallenge', () => ({ default: () => <p>通常アカウントのCAPTCHA</p> }))

let LoginDialog: typeof import('../LoginDialog').default
let demoAccount: typeof import('../../../data/demo/account').demoAccount
function storage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) }
}

beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'normal-captcha')
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('sessionStorage', storage())
  ;({ default: LoginDialog } = await import('../LoginDialog.tsx'))
  ;({ demoAccount } = await import('../../../data/demo/account.ts'))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('reserved login bypasses email and CAPTCHA, creates a local profile and explains scope once in a popup', async () => {
  const onClose = vi.fn()
  render(<LoginDialog open initialMode="login" onClose={onClose} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  fireEvent.change(screen.getByLabelText<HTMLInputElement>('大学のメールアドレス'), { target: { value: 'demo@example.com' } })
  expect(screen.queryByText('通常アカウントのCAPTCHA')).toBeNull()
  expect(screen.queryByRole('checkbox', { name: 'メールアドレスを記憶する' })).toBeNull()
  expect(screen.queryByRole<HTMLButtonElement>('button', { name: 'パスキーでログイン' })).toBeNull()
  const form = screen.getByLabelText<HTMLInputElement>('大学のメールアドレス').closest('form')
  await act(async () => fireEvent.submit(required(form)))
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
  const { default: LoginWithoutCaptcha } = await import('../LoginDialog.tsx')
  auth.signInWithPasskey.mockResolvedValue({ data: { user: { email: 'student@ie.u-ryukyu.ac.jp' } }, error: null })
  const onClose = vi.fn()
  render(<LoginWithoutCaptcha open initialMode="login" onClose={onClose} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  expect(screen.getByLabelText<HTMLInputElement>('大学のメールアドレス').value).toBe('')
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーでログイン' })
  expect(button.disabled).toBe(false)
  await act(async () => fireEvent.click(button))
  expect(auth.signInWithPasskey).toHaveBeenCalledTimes(1)
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(demoAccount.isActive()).toBe(false)
})

it('a demo login leaves an existing university address available for the next login', async () => {
  const key = 'ryu-charge:remembered-email'
  localStorage.setItem(key, 'student@ie.u-ryukyu.ac.jp')
  render(<LoginDialog open initialMode="login" onClose={() => {}} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  const input = screen.getByLabelText<HTMLInputElement>('大学のメールアドレス')
  expect(input.value).toBe('student@ie.u-ryukyu.ac.jp')
  fireEvent.change(input, { target: { value: 'demo@example.com' } })
  await act(async () => fireEvent.submit(required(input.closest('form'))))
  expect(localStorage.getItem(key)).toBe('student@ie.u-ryukyu.ac.jp')
})

it('the reserved email cannot accidentally create a production signup', async () => {
  render(<LoginDialog open initialMode="signup" onClose={() => {}} onAfterClose={() => {}} returnFocusRef={{ current: null }} />)
  fireEvent.change(screen.getByLabelText<HTMLInputElement>('大学のメールアドレス'), { target: { value: 'demo@example.com' } })
  fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: '試用' } })
  await act(async () => fireEvent.submit(required(screen.getByLabelText<HTMLInputElement>('大学のメールアドレス').closest('form'))))
  expect(screen.getByRole('alert').textContent).toContain('このアドレスはデモ用')
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
  expect(demoAccount.isActive()).toBe(false)
})

it('keeps login open if the tab cannot persist demo data and never requests email', async () => {
  vi.stubGlobal('sessionStorage', { ...storage(), setItem() { throw new DOMException('quota') } })
  const close = vi.fn()
  render(<LoginDialog open initialMode="login" onClose={close} onAfterClose={vi.fn()} returnFocusRef={{ current: null }} />)
  const input = screen.getByLabelText<HTMLInputElement>('大学のメールアドレス')
  fireEvent.change(input, { target: { value: 'demo@example.com' } })
  await act(async () => fireEvent.submit(required(input.form)))
  expect(screen.getByRole('alert').textContent).toContain('保存できません')
  expect(close).not.toHaveBeenCalled()
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
  expect(demoAccount.getUser()).toBeNull()
})
