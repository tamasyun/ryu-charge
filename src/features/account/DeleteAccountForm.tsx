import type { SessionUser } from '../auth'
import type { TurnstileInstance } from '@marsidev/react-turnstile'
import { useAuthBusy } from './useAuthBusy'
import { authFailure } from './authFailure'
import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import SecurityChallenge from './SecurityChallenge'
import { supabase, clearDeletedAccountSession } from '../../data/supabase'
import { createAccountService } from './account'
import { createAccountDeletionService } from './accountDeletion'

const account = createAccountService(supabase)
const deletion = createAccountDeletionService(supabase)
const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? ''

export default function DeleteAccountForm({ user, busy, setBusy: updateBusy, onDeleted, onPending }: {
  user: SessionUser; busy: boolean; setBusy: (busy: boolean) => void
  onDeleted: (confirmed?: boolean) => void; onPending: () => void
}) {
  const id = useId()
  const owner = useRef<string | null>(null)
  useLayoutEffect(() => {
    owner.current = user.id
    return () => { owner.current = null }
  }, [user.id])

  async function finishDeletion(confirmed: boolean) {
    if (owner.current !== user.id) return
    try {
      const cleared = await clearDeletedAccountSession(user.id)
      if (!cleared) return
    } catch {
      // 通信に失敗した場合も、SDK の保存領域は更新前の値に限って消去する。
    }
    onDeleted(confirmed)
  }

  const { isBusy, setBusy } = useAuthBusy(busy, updateBusy)
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [wait, setWait] = useState(0)
  const [proof, setProof] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  const captchaRef = useRef<TurnstileInstance>(null)

  useEffect(() => {
    if (wait <= 0) return undefined
    const timer = window.setTimeout(() => setWait(value => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  function invalidateCaptcha() {
    setCaptchaToken('')
    setError('セキュリティ確認を完了してください。')
  }

  async function sendCode() {
    if (isBusy() || wait > 0) return
    if (siteKey && (!captchaToken || captchaRef.current?.isExpired())) {
      invalidateCaptcha()
      captchaRef.current?.reset()
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    const token = captchaToken
    setCaptchaToken('')
    try {
      await account.sendCode({ email: user.email ?? '', mode: 'login', captchaToken: token })
      setCodeSent(true)
      setCode('')
      setWait(60)
    } catch (cause) {
      const error = authFailure(cause)
      if (error?.code === 'over_email_send_rate_limit') {
        const retrySeconds = /^For security purposes, you can only request this after (\d{1,5}) seconds?\.$/.exec(error.message)?.[1]
        if (retrySeconds) {
          // Supabase truncates the remaining time to whole seconds.
          setWait(Number(retrySeconds) + 1)
          setError('ログイン用と削除用のコードは送信間隔を共有します。表示された時間が過ぎてから送信してください。')
        } else {
          setError('認証メールの送信回数が上限に達しました。時間をおいて再度お試しください。')
        }
      } else if (error?.status === 429) {
        setError('短時間に多くのリクエストがありました。しばらく待ってからお試しください。')
      } else if (error?.code === 'captcha_failed') {
        setError('セキュリティ確認に失敗しました。繰り返し失敗する場合は管理者にお問い合わせください。')
      } else {
        setError('認証コードを送信できませんでした。時間をおいて再度お試しください。')
      }
    } finally {
      captchaRef.current?.reset()
      setBusy(false)
    }
  }

  async function verify(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isBusy() || !/^\d{8}$/.test(code)) return
    setBusy(true)
    setError('')
    try {
      const result = await deletion.verifyCode(code)
      setProof(result.proof)
      setCode('')
      setMessage('本人確認済み（有効期限5分）')
    } catch (cause) {
      const error = authFailure(cause)
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isBusy() || !proof || !acknowledged || confirmation !== '削除する') return
    setBusy(true)
    setError('')
    try {
      await deletion.remove(proof, confirmation)
      await finishDeletion(true)
    } catch (cause) {
      const error = authFailure(cause)
      if (error.code === 'not_authenticated') {
        // 削除成功後の応答喪失もあり得るため、未確認の結果を成功とは表示しない。
        await finishDeletion(false)
        return
      }
      if (error.code === 'reauth_required') {
        setProof(null)
        setCodeSent(false)
      }
      if (error.code === 'deletion_pending') onPending()
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="account-section account-danger" aria-label="アカウント削除">
      <p>アカウントとパスキー、レビュー、写真を削除します。教室・コンセント情報は投稿者名を外して残します。</p>
      {!proof ? <>
        <p><strong className="login-destination">{user.email}</strong>に届く8桁のコードで本人確認します。</p>
        {siteKey && <SecurityChallenge siteKey={siteKey} widgetRef={captchaRef}
          onTokenChange={setCaptchaToken} />}
        <button className="auth-button" type="button" onClick={sendCode}
          disabled={busy || wait > 0 || Boolean(siteKey && !captchaToken)}>
          {wait > 0 ? `${codeSent ? '再送信' : '送信'}まで ${wait}秒` : codeSent ? '削除用コードを再送信' : '削除用コードを送信'}
        </button>
        {codeSent && <form className="account-form" onSubmit={verify}>
          <label htmlFor={`${id}-code`}>削除用の認証コード</label>
          <input id={`${id}-code`} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}"
            maxLength={8} value={code} disabled={busy} required
            onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))} />
          <button className="auth-button" disabled={busy || code.length !== 8}>本人確認を完了する</button>
        </form>}
      </> : <form className="account-form" onSubmit={remove}>
        <p>この操作は取り消せません。</p>
        <label className="login-remember">
          <input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} disabled={busy} />
          <span>削除対象と、設備情報が残ることを確認しました</span>
        </label>
        <label htmlFor={`${id}-confirm`}>最終確認として「削除する」と入力してください</label>
        <input id={`${id}-confirm`} value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} autoComplete="off" />
        <button className="account-delete-button" disabled={busy || !acknowledged || confirmation !== '削除する'}>
          {busy ? '削除処理中...' : 'アカウントを完全に削除する'}
        </button>
      </form>}
      {message && <p role="status" className="login-notice">{message}</p>}
      {error && <p role="alert" className="login-error">{error}</p>}
    </section>
  )
}
