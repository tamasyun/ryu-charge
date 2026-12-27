// @vitest-environment jsdom
import { required } from '../../../../tests/support/required.mts'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({
  admin: vi.fn(), update: vi.fn(), list: vi.fn(), register: vi.fn(), rename: vi.fn(), remove: vi.fn(),
  invoke: vi.fn(), send: vi.fn(), clearSession: vi.fn(), captcha: emptyCaptcha(), expired: false, resetCaptcha: vi.fn(), keys: Array<{ id: string; friendly_name: string; created_at: string }>(),
}))

vi.mock('../../../data/supabase', () => ({
  clearDeletedAccountSession: mock.clearSession,
  supabase: {
    auth: { signInWithOtp: mock.send, registerPasskey: mock.register,
      passkey: { list: mock.list, update: mock.rename, delete: mock.remove } },
    from: (table: string) => table === 'admins'
      ? { select: () => ({ eq: () => ({ maybeSingle: mock.admin }) }) }
      : { update: mock.update },
    functions: { invoke: mock.invoke },
  },
}))
vi.mock('@marsidev/react-turnstile', async () => {
  const { useImperativeHandle } = await import('react')
  return { Turnstile: function MockTurnstile({ ref, ...props }: CaptchaProps & { ref: React.Ref<{ reset(): void }> }) {
    mock.captcha = props
    useImperativeHandle(ref, () => ({ reset: mock.resetCaptcha, isExpired: () => mock.expired }))
    return <div data-testid="captcha" />
  } }
})

let AccountSettingsDialog: typeof import('../AccountSettingsDialog').default
const user = { user_metadata: {}, app_metadata: {}, id: 'user-1', email: 'student@ie.u-ryukyu.ac.jp' }
const profile = { id: user.id, nickname: 'りゅう' }

beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  mock.admin.mockResolvedValue({ data: null, error: null })
  mock.expired = false
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'test-site-key')
  vi.stubGlobal('PublicKeyCredential', class {})
  vi.stubGlobal('isSecureContext', true)
  Object.defineProperty(window.navigator, 'credentials', { configurable: true, value: { create() {}, get() {} } })
  mock.keys = [{ id: 'key-1', friendly_name: 'iPhone', created_at: '2026-11-01T00:00:00Z' }]
  mock.list.mockImplementation(async () => ({ data: [...mock.keys], error: null }))
  mock.register.mockImplementation(async () => {
    mock.keys.push({ id: 'key-2', friendly_name: 'Mac', created_at: '2026-11-06T00:00:00Z' })
    return { data: mock.keys[1], error: null }
  })
  mock.rename.mockImplementation(async ({ passkeyId, friendlyName }) => {
    mock.keys = mock.keys.map(key => key.id === passkeyId ? { ...key, friendly_name: friendlyName } : key)
    return { error: null }
  })
  mock.remove.mockImplementation(async ({ passkeyId }) => {
    mock.keys = mock.keys.filter(key => key.id !== passkeyId)
    return { error: null }
  })
  mock.update.mockImplementation(({ nickname }) => ({ eq: (column: string, id: string) => ({ select: () => ({ single: async () => ({ data: { id, nickname }, error: null }) }) }) }))
  mock.send.mockResolvedValue({ error: null })
  mock.clearSession.mockResolvedValue(true)
  mock.invoke.mockImplementation(async (_name, { body }) => ({ data:
    body.action === 'status' ? { pending: false } : body.action === 'verify' ? { proof: 'a'.repeat(64) } : { deleted: true }, error: null }))
  ;({ default: AccountSettingsDialog } = await import('../AccountSettingsDialog.tsx'))
})

afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

async function open(section?: string | null, deletionOnly = false) {
  const props = { open: true, requestTarget: null, refresh: vi.fn(), buildings: [], user, profile, deletionOnly, onClose: vi.fn(), onSaved: vi.fn(), onDeleted: vi.fn(), returnFocusRef: { current: null } }
  await act(async () => render(<AccountSettingsDialog {...props} />))
  if (section) await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: section })))
  return props
}

async function verifyDeletion() {
  if (screen.queryByRole<HTMLButtonElement>('button', { name: 'アカウント削除' })) {
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウント削除' })))
  }
  const send = await screen.findByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })
  act(() => required(mock.captcha).onSuccess('deletion-captcha'))
  await act(async () => fireEvent.click(send))
  fireEvent.change(screen.getByLabelText('削除用の認証コード'), { target: { value: '12345678' } })
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '本人確認を完了する' })))
}

function confirmDeletion() {
  fireEvent.click(screen.getByLabelText('削除対象と、設備情報が残ることを確認しました'))
  fireEvent.change(screen.getByLabelText('最終確認として「削除する」と入力してください'), { target: { value: '削除する' } })
}

it('saves the normalized nickname and notifies the header/author consumers', async () => {
  const props = await open('ユーザー名変更')
  fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: '　新しい名前　' } })
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'ユーザー名を保存' })))
  expect(props.onSaved).toHaveBeenCalledWith({ id: user.id, nickname: '新しい名前' })
  expect(screen.getByText('ユーザー名を保存しました。')).toBeTruthy()
})

it('invalid nickname and failed RLS updates do not report a saved profile', async () => {
  const props = await open('ユーザー名変更')
  fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: 'あ'.repeat(21) } })
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'ユーザー名を保存' }).disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: '名前' } })
  mock.update.mockImplementation(() => ({ eq: () => ({ select: () => ({ single: async () => ({ error: new Error('RLS denied') }) }) }) }))
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'ユーザー名を保存' })))
  expect(props.onSaved).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('保存できません')
})

it('registers, lists, renames and explicitly confirms removal of a passkey', async () => {
  await open('パスキー管理')
  expect(screen.getByRole('heading', { name: 'iPhone' })).toBeTruthy()
  expect(screen.queryByLabelText('パスキーの名前')).toBeNull()
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '名前を変更' }))
  fireEvent.change(screen.getByLabelText('パスキーの名前'), { target: { value: '　自分の端末　' } })
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '名前を保存' })))
  expect(mock.rename).toHaveBeenCalledWith({ passkeyId: 'key-1', friendlyName: '自分の端末' })
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーを登録' })))
  expect(mock.register).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('heading', { name: 'Mac' })).toBeTruthy()
  fireEvent.click(screen.getAllByRole<HTMLButtonElement>('button', { name: 'パスキーを削除' })[0])
  expect(mock.remove).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'このパスキーの削除を確定' })))
  expect(mock.remove).toHaveBeenCalledWith({ passkeyId: 'key-1' })
  expect(screen.queryByRole('heading', { name: '自分の端末' })).toBeNull()
})

it('cancelled manual registration preserves the account and allows another button attempt', async () => {
  const props = await open('パスキー管理')
  mock.register.mockResolvedValueOnce({ error: { name: 'NotAllowedError' } })
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーを登録' })))
  expect(screen.getByRole('alert').textContent).toContain('キャンセル')
  expect(props.onDeleted).not.toHaveBeenCalled()
  expect(mock.clearSession).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーを登録' }).disabled).toBe(false)
})

it('requires CAPTCHA, a fresh eight-digit OTP and two explicit final confirmations for account deletion', async () => {
  const props = await open('アカウント削除')
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })).disabled).toBe(true)
  expect(screen.queryByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' })).toBeNull()
  await verifyDeletion()
  expect(mock.send).toHaveBeenCalledWith({ email: user.email, options: { shouldCreateUser: false, captchaToken: 'deletion-captcha' } })
  const remove = screen.getByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' })
  expect(remove.disabled).toBe(true)
  confirmDeletion()
  await act(async () => fireEvent.click(remove))
  expect(mock.invoke).toHaveBeenCalledWith('delete-account', { body: { action: 'delete', proof: 'a'.repeat(64), confirmation: '削除する' } })
  expect(mock.clearSession).toHaveBeenCalledTimes(1)
  expect(props.onDeleted).toHaveBeenCalledTimes(1)
})

it('honors the remaining email cooldown after signing in before sending a deletion code', async () => {
  const props = await open('アカウント削除')
  mock.send.mockResolvedValueOnce({
    error: { code: 'over_email_send_rate_limit', status: 429, message: 'For security purposes, you can only request this after 1 seconds.' },
  })
  vi.useFakeTimers()
  try {
    act(() => required(mock.captcha).onSuccess('first-captcha'))
    await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })))
    expect(screen.getByRole('alert').textContent).toContain('送信間隔を共有します')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '送信まで 2秒' }).disabled).toBe(true)
    expect(screen.queryByLabelText('削除用の認証コード')).toBeNull()
    expect(props.onDeleted).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '送信まで 1秒' }).disabled).toBe(true)
    act(() => vi.advanceTimersByTime(1000))
    const send = screen.getByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })
    expect(send.disabled).toBe(true)
    expect(mock.send).toHaveBeenCalledTimes(1)

    act(() => required(mock.captcha).onSuccess('fresh-captcha'))
    await act(async () => fireEvent.click(send))
    expect(mock.send).toHaveBeenLastCalledWith({ email: user.email, options: { shouldCreateUser: false, captchaToken: 'fresh-captcha' } })
    expect(screen.getByLabelText('削除用の認証コード')).toBeTruthy()
  } finally {
    vi.useRealTimers()
  }
})

it('explains the email quota without showing an unknown countdown', async () => {
  await open('アカウント削除')
  mock.send.mockResolvedValueOnce({
    error: { code: 'over_email_send_rate_limit', status: 429, message: 'email rate limit exceeded' },
  })
  act(() => required(mock.captcha).onSuccess('first-captcha'))
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })))
  expect(screen.getByRole('alert').textContent).toContain('送信回数が上限に達しました')
  expect(screen.queryByRole<HTMLButtonElement>('button', { name: /送信まで/ })).toBeNull()
  expect(screen.queryByLabelText('削除用の認証コード')).toBeNull()
})

it('Storage deletion failure retains the session and permits a retry; settings are frozen', async () => {
  const props = await open()
  await verifyDeletion()
  confirmDeletion()
  const invoke = required(mock.invoke.getMockImplementation())
  mock.invoke.mockImplementation(async (name, args) => args.body.action === 'delete'
    ? { error: { context: { json: async () => ({ code: 'deletion_pending', message: '写真を削除できませんでした。再試行してください。' }) } } }
    : invoke(name, args))
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' })))
  expect(mock.clearSession).not.toHaveBeenCalled()
  expect(props.onDeleted).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' }).disabled).toBe(false)
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウント設定に戻る' }))
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'ユーザー名変更' }).disabled).toBe(true)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'パスキー管理' }).disabled).toBe(true)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウント削除' }).disabled).toBe(false)
})

it('expired deletion proof returns to OTP verification without logging out', async () => {
  await open()
  await verifyDeletion()
  confirmDeletion()
  mock.invoke.mockResolvedValueOnce({ error: { context: { json: async () => ({ code: 'reauth_required', message: '本人確認の期限切れです。' }) } } })
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' })))
  expect(screen.queryByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' })).toBeNull()
  expect(mock.clearSession).not.toHaveBeenCalled()
})

it('lost or expired session clears browser credentials without claiming the deletion succeeded', async () => {
  const props = await open()
  await verifyDeletion()
  confirmDeletion()
  mock.invoke.mockResolvedValueOnce({ error: { context: { json: async () => ({ code: 'not_authenticated', message: '再ログインしてください。' }) } } })
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' })))
  expect(mock.clearSession).toHaveBeenCalledTimes(1)
  expect(props.onDeleted).toHaveBeenCalledWith(false)
})


it('opens an item menu first and shows only the selected settings screen', async () => {
  await open()
  expect(screen.getByRole('navigation', { name: 'アカウント設定の項目' })).toBeTruthy()
  expect(screen.queryByLabelText('ニックネーム')).toBeNull()
  expect(screen.queryByTestId('captcha')).toBeNull()
  expect(mock.list).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'ユーザー名変更' }))
  expect(screen.getByRole('heading', { name: 'ユーザー名変更' })).toBe(document.activeElement)
  expect(screen.getByLabelText('ニックネーム')).toBeTruthy()
  expect(screen.queryByRole<HTMLButtonElement>('button', { name: 'パスキーを登録' })).toBeNull()
  expect(screen.queryByTestId('captcha')).toBeNull()
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'アカウント設定に戻る' }))
  expect(screen.getByRole('heading', { name: 'アカウント設定' })).toBe(document.activeElement)
  await act(async () => fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'パスキー管理' })))
  expect(screen.getByRole('heading', { name: 'iPhone' })).toBeTruthy()
  expect(screen.queryByLabelText('ニックネーム')).toBeNull()
  expect(screen.queryByTestId('captcha')).toBeNull()
})

it('allows legacy users to reach deletion before publishing their faculty', async () => {
  await open(null, true)
  expect(await screen.findByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })).toBeTruthy()
  expect(screen.queryByRole<HTMLButtonElement>('button', { name: 'アカウント設定に戻る' })).toBeNull()
  expect(mock.send).not.toHaveBeenCalled()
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
  [{ status: 429 }, '短時間に多くのリクエスト'],
  [{ code: 'captcha_failed' }, 'セキュリティ確認に失敗'],
  [{ status: 503 }, '認証コードを送信できません'],
] as const)('keeps deletion locked after a failed code request %j', async (error, message) => {
  const props = await open('アカウント削除')
  mock.send.mockResolvedValueOnce({ error })
  act(() => required(mock.captcha).onSuccess('captcha'))
  const button = screen.getByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })
  await act(async () => fireEvent.click(button))
  expect(screen.getByRole('alert').textContent).toContain(message)
  expect(button.disabled).toBe(true)
  expect(screen.queryByLabelText('削除用の認証コード')).toBeNull()
  expect(props.onDeleted).not.toHaveBeenCalled()
})

it('allows another OTP attempt and never treats an incomplete deletion response as success', async () => {
  const props = await open('アカウント削除')
  mock.invoke.mockResolvedValueOnce({ error: { context: Response.json({ code: 'invalid_otp', message: '期限切れです' }) } })
  await verifyDeletion()
  expect(screen.getByRole('alert').textContent).toContain('期限切れ')
  const code = screen.getByLabelText<HTMLInputElement>('削除用の認証コード')
  fireEvent.change(code, { target: { value: '12a' } })
  const calls = mock.invoke.mock.calls.length
  fireEvent.submit(required(code.form))
  expect(mock.invoke).toHaveBeenCalledTimes(calls)
  fireEvent.change(code, { target: { value: '23456789' } })
  await act(async () => fireEvent.submit(required(code.form)))
  const remove = screen.getByRole<HTMLButtonElement>('button', { name: 'アカウントを完全に削除する' })
  fireEvent.submit(required(remove.form))
  expect(mock.invoke).toHaveBeenCalledTimes(calls + 1)
  confirmDeletion()
  mock.invoke.mockResolvedValueOnce({ data: {}, error: null })
  await act(async () => fireEvent.click(remove))
  expect(screen.getByRole('alert').textContent).toContain('削除結果を確認できません')
  expect(props.onDeleted).not.toHaveBeenCalled()
  expect(mock.clearSession).not.toHaveBeenCalled()
  mock.clearSession.mockRejectedValueOnce(new Error('offline'))
  await act(async () => fireEvent.click(remove))
  expect(props.onDeleted).toHaveBeenCalledTimes(1)
})

it('recovers the passkey list and cancels renaming and removal without writes', async () => {
  mock.list.mockResolvedValueOnce({ error: new Error('offline') })
  await open('パスキー管理')
  await act(async () => fireEvent.click(screen.getByText('一覧を再取得')))
  expect(screen.getByText('iPhone')).toBeTruthy()
  fireEvent.click(screen.getByText('名前を変更'))
  fireEvent.change(screen.getByLabelText('パスキーの名前'), { target: { value: '別名' } })
  fireEvent.click(screen.getByText('キャンセル'))
  fireEvent.click(screen.getByText('パスキーを削除'))
  fireEvent.click(screen.getByText('キャンセル'))
  expect(screen.getByText('iPhone')).toBeTruthy()
  expect(mock.rename).not.toHaveBeenCalled()
  expect(mock.remove).not.toHaveBeenCalled()
})

it('rejects a challenge that expired between completion and sending a deletion code', async () => {
  await open('アカウント削除')
  const button = await screen.findByRole<HTMLButtonElement>('button', { name: '削除用コードを送信' })
  act(() => required(mock.captcha).onSuccess('stale'))
  expect(button.disabled).toBe(false)
  mock.expired = true
  fireEvent.click(button)
  expect(mock.send).not.toHaveBeenCalled()
  expect(mock.resetCaptcha).toHaveBeenCalled()
  expect(button.disabled).toBe(true)
  expect(screen.getByRole('alert').textContent).toContain('セキュリティ確認')
  mock.expired = false
  act(() => required(mock.captcha).onSuccess('fresh'))
  await act(async () => fireEvent.click(button))
  expect(mock.send).toHaveBeenCalledWith(expect.objectContaining({ options: { shouldCreateUser: false, captchaToken: 'fresh' } }))
})

it('only shows the administrator menu after a positive membership check', async () => {
  mock.admin.mockResolvedValueOnce({ data: { user_id: user.id }, error: null })
  await open()
  expect(screen.getByRole('button', { name: '管理者メニュー' })).toBeTruthy()
  cleanup()
  mock.admin.mockResolvedValueOnce({ data: null, error: { message: 'offline' } })
  await open()
  expect(mock.admin).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('button', { name: '管理者メニュー' })).toBeNull()
  expect(screen.getByRole('button', { name: '変更リクエスト' })).toBeTruthy()
})

it('ignores a passkey list arriving after leaving the passkey page', async () => {
  const pending = Promise.withResolvers<{ data: typeof mock.keys; error: null }>()
  mock.list.mockReturnValueOnce(pending.promise)
  await open('パスキー管理')
  expect(screen.getByText('読み込み中...')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /戻る/ }))
  await act(async () => pending.resolve({ data: mock.keys, error: null }))
  mock.list.mockRejectedValueOnce(new Error('offline'))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'パスキー管理' })))
  expect(screen.getByText('パスキー一覧を取得できませんでした。')).toBeTruthy()
  expect(screen.queryByText('iPhone')).toBeNull()
})

it('keeps settings usable when deletion status fails and allows dismissal', async () => {
  mock.invoke.mockRejectedValueOnce(new Error('unavailable'))
  const { onClose } = await open()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'ユーザー名変更' }).disabled).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
  expect(onClose).toHaveBeenCalledOnce()
})

it('keeps an unnamed passkey editable after an unsuccessful rename', async () => {
  mock.list.mockResolvedValueOnce({ data: [{ id: 'key-1', friendly_name: null, created_at: '2026-10-01', last_used_at: '2026-11-07' }], error: null })
  await open('パスキー管理')
  expect(screen.getByRole('heading', { name: 'パスキー' })).toBeTruthy()
  expect(screen.getByText(/最終使用/).textContent).toContain('2026/11/7')
  fireEvent.click(screen.getByText('名前を変更'))
  const input = screen.getByLabelText<HTMLInputElement>('パスキーの名前')
  expect(input.value).toBe('')
  mock.rename.mockResolvedValueOnce({ error: { code: 'offline' } })
  fireEvent.change(input, { target: { value: 'PC' } })
  await act(async () => fireEvent.click(screen.getByText('名前を保存')))
  expect(screen.getByLabelText<HTMLInputElement>('パスキーの名前').value).toBe('PC')
  await act(async () => fireEvent.click(screen.getByText('名前を保存')))
  expect(screen.getByRole('heading', { name: 'PC' })).toBeTruthy()
})

it('explains unsupported WebAuthn without allowing registration on an insecure origin', async () => {
  vi.stubGlobal('isSecureContext', false)
  mock.keys = []
  await open('パスキー管理')
  expect(screen.getByText('この環境ではパスキーを利用できません。')).toBeTruthy()
  expect(screen.getByText('登録済みのパスキーはありません。')).toBeTruthy()
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'パスキーを登録' })
  expect(button.disabled).toBe(true)
  fireEvent.click(button)
  expect(mock.register).not.toHaveBeenCalled()
})

it('restricts demo settings to local edits without querying admin or deletion status', async () => {
  const props = { open: true, requestTarget: null, refresh: vi.fn(), buildings: [], profile, deletionOnly: false,
    user: { ...user, email: 'demo@example.com' }, onClose: vi.fn(), onSaved: vi.fn(), onDeleted: vi.fn(), returnFocusRef: { current: null } }
  await act(async () => render(<AccountSettingsDialog {...props} />))
  expect(Array.from(screen.getByRole('navigation').querySelectorAll('button'), item => item.textContent))
    .toEqual(['ユーザー名変更›', '所属学部の変更›'])
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '所属学部の変更' })))
  expect(screen.getByText('このタブ内の投稿にのみ表示されます。')).toBeTruthy()
  expect(mock.admin).not.toHaveBeenCalled()
  expect(mock.invoke).not.toHaveBeenCalled()
})

it('prevents duplicate nickname updates while waiting for the first response', async () => {
  const pending = Promise.withResolvers<{ data: typeof profile; error: null }>()
  mock.update.mockReturnValueOnce({ eq: () => ({ select: () => ({ single: () => pending.promise }) }) })
  const props = await open('ユーザー名変更')
  const input = screen.getByLabelText<HTMLInputElement>('ニックネーム')
  fireEvent.change(input, { target: { value: '新しい名前' } })
  fireEvent.submit(required(input.form))
  fireEvent.submit(required(input.form))
  expect(mock.update).toHaveBeenCalledOnce()
  expect(props.onSaved).not.toHaveBeenCalled()
  await act(async () => pending.resolve({ data: { ...profile, nickname: '新しい名前' }, error: null }))
  expect(props.onSaved).toHaveBeenCalledOnce()
})

it('requires a new challenge after the deletion cooldown and clears the superseded code', async () => {
  const props = await open('アカウント削除')
  vi.useFakeTimers()
  try {
    act(() => required(mock.captcha).onSuccess('first'))
    await act(async () => fireEvent.click(screen.getByText('削除用コードを送信')))
    const input = screen.getByLabelText<HTMLInputElement>('削除用の認証コード')
    fireEvent.change(input, { target: { value: '12345678' } })
    for (let second = 0; second < 60; second++) {
      await act(async () => { vi.advanceTimersByTime(1000) })
    }
    const resend = screen.getByRole<HTMLButtonElement>('button', { name: '削除用コードを再送信' })
    expect(resend.disabled).toBe(true)
    act(() => required(mock.captcha).onSuccess('fresh'))
    await act(async () => fireEvent.click(resend))
    expect(mock.send).toHaveBeenCalledTimes(2)
    expect(mock.send).toHaveBeenLastCalledWith({ email: user.email, options: { shouldCreateUser: false, captchaToken: 'fresh' } })
    expect(input.value).toBe('')
    expect(props.onDeleted).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it.each([true, false])('discards late admin and deletion status after settings are reopened (success=%s)', async success => {
  const admin = Promise.withResolvers<{ data: { user_id: string }; error: null }>()
  const deletion = Promise.withResolvers<{ data: { pending: boolean }; error: null }>()
  mock.admin.mockReturnValueOnce(admin.promise)
  mock.invoke.mockReturnValueOnce(deletion.promise)
  await open()
  cleanup()
  await open()
  await act(async () => {
    if (success) admin.resolve({ data: { user_id: user.id }, error: null })
    else admin.reject(new Error('previous account failed'))
    deletion.resolve({ data: { pending: true }, error: null })
  })
  expect(screen.queryByText('管理者メニュー')).toBeNull()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'ユーザー名変更' }).disabled).toBe(false)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('does not report a late passkey failure on the nickname page', async () => {
  const pending = Promise.withResolvers<never>()
  mock.list.mockReturnValueOnce(pending.promise)
  await open('パスキー管理')
  fireEvent.click(screen.getByLabelText('アカウント設定に戻る'))
  fireEvent.click(screen.getByRole('button', { name: 'ユーザー名変更' }))
  await act(async () => pending.reject(new Error('expired session')))
  expect(screen.getByLabelText<HTMLInputElement>('ニックネーム').value).toBe(profile.nickname)
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByLabelText('アカウント設定に戻る'))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'パスキー管理' })))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('never sends deletion codes or grants proof for a session without email, even without a site key', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', undefined)
  const { default: DeleteAccountForm } = await import('../DeleteAccountForm')
  const setBusy = vi.fn()
  render(<DeleteAccountForm user={{ id: 'u', user_metadata: {}, app_metadata: {} }}
    busy={false} setBusy={setBusy} onDeleted={vi.fn()} onPending={vi.fn()} />)
  await act(async () => fireEvent.click(screen.getByText('削除用コードを送信')))
  expect(mock.send).not.toHaveBeenCalled()
  expect(mock.invoke).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('送信できませんでした')
  expect(screen.queryByLabelText('削除用の認証コード')).toBeNull()
  expect(setBusy).toHaveBeenLastCalledWith(false)
})

it('ignores a second rename form submission while the first credential change is pending', async () => {
  const response = Promise.withResolvers<{ error: null }>()
  mock.rename.mockReturnValueOnce(response.promise)
  await open('パスキー管理')
  fireEvent.click(screen.getByText('名前を変更'))
  const input = screen.getByLabelText<HTMLInputElement>('パスキーの名前')
  fireEvent.change(input, { target: { value: 'PC' } })
  const form = required(input.form)
  fireEvent.submit(form)
  expect(input.disabled).toBe(true)
  fireEvent.submit(form)
  expect(mock.rename).toHaveBeenCalledExactlyOnceWith({ passkeyId: 'key-1', friendlyName: 'PC' })
  await act(async () => response.resolve({ error: null }))
  expect(screen.getByRole('status').textContent).toContain('名前を保存しました')
})

it('issues one deletion code for two immediate activations and keeps settings open until completion', async () => {
  const pending = Promise.withResolvers<{ error: null }>()
  mock.send.mockReturnValueOnce(pending.promise)
  const props = await open('アカウント削除')
  const button = await screen.findByRole('button', { name: '削除用コードを送信' })
  act(() => required(mock.captcha).onSuccess('single-use'))
  act(() => {
    button.click()
    button.click()
  })
  expect(mock.send).toHaveBeenCalledOnce()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(props.onClose).not.toHaveBeenCalled()
  await act(async () => pending.resolve({ error: null }))
  expect(screen.getByLabelText('削除用の認証コード')).toBeTruthy()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(props.onClose).toHaveBeenCalledOnce()
})

it('does not sign out or announce success for a string deletion flag', async () => {
  const props = await open('アカウント削除')
  await verifyDeletion()
  confirmDeletion()
  mock.invoke.mockResolvedValueOnce({ data: { deleted: 'false' }, error: null })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'アカウントを完全に削除する' })))
  expect(screen.getByRole('alert').textContent).toContain('削除結果を確認できません')
  expect(props.onDeleted).not.toHaveBeenCalled()
  expect(mock.clearSession).not.toHaveBeenCalled()
})

it.each([
  { data: { deleted: true }, error: null },
  { data: null, error: { context: Response.json({ code: 'not_authenticated' }) } },
])('ignores a deletion result after the settings owner has left (%#)', async response => {
  const props = await open('アカウント削除')
  await verifyDeletion()
  confirmDeletion()
  const pending = Promise.withResolvers<typeof response>()
  mock.invoke.mockReturnValueOnce(pending.promise)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'アカウントを完全に削除する' })))
  cleanup()
  await act(async () => pending.resolve(response))
  expect(mock.clearSession).not.toHaveBeenCalled()
  expect(props.onDeleted).not.toHaveBeenCalled()
})

it('waits for local cleanup and does not notify the next account when the SDK has switched users', async () => {
  const props = await open('アカウント削除')
  await verifyDeletion()
  confirmDeletion()
  const pending = Promise.withResolvers<boolean>()
  mock.clearSession.mockReturnValueOnce(pending.promise)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'アカウントを完全に削除する' })))
  expect(mock.clearSession).toHaveBeenCalledExactlyOnceWith(user.id)
  expect(props.onDeleted).not.toHaveBeenCalled()
  await act(async () => pending.resolve(false))
  expect(props.onDeleted).not.toHaveBeenCalled()
})
