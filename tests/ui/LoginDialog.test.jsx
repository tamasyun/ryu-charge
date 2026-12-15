// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  signInWithOtp: vi.fn(), verifyOtp: vi.fn(), setKeepSignedIn: vi.fn(),
  signInWithPasskey: vi.fn(), registerPasskey: vi.fn(), signOut: vi.fn(), rpc: vi.fn(), from: vi.fn(),
}))
const captcha = vi.hoisted(() => ({ props: null, reset: vi.fn(), expired: false }))

vi.mock('../../src/services/roomAccess', () => ({ fetchAcademicUnits: async () => [
  { id: 'science', name: '理学部', parent_id: null },
  { id: 'dept', name: '学科', parent_id: 'science' },
] }))
vi.mock('../../src/lib/supabase', () => ({
  supabase: { auth, rpc: auth.rpc, from: auth.from }, setKeepSignedIn: auth.setKeepSignedIn,
}))
vi.mock('@marsidev/react-turnstile', async () => {
  const { useImperativeHandle } = await import('react')
  return {
    Turnstile: function MockTurnstile({ ref, ...props }) {
      captcha.props = props
      useImperativeHandle(ref, () => ({ reset: captcha.reset, isExpired: () => captcha.expired }))
      return <div data-testid="turnstile" />
    },
  }
})

let LoginDialog
const email = 'student@ie.u-ryukyu.ac.jp'

beforeEach(async () => {
  vi.resetModules()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'public-site-key')
  vi.clearAllMocks()
  auth.signInWithOtp.mockResolvedValue({ error: null })
  auth.verifyOtp.mockResolvedValue({ error: null })
  auth.signInWithPasskey.mockResolvedValue({ data: { user: { id: 'user-1', email } }, error: null })
  auth.registerPasskey.mockResolvedValue({ data: { id: 'key-1' }, error: null })
  auth.rpc.mockResolvedValue({ data: false, error: null })
  auth.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'user-1', nickname: 'りゅう', faculty_id: 'science' }, error: null }) }) }) })
  captcha.expired = false
  captcha.props = null
  // Node側のWeb Storageではなく、ブラウザーの保存領域を模擬する。
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() })
  ;({ default: LoginDialog } = await import('../../src/components/auth/LoginDialog.jsx'))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function openDialog(initialMode = 'login') {
  const onClose = vi.fn()
  const props = { open: true, initialMode, onClose, onAfterClose: vi.fn(), returnFocusRef: { current: null }, onPasskeyNotice: vi.fn() }
  const view = render(<LoginDialog {...props} />)
  fireEvent.change(screen.getByLabelText('大学のメールアドレス'), { target: { value: email } })
  if (initialMode === 'signup') {
    fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: '　りゅう　' } })
  }
  return { ...view, onClose, props }
}

async function openForSend(mode) {
  const view = openDialog(mode)
  if (mode === 'signup') {
    await screen.findByRole('option', { name: '理学部' })
    fireEvent.change(screen.getByLabelText('所属学部'), { target: { value: 'science' } })
  }
  return view
}

function solve(token = 'first-token') {
  act(() => captcha.props.onSuccess(token))
}

async function send() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '認証コードを送信' })))
}

async function finishCooldown() {
  // 既存の60秒の再送信待ちを実時間を待たずに経過させる。
  for (let second = 0; second < 60; second++) {
    await act(async () => vi.advanceTimersByTime(1000))
  }
}

describe('Turnstile-protected email OTP', () => {
  it('keeps the healthy challenge free of extra instructions and retry buttons', () => {
    openDialog()
    expect(screen.queryByRole('button', { name: '再試行' })).toBeNull()
    expect(screen.queryByText('認証コードの送信・再送信にはセキュリティ確認が必要です。')).toBeNull()
  })

  it('fits the challenge to its container and invalidates tokens when the widget is recreated', () => {
    let resize
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback) { resize = callback }
      observe() {}
      disconnect() {}
    })
    openDialog()
    act(() => resize([{ contentRect: { width: 308 } }]))
    expect(captcha.props.options.size).toBe('flexible')
    solve('wide-token')
    act(() => resize([{ contentRect: { width: 238 } }]))
    expect(captcha.props.options.size).toBe('compact')
    act(() => captcha.props.onWidgetLoad('new-widget'))
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(true)
    solve('narrow-token')
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(false)
  })

  it.each(['login', 'signup'])('%s requires a solved CAPTCHA and sends its token', async mode => {
    await openForSend(mode)
    const button = screen.getByRole('button', { name: '認証コードを送信' })
    expect(button.disabled).toBe(true)
    // ボタンのdisabledだけに依存せず、Enter等のフォーム送信も防ぐ。
    await act(async () => fireEvent.submit(button.closest('form')))
    expect(auth.signInWithOtp).not.toHaveBeenCalled()
    expect(captcha.props.siteKey).toBe('public-site-key')
    solve()
    expect(button.disabled).toBe(false)
    await send()
    expect(auth.signInWithOtp).toHaveBeenCalledExactlyOnceWith({
      email,
      options: {
        shouldCreateUser: mode === 'signup',
        ...(mode === 'signup' ? { data: { nickname: 'りゅう', faculty_id: 'science' } } : {}),
        captchaToken: 'first-token',
      },
    })
    expect(captcha.reset).toHaveBeenCalled()
    expect(screen.getByLabelText('認証コード')).toBeTruthy()
    expect(screen.queryByTestId('turnstile')).toBeNull()
  })

  it.each(['onExpire', 'onError', 'onTimeout', 'onUnsupported'])('%s invalidates the token and allows a fresh challenge', async callback => {
    openDialog()
    solve('old-token')
    act(() => captcha.props[callback]())
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(true)
    expect(captcha.props.options).toMatchObject({ retry: 'auto', refreshExpired: 'auto', refreshTimeout: 'auto' })
    if (callback === 'onUnsupported') {
      expect(screen.getByRole('alert').textContent).toContain('このブラウザーでは')
    } else {
      expect(screen.queryByRole('alert')).toBeNull()
    }
    expect(screen.queryByRole('button', { name: '再試行' })).toBeNull()
    solve('new-token')
    expect(screen.queryByRole('alert')).toBeNull()
    await send()
    expect(auth.signInWithOtp.mock.calls[0][0].options.captchaToken).toBe('new-token')
  })

  it('checks expiry again at submission even before the expiry callback arrives', async () => {
    openDialog()
    solve()
    captcha.expired = true
    await send()
    expect(auth.signInWithOtp).not.toHaveBeenCalled()
    expect(captcha.reset).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(true)
  })

  it('explains script loading failure and blocks sending', () => {
    openDialog()
    solve()
    act(() => captcha.props.scriptOptions.onError())
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('ページを再読み込み')
    expect(screen.queryByRole('button', { name: '再試行' })).toBeNull()
  })

  it.each([
    { code: 'captcha_failed', status: 400 },
    { code: 'over_email_send_rate_limit', status: 429 },
    new Error('network failure'),
  ])('discards consumed tokens on send failure (%j) without a fallback request', async error => {
    openDialog()
    auth.signInWithOtp.mockResolvedValueOnce({ error })
    solve('rejected-token')
    await send()
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(captcha.reset).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(true)
    solve('retry-token')
    await send()
    expect(auth.signInWithOtp.mock.calls[1][0].options.captchaToken).toBe('retry-token')
  })

  it.each(['login', 'signup'])('%s resends using a new token, with the same nickname and cooldown', async mode => {
    await openForSend(mode)
    solve('first-token')
    vi.useFakeTimers()
    await send()
    expect(screen.getByRole('button', { name: '再送信まで 60秒' }).disabled).toBe(true)
    await finishCooldown()
    const resend = screen.getByRole('button', { name: '認証コードを再送信' })
    expect(resend.disabled).toBe(false)
    expect(screen.queryByTestId('turnstile')).toBeNull()
    await act(async () => fireEvent.click(resend))
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('turnstile')).toBeTruthy()
    expect(resend.disabled).toBe(true)
    auth.signInWithOtp.mockResolvedValueOnce({ error: { code: 'captcha_failed' } })
    await act(async () => captcha.props.onSuccess('second-token'))
    expect(resend.disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('セキュリティ確認に失敗')
    solve('third-token')
    // 自動更新ではAPIを再試行せず、失敗後は再度ボタンを押すまで待つ。
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(2)
    expect(resend.disabled).toBe(false)
    await act(async () => fireEvent.click(resend))
    const requests = auth.signInWithOtp.mock.calls.map(([request]) => request)
    expect(requests.map(request => request.options.captchaToken)).toEqual(['first-token', 'second-token', 'third-token'])
    for (const request of requests) {
      expect(request.options.shouldCreateUser).toBe(mode === 'signup')
      if (mode === 'signup') expect(request.options.data).toEqual({ nickname: 'りゅう', faculty_id: 'science' })
    }
    expect(screen.getByRole('button', { name: '再送信まで 60秒' }).disabled).toBe(true)
    expect(screen.queryByTestId('turnstile')).toBeNull()
    expect(screen.getByText('認証コードを再送信しました。')).toBeTruthy()
  })

  it('does not resend if a pending CAPTCHA completes during OTP verification', async () => {
    openDialog()
    solve()
    vi.useFakeTimers()
    await send()
    await finishCooldown()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '認証コードを再送信' })))
    const lateSuccess = captcha.props.onSuccess
    let finishVerification
    auth.verifyOtp.mockImplementationOnce(() => new Promise(resolve => { finishVerification = resolve }))
    fireEvent.change(screen.getByLabelText('認証コード'), { target: { value: '12345678' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'ログイン', exact: true })))
    expect(screen.queryByTestId('turnstile')).toBeNull()
    await act(async () => lateSuccess('late-token'))
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(1)
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1)
    await act(async () => finishVerification({ error: null }))
  })

  it.each([true, false])('verifies exactly eight digits without CAPTCHA and preserves keepSignedIn=%s', async keepSignedIn => {
    const { onClose } = openDialog()
    solve()
    await send()
    expect(screen.queryByTestId('turnstile')).toBeNull()
    const code = screen.getByLabelText('認証コード')
    fireEvent.change(code, { target: { value: '123456' } })
    const login = screen.getByRole('button', { name: 'ログイン' })
    expect(login.disabled).toBe(true)
    await act(async () => fireEvent.submit(login.closest('form')))
    expect(auth.verifyOtp).not.toHaveBeenCalled()
    fireEvent.change(code, { target: { value: '12345678' } })
    if (!keepSignedIn) fireEvent.click(screen.getByLabelText('ログイン状態を保持する'))
    await act(async () => fireEvent.click(login))
    expect(auth.verifyOtp).toHaveBeenCalledExactlyOnceWith({ email, token: '12345678', type: 'email' })
    expect(auth.setKeepSignedIn).toHaveBeenCalledWith(keepSignedIn)
    expect(onClose).toHaveBeenCalled()
  })

  it('does not retain a solved token after closing and reopening the dialog', async () => {
    const view = openDialog()
    solve('old-dialog-token')
    view.rerender(<LoginDialog {...view.props} open={false} />)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    view.rerender(<LoginDialog {...view.props} />)
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(true)
    expect(auth.signInWithOtp).not.toHaveBeenCalled()
  })
})

describe('without a Site Key', () => {
  beforeEach(async () => {
    vi.resetModules()
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '  ')
    ;({ default: LoginDialog } = await import('../../src/components/auth/LoginDialog.jsx'))
  })

  it.each(['login', 'signup'])('preserves %s and resend when server-side CAPTCHA is disabled', async mode => {
    await openForSend(mode)
    expect(screen.queryByTestId('turnstile')).toBeNull()
    vi.useFakeTimers()
    await send()
    await finishCooldown()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '認証コードを再送信' })))
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(2)
    for (const [request] of auth.signInWithOtp.mock.calls) {
      expect(request.options).toEqual({
        shouldCreateUser: mode === 'signup',
        ...(mode === 'signup' ? { data: { nickname: 'りゅう', faculty_id: 'science' } } : {}),
      })
    }
  })

  it('shows a configuration error if the server already requires CAPTCHA', async () => {
    openDialog()
    auth.signInWithOtp.mockResolvedValueOnce({ error: { code: 'captcha_failed' } })
    await send()
    expect(screen.getByRole('alert').textContent).toContain('設定に問題')
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(1)
    expect(auth.signInWithOtp.mock.calls[0][0].options).toEqual({ shouldCreateUser: false })
  })
})

describe('passkey login and direct signup enrollment', () => {
  function enableWebAuthn() {
    vi.stubGlobal('PublicKeyCredential', class {})
    vi.stubGlobal('isSecureContext', true)
    Object.defineProperty(window.navigator, 'credentials', { configurable: true, value: { create() {}, get() {} } })
  }

  it('requires CAPTCHA for passkey login and always persists its session without a checkbox', async () => {
    enableWebAuthn()
    const view = openDialog()
    const button = screen.getByRole('button', { name: 'パスキーでログイン' })
    expect(button.disabled).toBe(true)
    solve('passkey-captcha')
    expect(screen.queryByLabelText('ログイン状態を保持する')).toBeNull()
    await act(async () => fireEvent.click(button))
    expect(auth.signInWithPasskey).toHaveBeenCalledExactlyOnceWith({ options: { captchaToken: 'passkey-captcha' } })
    expect(auth.setKeepSignedIn).toHaveBeenCalledWith(true)
    expect(captcha.reset).toHaveBeenCalledTimes(1)
    expect(view.onClose).toHaveBeenCalled()
    expect(auth.registerPasskey).not.toHaveBeenCalled()
  })

  it('cancelling passkey login permits a fresh attempt or email OTP', async () => {
    enableWebAuthn()
    openDialog()
    auth.signInWithPasskey.mockResolvedValueOnce({ error: { name: 'NotAllowedError' } })
    solve()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'パスキーでログイン' })))
    expect(screen.getByRole('alert').textContent).toContain('キャンセル')
    expect(auth.signOut).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '認証コードを送信' }).disabled).toBe(true)
    solve('fresh-email-token')
    await send()
    expect(screen.getByLabelText('認証コード')).toBeTruthy()
  })

  it.each([false, true])('first signup invokes registerPasskey directly; cancellation=%s preserves sign-in', async cancelled => {
    const view = await openForSend('signup')
    auth.verifyOtp.mockResolvedValueOnce({ data: { user: { id: 'user-1', email } }, error: null })
    auth.rpc.mockResolvedValueOnce({ data: true, error: null })
    if (cancelled) auth.registerPasskey.mockResolvedValueOnce({ error: { name: 'NotAllowedError', message: 'Safari user gesture required' } })
    solve()
    await send()
    fireEvent.change(screen.getByLabelText('認証コード'), { target: { value: '12345678' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '認証して登録' })))
    expect(auth.rpc).toHaveBeenCalledExactlyOnceWith('claim_initial_passkey_enrollment')
    expect(auth.registerPasskey).toHaveBeenCalledTimes(1)
    expect(auth.verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(auth.from.mock.invocationCallOrder[0])
    expect(auth.from.mock.invocationCallOrder[0]).toBeLessThan(auth.registerPasskey.mock.invocationCallOrder[0])
    expect(view.onClose).toHaveBeenCalled()
    expect(auth.signOut).not.toHaveBeenCalled()
    if (cancelled) expect(view.props.onPasskeyNotice).toHaveBeenCalledWith(expect.stringContaining('ログインは完了'))
    expect(screen.queryByText('パスキーを登録しますか？')).toBeNull()
  })

  it('existing signup without an enrollment claim does not automatically register a passkey', async () => {
    await openForSend('signup')
    auth.verifyOtp.mockResolvedValueOnce({ data: { user: { id: 'user-1', email } }, error: null })
    solve()
    await send()
    fireEvent.change(screen.getByLabelText('認証コード'), { target: { value: '12345678' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '認証して登録' })))
    expect(auth.registerPasskey).not.toHaveBeenCalled()
  })
})

it('requires an explicit faculty choice and explains publication before sending a code', async () => {
  openDialog('signup')
  await screen.findByRole('option', { name: '理学部' })
  expect(screen.queryByRole('option', { name: '学科' })).toBeNull()
  expect(screen.getByText(/ニックネームの横に公開/)).toBeTruthy()
  solve()
  const button = screen.getByRole('button', { name: '認証コードを送信' })
  expect(button.disabled).toBe(true)
  await act(async () => fireEvent.submit(button.closest('form')))
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('所属学部')
})
