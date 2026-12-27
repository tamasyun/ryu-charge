import type { SessionUser } from '../auth'
import type { TurnstileInstance } from '@marsidev/react-turnstile'
import { useAuthBusy } from './useAuthBusy'
import { authFailure } from './authFailure'
import { NoticeDialog } from '../../shared/components/PostDialogs'
import { useEffect, useId, useRef, useState } from 'react'
import { whenClosed } from '../../shared/utils/whenClosed'
import { Dialog } from '@base-ui/react/dialog'
import { setKeepSignedIn, supabase } from '../../data/supabase'
import { isUniversityEmail } from '../auth'
import { createAccountService } from './account'
import { createPasskeyService, passkeyErrorMessage, supportsPasskeys } from './passkeys'
import FacultyField from './FacultyField'
import NicknameField from './NicknameField'
import SecurityChallenge from './SecurityChallenge'
import { isValidNickname } from '../../shared/utils/nickname'
import { DEMO_NOTICE, isDemoEmail } from '../../data/demo/session.ts'
import './LoginDialog.css'
import './LoginDialogOtp.css'

const REMEMBERED_EMAIL_KEY = 'ryu-charge:remembered-email'
const account = createAccountService(supabase)
const passkeys = createPasskeyService(supabase)
const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? ''

function readRememberedEmail() {
  try {
    const saved = window.localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? ''
    return isUniversityEmail(saved) ? saved : ''
  } catch {
    return ''
  }
}

function storeRememberedEmail(email: string, shouldRemember: boolean) {
  try {
    if (shouldRemember) {
      window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email)
    } else {
      window.localStorage.removeItem(REMEMBERED_EMAIL_KEY)
    }
  } catch {
    // 保存できない環境でもログイン処理は続ける。
  }
}

function authErrorMessage(value: unknown, action: 'send' | 'verify', mode?: Mode) {
  const error = authFailure(value)
  if (error?.code === 'captcha_failed') {
    return turnstileSiteKey
      ? 'セキュリティ確認に失敗しました。もう一度確認を完了してから送信してください。繰り返し失敗する場合は管理者にお問い合わせください。'
      : 'セキュリティ確認の設定に問題があります。管理者にお問い合わせください。'
  }
  if (error?.status === 429) {
    return '短時間に多くのリクエストがありました。しばらく待ってからお試しください。'
  }
  if (action === 'verify') {
    return '認証コードが正しくないか、有効期限が切れています。コードを確認するか再送信してください。'
  }
  if (mode === 'login' && ['otp_disabled', 'user_not_found', 'signup_disabled'].includes(error?.code)) {
    return '認証コードを送信できませんでした。登録がお済みでない場合は「新規登録」からお進みください。'
  }
  return '認証コードを送信できませんでした。入力内容と通信状況を確認して、もう一度お試しください。'
}

type Mode = 'login' | 'signup'
type SentRequest = { email: string; mode: Mode; nickname: string; facultyId?: string }
type Props = {
  initialMode: Mode
  onClose: () => void
  returnFocusRef: React.RefObject<HTMLElement | null>
  onPasskeyNotice?: (notice: string) => void
}

function LoginDialogContent({ initialMode, onClose, returnFocusRef, onPasskeyNotice, onDemoNotice }: Props & {
  onDemoNotice: (notice: string) => void
}) {
  const emailInputId = useId()
  const codeInputId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)

  const [email, setEmail] = useState(readRememberedEmail)
  const [mode, setMode] = useState(initialMode)
  const [faculty, setFaculty] = useState<{ id: string; name: string } | null>(null)
  const [nickname, setNickname] = useState('')
  const [rememberEmail, setRememberEmail] = useState(() => Boolean(readRememberedEmail()))
  const [keepSignedIn, setKeepSignedInChoice] = useState(true)
  const [sentRequest, setSentRequest] = useState<SentRequest | null>(null)
  const [code, setCode] = useState('')
  const [busy, updateBusy] = useState(false)
  const { isBusy, setBusy } = useAuthBusy(busy, updateBusy)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [resendWait, setResendWait] = useState(0)
  const captchaRef = useRef<TurnstileInstance>(null)
  const [captchaToken, setCaptchaToken] = useState('')
  const [resendChallengeOpen, setResendChallengeOpen] = useState(false)
  const resendRequestedRef = useRef(false)
  const captchaPending = Boolean(turnstileSiteKey) && !captchaToken
  const demoEmail = isDemoEmail(email)

  function resetCaptcha() {
    setCaptchaToken('')
    captchaRef.current?.reset()
  }

  function canSendWithCaptcha() {
    if (!turnstileSiteKey) return true
    if (!captchaToken || captchaRef.current?.isExpired()) {
      setErrorMessage('セキュリティ確認を完了してください。')
      resetCaptcha()
      return false
    }
    return true
  }

  useEffect(() => {
    if (resendWait <= 0) return undefined
    const timer = window.setTimeout(() => {
      setResendWait(seconds => Math.max(0, seconds - 1))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [resendWait])

  async function registerInitialPasskey(user: SessionUser) {
    try {
      await account.registerInitialPasskey(user)
    } catch {
      onPasskeyNotice?.('ログインは完了しています。パスキーはアカウント設定から登録できます。')
    }
  }

  async function handleSend(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isBusy()) return

    const normalizedEmail = email.trim().toLowerCase()
    setErrorMessage('')
    setNotice('')

    if (isDemoEmail(normalizedEmail)) {
      if (mode !== 'login') {
        setErrorMessage('このアドレスはデモ用です。「ログイン」からお進みください。')
        return
      }
      setBusy(true)
      try {
        await account.signInDemo()
        setEmail(readRememberedEmail())
        onClose()
        onDemoNotice(DEMO_NOTICE)
      } catch (error) {
        setErrorMessage(authFailure(error).message)
      } finally { setBusy(false) }
      return
    }

    if (!isUniversityEmail(normalizedEmail)) {
      setErrorMessage('琉球大学のメールアドレスのみ利用できます。')
      return
    }

    if (mode === 'signup' && !isValidNickname(nickname)) {
      setErrorMessage('ニックネームを1〜20文字で入力してください。')
      return
    }
    if (mode === 'signup' && !faculty) {
      setErrorMessage('所属学部を選択してください。')
      return
    }
    if (!canSendWithCaptcha()) return

    setBusy(true)
    // トークンは1回限り。再送信に使うリクエストには保存しない。
    const token = captchaToken
    setCaptchaToken('')
    try {
      const request = { email: normalizedEmail, mode, nickname, facultyId: faculty?.id }
      await account.sendCode({ ...request, captchaToken: token })
      storeRememberedEmail(normalizedEmail, rememberEmail)
      setEmail(normalizedEmail)
      setSentRequest(request)
      setCode('')
      setResendWait(60)
    } catch (error) {
      setErrorMessage(authErrorMessage(error, 'send', mode))
    } finally {
      resetCaptcha()
      setBusy(false)
    }
  }

  async function handleVerify(event: React.SyntheticEvent<HTMLFormElement>, request: SentRequest) {
    event.preventDefault()
    if (isBusy()) return
    if (!/^\d{8}$/.test(code)) {
      setErrorMessage('8桁の認証コードを入力してください。')
      return
    }

    // コード照合中に遅れてCAPTCHAが完了しても、再送信でコードを入れ替えない。
    resendRequestedRef.current = false
    setResendChallengeOpen(false)
    setCaptchaToken('')
    setBusy(true)
    setErrorMessage('')
    setNotice('')
    try {
      setKeepSignedIn(keepSignedIn)
      const data = await account.verifyCode({ email: request.email, code })
      // 認証後の追加・レビュー画面の復元はuseCampusPostingで行う。
      onClose()
      if (request.mode === 'signup' && data?.user) {
        await registerInitialPasskey(data.user)
      }
    } catch (error) {
      setErrorMessage(authErrorMessage(error, 'verify'))
    } finally {
      setBusy(false)
    }
  }

  async function handlePasskeyLogin() {
    if (isBusy() || demoEmail || !canSendWithCaptcha()) return
    setBusy(true)
    setErrorMessage('')
    setNotice('')
    const token = captchaToken
    setCaptchaToken('')
    try {
      setKeepSignedIn(true)
      await passkeys.signIn(token)
      onClose()
    } catch (error) {
      setErrorMessage(authFailure(error).code === 'captcha_failed'
        ? authErrorMessage(error, 'send', 'login') : passkeyErrorMessage(error))
    } finally {
      resetCaptcha()
      setBusy(false)
    }
  }

  async function handleResend(request: SentRequest) {
    if (isBusy() || resendWait > 0) return
    setErrorMessage('')
    setNotice('')
    if (turnstileSiteKey && (!resendChallengeOpen || !captchaToken || captchaRef.current?.isExpired())) {
      // 再送信を選んだときだけ表示し、確認が済んだら一度だけ送信する。
      resendRequestedRef.current = true
      setCaptchaToken('')
      setResendChallengeOpen(true)
      if (resendChallengeOpen) captchaRef.current?.reset()
      return
    }
    await resendCode(request, captchaToken)
  }

  function receiveResendToken(request: SentRequest, token: string) {
    setCaptchaToken(token)
    if (token && resendRequestedRef.current && !isBusy()) {
      resendRequestedRef.current = false
      void resendCode(request, token)
    }
  }

  async function resendCode(request: SentRequest, token: string) {
    setBusy(true)
    setCaptchaToken('')
    setErrorMessage('')
    setNotice('')
    try {
      await account.sendCode({ ...request, captchaToken: token })
      setCode('')
      setResendChallengeOpen(false)
      setResendWait(60)
      setNotice('認証コードを再送信しました。')
    } catch (error) {
      setErrorMessage(authErrorMessage(error, 'send', request.mode))
    } finally {
      resetCaptcha()
      setBusy(false)
    }
  }

  const captcha = turnstileSiteKey && (
    <SecurityChallenge siteKey={turnstileSiteKey} widgetRef={captchaRef}
      onTokenChange={setCaptchaToken} />
  )

  return (
    <Dialog.Popup
      className="login-dialog"
      initialFocus={titleRef}
      finalFocus={() => returnFocusRef.current?.isConnected
        ? returnFocusRef.current
        : document.querySelector<HTMLElement>('.auth-button')}
    >
        <div className="login-dialog-header">
          <Dialog.Title ref={titleRef} tabIndex={-1}>{sentRequest ? '認証コードを入力' : mode === 'signup' ? '新規登録' : 'ログイン'}</Dialog.Title>
          <Dialog.Close
            type="button"
            className="login-close"
            aria-label="閉じる"
            disabled={busy}
          >
            ×
          </Dialog.Close>
        </div>

        {!sentRequest && (
          <div className="auth-mode-switch" role="group" aria-label="認証方法">
            {(['login', 'signup'] as const).map(value => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                disabled={busy}
                onClick={() => {
                  setMode(value)
                  setErrorMessage('')
                  setNotice('')
                }}
              >
                {value === 'login' ? 'ログイン' : '新規登録'}
              </button>
            ))}
          </div>
        )}

        {!sentRequest ? (
          <form className="login-form" onSubmit={handleSend}>
            {mode === 'signup' && <>
              <NicknameField value={nickname} onChange={setNickname} disabled={busy} />
              <FacultyField value={faculty?.id ?? ''} onChange={setFaculty} disabled={busy} />
            </>}
            <label htmlFor={emailInputId}>大学のメールアドレス</label>
            <input
              id={emailInputId}
              type="email"
              autoComplete="email"
              placeholder="example@*.u-ryukyu.ac.jp"
              value={email}
              onChange={event => setEmail(event.target.value)}
              disabled={busy}
              required
            />
            {!demoEmail && <label className="login-remember">
              <input
                type="checkbox"
                disabled={busy}
                checked={rememberEmail}
                onChange={event => {
                  const checked = event.target.checked
                  setRememberEmail(checked)
                  if (!checked) storeRememberedEmail('', false)
                }}
              />
              <span>メールアドレスを記憶する</span>
            </label>}
            {!demoEmail && captcha}
            <button type="submit" className="login-submit" disabled={busy || (mode === 'signup' && !faculty) || (!demoEmail && captchaPending)}>
              {busy ? '送信中...' : demoEmail && mode === 'login' ? 'ログイン' : '認証コードを送信'}
            </button>
            {mode === 'login' && !demoEmail && <>
              <button type="button" className="auth-button" onClick={handlePasskeyLogin}
                disabled={busy || captchaPending || !supportsPasskeys()}>
                パスキーでログイン
              </button>
              {!supportsPasskeys() && <p className="nickname-note">この環境ではパスキーを利用できません。メール認証をご利用ください。</p>}
            </>}
          </form>
        ) : (
          <form className="login-form" onSubmit={event => handleVerify(event, sentRequest)}>
            <p>
              <strong className="login-destination">{sentRequest.email}</strong>
              に届いた8桁のコードを入力してください。
            </p>
            <label htmlFor={codeInputId}>認証コード</label>
            <input
              id={codeInputId}
              className="login-code-input"
              type="text"
              name="one-time-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{8}"
              maxLength={8}
              placeholder="・・・・・・・・"
              value={code}
              onChange={event => {
                setCode(event.target.value.replace(/\D/g, '').slice(0, 8))
                setErrorMessage('')
              }}
              disabled={busy}
              required
              autoFocus
            />
            <label className="login-remember">
              <input
                type="checkbox"
                checked={keepSignedIn}
                onChange={event => setKeepSignedInChoice(event.target.checked)}
                disabled={busy}
              />
              <span>ログイン状態を保持する</span>
            </label>
            <button
              type="submit"
              className="login-submit"
              disabled={busy || code.length !== 8}
            >
              {busy ? '確認中...' : sentRequest.mode === 'signup' ? '認証して登録' : 'ログイン'}
            </button>
            <div className="login-code-actions">
              {turnstileSiteKey && resendChallengeOpen && <SecurityChallenge siteKey={turnstileSiteKey}
                widgetRef={captchaRef} onTokenChange={token => receiveResendToken(sentRequest, token)} />}
              <button
                className="login-secondary"
                type="button"
                disabled={busy || resendWait > 0 || (resendChallengeOpen && captchaPending)}
                onClick={() => handleResend(sentRequest)}
              >
                {resendWait > 0
                  ? `再送信まで ${resendWait}秒`
                  : '認証コードを再送信'}
              </button>
            </div>
          </form>
        )}

        {notice && <p className="login-notice" role="status">{notice}</p>}
        {errorMessage && <p className="login-error" role="alert">{errorMessage}</p>}
    </Dialog.Popup>
  )
}

export default function LoginDialog({ open, initialMode = 'login', onClose, onAfterClose, returnFocusRef, onPasskeyNotice }: Props & {
  open: boolean; onAfterClose: () => void
}) {
  const [demoNotice, setDemoNotice] = useState('')
  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={whenClosed(onClose)}
        onOpenChangeComplete={whenClosed(onAfterClose)}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="login-overlay" />
          <Dialog.Viewport className="login-viewport">
            <LoginDialogContent initialMode={initialMode} onClose={onClose} returnFocusRef={returnFocusRef} onPasskeyNotice={onPasskeyNotice} onDemoNotice={setDemoNotice} />
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
      {demoNotice && <NoticeDialog title="デモアカウントのご案内" message={demoNotice} onClose={() => setDemoNotice('')} />}
    </>
  )
}
