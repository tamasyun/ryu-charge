// @vitest-environment jsdom
import { required } from '../../../../tests/support/required.mts'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  signInWithOtp: vi.fn(), verifyOtp: vi.fn(), setKeepSignedIn: vi.fn(),
  signInWithPasskey: vi.fn(), registerPasskey: vi.fn(), signOut: vi.fn(), rpc: vi.fn(), from: vi.fn(),
}))
const captcha = vi.hoisted(() => ({ props: emptyCaptcha(), reset: vi.fn(), expired: false }))

vi.mock('../../room-access/roomAccess', () => ({ fetchAcademicUnits: async () => [
  { id: 'science', name: '理学部', parent_id: null },
  { id: 'dept', name: '学科', parent_id: 'science' },
] }))
vi.mock('../../../data/supabase', () => ({
  supabase: { auth, rpc: auth.rpc, from: auth.from }, setKeepSignedIn: auth.setKeepSignedIn,
}))
vi.mock('@marsidev/react-turnstile', async () => {
  const { useImperativeHandle } = await import('react')
  return {
    Turnstile: function MockTurnstile({ ref, ...props }: CaptchaProps & { ref: React.Ref<{ reset(): void }> }) {
      captcha.props = props
      useImperativeHandle(ref, () => ({ reset: captcha.reset, isExpired: () => captcha.expired }))
      return <div data-testid="turnstile" />
    },
  }
})

let LoginDialog: typeof import('../LoginDialog').default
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
  ;({ default: LoginDialog } = await import('../LoginDialog.tsx'))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function openDialog(initialMode: 'login' | 'signup' = 'login') {
  const onClose = vi.fn()
  const props = { open: true, initialMode, onClose, onAfterClose: vi.fn(), returnFocusRef: { current: null }, onPasskeyNotice: vi.fn() }
  const view = render(<LoginDialog {...props} />)
  fireEvent.change(screen.getByLabelText<HTMLInputElement>('大学のメールアドレス'), { target: { value: email } })
  if (initialMode === 'signup') {
    fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: '　りゅう　' } })
  }
  return { ...view, onClose, props }
}

async function openForSend(mode: 'login' | 'signup') {
  const view = openDialog(mode)
  if (mode === 'signup') {
    await screen.findByRole('option', { name: '理学部' })
    fireEvent.change(screen.getByLabelText('所属学部'), { target: { value: 'science' } })
  }
  return view
}

function solve(token = 'first-token') {
  act(() => required(captcha.props).onSuccess(token))
}

async function send() {
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' })))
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
    expect(screen.queryByRole<HTMLButtonElement>('button', { name: '再試行' })).toBeNull()
    expect(screen.queryByText('認証コードの送信・再送信にはセキュリティ確認が必要です。')).toBeNull()
  })

  it('fits the challenge to its container and invalidates tokens when the widget is recreated', () => {
    type Resize = (entries: {contentRect: {width: number}}[]) => void
    let resize: Resize
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: Resize) { resize = callback }
      observe() {}
      disconnect() {}
    })
    openDialog()
    act(() => resize([{ contentRect: { width: 308 } }]))
    expect(required(captcha.props).options.size).toBe('flexible')
    solve('wide-token')
    act(() => resize([{ contentRect: { width: 238 } }]))
    expect(required(captcha.props).options.size).toBe('compact')
    act(() => required(captcha.props).onWidgetLoad('new-widget'))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(true)
    solve('narrow-token')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(false)
  })

  it.each(['login', 'signup'] as const)('%s requires a solved CAPTCHA and sends its token', async mode => {
    await openForSend(mode)
    const button = screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' })
    expect(button.disabled).toBe(true)
    // ボタンのdisabledだけに依存せず、Enter等のフォーム送信も防ぐ。
    await act(async () => fireEvent.submit(required(button.closest('form'))))
    expect(auth.signInWithOtp).not.toHaveBeenCalled()
    expect(required(captcha.props).siteKey).toBe('public-site-key')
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

  it.each(['onExpire', 'onError', 'onTimeout', 'onUnsupported'] as const)('%s invalidates the token and allows a fresh challenge', async callback => {
    openDialog()
    solve('old-token')
    act(() => required(captcha.props)[callback]())
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(true)
    expect(required(captcha.props).options).toMatchObject({ retry: 'auto', refreshExpired: 'auto', refreshTimeout: 'auto' })
    if (callback === 'onUnsupported') {
      expect(screen.getByRole('alert').textContent).toContain('このブラウザーでは')
    } else {
      expect(screen.queryByRole('alert')).toBeNull()
    }
    expect(screen.queryByRole<HTMLButtonElement>('button', { name: '再試行' })).toBeNull()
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
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(true)
  })

  it('explains script loading failure and blocks sending', () => {
    openDialog()
    solve()
    act(() => required(captcha.props).scriptOptions.onError())
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('ページを再読み込み')
    expect(screen.queryByRole<HTMLButtonElement>('button', { name: '再試行' })).toBeNull()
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
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(true)
    solve('retry-token')
    await send()
    expect(auth.signInWithOtp.mock.calls[1][0].options.captchaToken).toBe('retry-token')
  })

  it.each(['login', 'signup'] as const)('%s resends using a new token, with the same nickname and cooldown', async mode => {
    await openForSend(mode)
    solve('first-token')
    vi.useFakeTimers()
    await send()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '再送信まで 60秒' }).disabled).toBe(true)
    await finishCooldown()
    const resend = screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを再送信' })
    expect(resend.disabled).toBe(false)
    expect(screen.queryByTestId('turnstile')).toBeNull()
    await act(async () => fireEvent.click(resend))
    expect(auth.signInWithOtp).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('turnstile')).toBeTruthy()
    expect(resend.disabled).toBe(true)
    auth.signInWithOtp.mockResolvedValueOnce({ error: { code: 'captcha_failed' } })
    await act(async () => required(captcha.props).onSuccess('second-token'))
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
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '再送信まで 60秒' }).disabled).toBe(true)
    expect(screen.queryByTestId('turnstile')).toBeNull()
    expect(screen.getByText('認証コードを再送信しました。')).toBeTruthy()
  })

  it('renews an expired retry token before resending and never reuses the rejected one', async () => {
    openDialog()
    solve()
    vi.useFakeTimers()
    await send()
    await finishCooldown()
    const resend = screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを再送信' })
    fireEvent.click(resend)
    auth.signInWithOtp.mockResolvedValueOnce({ error: { status: 429 } })
    await act(async () => required(captcha.props).onSuccess('rejected'))
    expect(screen.getByRole('alert').textContent).toContain('短時間')
    solve('expired')
    captcha.expired = true
    captcha.reset.mockClear()
    fireEvent.click(resend)
    expect(captcha.reset).toHaveBeenCalledOnce()
    expect(resend.disabled).toBe(true)
    captcha.expired = false
    await act(async () => required(captcha.props).onSuccess('fresh'))
    expect(auth.signInWithOtp.mock.calls.map(([input]) => input.options.captchaToken))
      .toEqual(['first-token', 'rejected', 'fresh'])
    expect(screen.getByRole('status').textContent).toContain('再送信しました')
  })

  it('does not resend if a pending CAPTCHA completes during OTP verification', async () => {
    openDialog()
    solve()
    vi.useFakeTimers()
    await send()
    await finishCooldown()
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを再送信' })))
    const lateSuccess = required(captcha.props).onSuccess
    let finishVerification: (result: {error: null}) => void
    auth.verifyOtp.mockImplementationOnce(() => new Promise(resolve => { finishVerification = resolve }))
    fireEvent.change(screen.getByLabelText('認証コード'), { target: { value: '12345678' } })
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'ログイン' })))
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
    const login = screen.getByRole<HTMLButtonElement>('button', { name: 'ログイン' })
    expect(login.disabled).toBe(true)
    await act(async () => fireEvent.submit(required(login.closest('form'))))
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
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(true)
    expect(auth.signInWithOtp).not.toHaveBeenCalled()
  })
})

describe('without a Site Key', () => {
  beforeEach(async () => {
    vi.resetModules()
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '  ')
    ;({ default: LoginDialog } = await import('../LoginDialog.tsx'))
  })

  it.each(['login', 'signup'] as const)('preserves %s and resend when server-side CAPTCHA is disabled', async mode => {
    await openForSend(mode)
    expect(screen.queryByTestId('turnstile')).toBeNull()
    vi.useFakeTimers()
    await send()
    await finishCooldown()
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを再送信' })))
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

  it('blocks passkey login if the challenge expired before the expiry callback', async () => {
    enableWebAuthn()
    openDialog()
    solve()
    captcha.expired = true
    fireEvent.click(screen.getByRole('button', { name: 'パスキーでログイン' }))
    expect(auth.signInWithPasskey).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('セキュリティ確認を完了')
    expect(captcha.reset).toHaveBeenCalled()
  })

  it('asks for a fresh challenge after the passkey service rejects a CAPTCHA', async () => {
    enableWebAuthn()
    auth.signInWithPasskey.mockResolvedValueOnce({ error: { code: 'captcha_failed' } })
    const { onClose } = openDialog()
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーでログイン' })
    solve('expired')
    await act(async () => fireEvent.click(button))
    expect(screen.getByText(/セキュリティ確認に失敗/)).toBeTruthy()
    expect(button.disabled).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
    solve('renewed')
    await act(async () => fireEvent.click(button))
    expect(auth.signInWithPasskey).toHaveBeenLastCalledWith({ options: { captchaToken: 'renewed' } })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('requires CAPTCHA for passkey login and always persists its session without a checkbox', async () => {
    enableWebAuthn()
    const view = openDialog()
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーでログイン' })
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
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーでログイン' })))
    expect(screen.getByRole('alert').textContent).toContain('キャンセル')
    expect(auth.signOut).not.toHaveBeenCalled()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' }).disabled).toBe(true)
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
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '認証して登録' })))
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
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '認証して登録' })))
    expect(auth.registerPasskey).not.toHaveBeenCalled()
  })
})

it('requires an explicit faculty choice and explains publication before sending a code', async () => {
  openDialog('signup')
  await screen.findByRole('option', { name: '理学部' })
  expect(screen.queryByRole('option', { name: '学科' })).toBeNull()
  expect(screen.getByText(/ニックネームの横に公開/)).toBeTruthy()
  solve()
  const button = screen.getByRole<HTMLButtonElement>('button', { name: '認証コードを送信' })
  expect(button.disabled).toBe(true)
  await act(async () => fireEvent.submit(required(button.closest('form'))))
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('所属学部')
})

type CaptchaProps = {
  siteKey: string
  options: { size: string }
  scriptOptions: { onError(): void }
  onSuccess(token: string): void
  onWidgetLoad(id: string): void
  onExpire(): void
  onError(): void
  onTimeout(): void
  onUnsupported(): void
}
function emptyCaptcha(): CaptchaProps | null { return null }

it.each([
  [{ status: 429 }, '短時間'],
  [{ code: 'user_not_found' }, '新規登録'],
  [{ status: 503 }, '入力内容と通信状況'],
] as const)('keeps the email form available after a rejected OTP request %j', async (error, hint) => {
  const { onClose } = openDialog()
  auth.signInWithOtp.mockResolvedValueOnce({ error })
  solve()
  await send()
  expect(screen.getByRole('alert').textContent).toContain(hint)
  expect(screen.getByLabelText<HTMLInputElement>('大学のメールアドレス').value).toBe(email)
  expect(screen.queryByLabelText('認証コード')).toBeNull()
  expect(onClose).not.toHaveBeenCalled()
})

it('rejects off-campus addresses and empty signup names before contacting Auth', async () => {
  openDialog()
  const input = screen.getByLabelText<HTMLInputElement>('大学のメールアドレス')
  fireEvent.change(input, { target: { value: 'student@other.invalid' } })
  fireEvent.submit(required(input.form))
  expect(screen.getByRole('alert').textContent).toContain('琉球大学')
  fireEvent.click(screen.getByRole('button', { name: '新規登録' }))
  await screen.findByRole('option', { name: '理学部' })
  const signup = screen.getByLabelText<HTMLInputElement>('大学のメールアドレス')
  fireEvent.change(signup, { target: { value: email } })
  fireEvent.submit(required(signup.form))
  expect(screen.getByRole('alert').textContent).toContain('ニックネーム')
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
})

it('removes a remembered email on opt-out and rejects an incomplete or expired OTP without closing', async () => {
  vi.mocked(localStorage.getItem).mockReturnValue(email)
  const { onClose } = openDialog()
  const remember = screen.getByLabelText<HTMLInputElement>('メールアドレスを記憶する')
  if (!remember.checked) fireEvent.click(remember)
  fireEvent.click(remember)
  expect(localStorage.removeItem).toHaveBeenCalledWith('ryu-charge:remembered-email')
  solve()
  await send()
  const code = screen.getByLabelText<HTMLInputElement>('認証コード')
  fireEvent.change(code, { target: { value: '123-45' } })
  fireEvent.submit(required(code.form))
  expect(screen.getByRole('alert').textContent).toContain('8桁')
  expect(auth.verifyOtp).not.toHaveBeenCalled()
  auth.verifyOtp.mockResolvedValueOnce({ error: { code: 'otp_expired' } })
  fireEvent.change(code, { target: { value: '12345678' } })
  await act(async () => fireEvent.submit(required(code.form)))
  expect(screen.getByRole('alert').textContent).toContain('有効期限')
  expect(onClose).not.toHaveBeenCalled()
})

it('allows login when browser storage is denied', async () => {
  const denied = () => { throw new DOMException('denied', 'SecurityError') }
  vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, removeItem: denied })
  openDialog()
  const remember = screen.getByLabelText<HTMLInputElement>('メールアドレスを記憶する')
  if (!remember.checked) fireEvent.click(remember)
  solve()
  await send()
  expect(screen.getByLabelText('認証コード')).toBeTruthy()
})

it('accepts only one submission while issuing and verifying an email code', async () => {
  const issue = Promise.withResolvers<{ error: null }>()
  const verify = Promise.withResolvers<{ error: null }>()
  auth.signInWithOtp.mockReturnValueOnce(issue.promise)
  auth.verifyOtp.mockReturnValueOnce(verify.promise)
  const { onClose } = openDialog()
  solve()
  const form = required(screen.getByLabelText<HTMLInputElement>('大学のメールアドレス').form)
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect(auth.signInWithOtp).toHaveBeenCalledOnce()
  await act(async () => issue.resolve({ error: null }))
  const code = screen.getByLabelText<HTMLInputElement>('認証コード')
  fireEvent.change(code, { target: { value: '12345678' } })
  fireEvent.submit(required(code.form))
  fireEvent.submit(required(code.form))
  expect(auth.verifyOtp).toHaveBeenCalledOnce()
  expect(onClose).not.toHaveBeenCalled()
  await act(async () => verify.resolve({ error: null }))
  expect(onClose).toHaveBeenCalledOnce()
})

it('dismisses the login dialog without starting an authentication request', () => {
  const { onClose } = openDialog()
  fireEvent.click(screen.getByLabelText('閉じる'))
  expect(onClose).toHaveBeenCalledOnce()
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
})

it('sends email without a challenge option when the build has no site key', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', undefined)
  ;({ default: LoginDialog } = await import('../LoginDialog.tsx'))
  openDialog()
  expect(screen.queryByTestId('turnstile')).toBeNull()
  await send()
  expect(auth.signInWithOtp).toHaveBeenCalledExactlyOnceWith({ email, options: { shouldCreateUser: false } })
  expect(screen.getByLabelText('認証コード')).toBeTruthy()
})

it('allows only one OTP replacement when resend is activated twice before a render', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', undefined)
  ;({ default: LoginDialog } = await import('../LoginDialog.tsx'))
  openDialog()
  vi.useFakeTimers()
  await send()
  await finishCooldown()
  const resend = screen.getByRole('button', { name: '認証コードを再送信' })
  const pending = Promise.withResolvers<{ error: null }>()
  auth.signInWithOtp.mockReturnValueOnce(pending.promise)
  act(() => {
    resend.click()
    resend.click()
  })
  expect(auth.signInWithOtp).toHaveBeenCalledTimes(2)
  await act(async () => pending.resolve({ error: null }))
  expect(screen.getByRole('status').textContent).toContain('再送信しました')
})
