import { AccountIcon } from '../InfoIcons'
import { isDemoEmail } from '../../demo/session.js'
import { Suspense, useEffect, useId, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { supabase } from '../../lib/supabase'
import { createAccountService } from '../../services/account'
import { createAccountDeletionService } from '../../services/accountDeletion'
import { createPasskeyService, passkeyErrorMessage, supportsPasskeys } from '../../services/passkeys'
import { isValidNickname } from '../../utils/nickname'
import { isAdmin } from '../../services/changeRequests'
import { isUniversityEmail } from '../../utils/universityEmail'
import FacultyField from './FacultyField'
import NicknameField from './NicknameField'
import { lazyFeature } from '../../utils/lazyFeature'
import './LoginDialog.css'
import './AccountSettingsDialog.css'

const Requests = lazyFeature(() => import('../requests/Requests'))
const DeleteAccountForm = lazyFeature(() => import('./DeleteAccountForm'))

const account = createAccountService(supabase)
const passkeys = createPasskeyService(supabase)
const deletion = createAccountDeletionService(supabase)
const titles = { menu: 'アカウント設定', requests: '変更リクエスト', admin: '管理者メニュー', nickname: 'ユーザー名変更', faculty: '所属学部の変更', passkeys: 'パスキー管理', delete: 'アカウント削除' }

function PasskeyRow({ passkey, busy, onRename, onRemove }) {
  const id = useId()
  const [name, setName] = useState(passkey.friendly_name ?? '')
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save(event) {
    event.preventDefault()
    if (await onRename(passkey.id, name)) setEditing(false)
  }

  return <li className="account-passkey">
    <h3>{passkey.friendly_name || 'パスキー'}</h3>
    <small>登録日：{new Date(passkey.created_at).toLocaleDateString('ja-JP')}
      {passkey.last_used_at && ` ／ 最終使用：${new Date(passkey.last_used_at).toLocaleDateString('ja-JP')}`}</small>
    {editing ? <form className="account-form" onSubmit={save}>
      <label htmlFor={id}>パスキーの名前</label>
      <input id={id} value={name} onChange={event => setName(event.target.value)} disabled={busy} placeholder="端末の名前" autoFocus />
      <div className="account-actions">
        <button className="auth-button" disabled={busy || !name.trim()}>名前を保存</button>
        <button className="auth-button" type="button" disabled={busy} onClick={() => setEditing(false)}>キャンセル</button>
      </div>
    </form> : <div className="account-actions">
      <button className="auth-button" disabled={busy || confirmDelete}
        onClick={() => { setName(passkey.friendly_name ?? ''); setEditing(true) }}>名前を変更</button>
      <button className="auth-button" disabled={busy || confirmDelete} onClick={() => setConfirmDelete(true)}>パスキーを削除</button>
    </div>}
    {confirmDelete && <div className="account-confirm">
      <p>このパスキーを削除しますか？</p>
      <div className="account-actions">
        <button className="account-delete-button" disabled={busy} onClick={() => onRemove(passkey.id)}>このパスキーの削除を確定</button>
        <button className="auth-button" disabled={busy} onClick={() => setConfirmDelete(false)}>キャンセル</button>
      </div>
    </div>}
  </li>
}

function SettingsContent({ requestTarget, buildings, refresh, user, profile, deletionOnly, busy, setBusy, onSaved, onDeleted }) {
  const isDemo = isDemoEmail(user.email)
  const [admin, setAdmin] = useState(null)
  const eligible = !isDemo && !deletionOnly && isUniversityEmail(user.email)
  useEffect(() => {
    if (!eligible) return
    let active = true
    isAdmin(user.id).then(value => { if (active) setAdmin(value) })
      .catch(() => { if (active) setAdmin(false) })
    return () => { active = false }
  }, [eligible, user.id])
  const menuItems = isDemo ? ['nickname', 'faculty'] : ['nickname', 'faculty', 'passkeys',
    ...(eligible ? ['requests'] : []), ...(admin ? ['admin'] : []), 'delete']
  const [view, setView] = useState(deletionOnly ? 'delete' : requestTarget ? (requestTarget.admin ? 'admin' : 'requests') : 'menu')
  const [initial, setInitial] = useState(requestTarget)
  const titleRef = useRef(null)
  const [faculty, setFaculty] = useState(null)
  const [nickname, setNickname] = useState(profile.nickname)
  const [items, setItems] = useState(null)
  const [passkeyError, setPasskeyError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    titleRef.current?.focus()
  }, [view])

  useEffect(() => {
    if (isDemo) return undefined
    let active = true
    deletion.status().then(data => { if (active) setPending(Boolean(data?.pending)) }).catch(() => {
      // 削除用サーバーが未配備でも、名前変更・パスキー管理は利用できる。
    })
    return () => { active = false }
  }, [isDemo])

  useEffect(() => {
    if (view !== 'passkeys') return undefined
    let active = true
    passkeys.list().then(data => { if (active) setItems(data) }).catch(() => {
      if (active) setPasskeyError('パスキー一覧を取得できませんでした。')
    })
    return () => { active = false }
  }, [view])

  function navigate(next) {
    setError('')
    setNotice('')
    setPasskeyError('')
    setFaculty(null)
    setInitial(null)
    setView(next)
  }

  async function saveNickname(event) {
    event.preventDefault()
    if (busy || pending) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const updated = await account.updateNickname(user, nickname)
      setNickname(updated.nickname)
      onSaved(updated)
      setNotice('ユーザー名を保存しました。')
    } catch {
      setError('ユーザー名を保存できませんでした。もう一度お試しください。')
    } finally { setBusy(false) }
  }

  async function saveFaculty(event) {
    event.preventDefault()
    if (busy || pending || !faculty || faculty.id === profile.faculty_id) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      onSaved(await account.updateFaculty(user, faculty))
      setFaculty(null)
      setNotice('所属学部を保存しました。')
    } catch {
      setError('所属学部を保存できませんでした。もう一度お試しください。')
    } finally { setBusy(false) }
  }

  async function changePasskey(action, message) {
    if (busy || pending) return false
    setBusy(true)
    setPasskeyError('')
    setNotice('')
    try {
      // 登録ボタンから余分な事前通信をせず、標準のWebAuthn画面を直接開く。
      await action()
      setItems(await passkeys.list())
      setNotice(message)
      return true
    } catch (error) {
      setPasskeyError(passkeyErrorMessage(error))
      return false
    } finally { setBusy(false) }
  }

  return <>
    <div className="login-dialog-header">
      <div className="account-title">
        {!deletionOnly && view !== 'menu' && <button type="button" className="account-back" disabled={busy}
          aria-label="アカウント設定に戻る" onClick={() => navigate('menu')}>‹</button>}
        <Dialog.Title ref={titleRef} tabIndex={-1}>{titles[view]}</Dialog.Title>
      </div>
      <Dialog.Close className="login-close" disabled={busy} aria-label="閉じる">×</Dialog.Close>
    </div>
    {pending && <p className="login-error" role="alert">削除処理が途中です。「アカウント削除」から再試行してください。</p>}
    {view === 'menu' && <nav className="account-menu" aria-label="アカウント設定の項目">
      {menuItems.map(item => <button key={item} type="button"
        disabled={busy || (pending && item !== 'delete')} className={item === 'delete' ? 'account-menu-danger' : ''}
        onClick={() => navigate(item)}>
        <AccountIcon name={item} />{titles[item]}<span aria-hidden="true">›</span>
      </button>)}
    </nav>}
    {eligible && !pending && (view === 'requests' || view === 'admin') && (
      view === 'admin' && !admin
        ? <p role="status">{admin === null ? '確認中…' : '管理者権限を確認できません。'}</p>
        : <Suspense fallback={<p role="status">読み込み中…</p>}>
          <Requests admin={view === 'admin'} initial={initial} userId={user.id} buildings={buildings}
            refresh={refresh} busy={busy} setBusy={setBusy} />
        </Suspense>
    )}
    {view === 'nickname' && <section className="account-section" aria-label="ユーザー名変更">
      <form className="account-form" onSubmit={saveNickname}>
        <NicknameField value={nickname} onChange={setNickname} disabled={busy || pending} />
        <button className="login-submit" disabled={busy || pending || !isValidNickname(nickname)}>ユーザー名を保存</button>
      </form>
      {error && <p className="login-error" role="alert">{error}</p>}
    </section>}
    {view === 'faculty' && <section className="account-section" aria-label="所属学部の変更">
      <form className="account-form" onSubmit={saveFaculty}>
        <FacultyField value={faculty?.id ?? profile.faculty_id ?? ''} demo={isDemo}
          onChange={value => { setFaculty(value); setNotice(''); setError('') }} disabled={busy || pending} />
        <button className="login-submit" disabled={busy || pending || !faculty || faculty.id === profile.faculty_id}>所属学部を保存</button>
      </form>
      {error && <p className="login-error" role="alert">{error}</p>}
    </section>}
    {view === 'passkeys' && <section className="account-section" aria-label="パスキー管理">
      <button className="auth-button" disabled={busy || pending || !supportsPasskeys()}
        onClick={() => changePasskey(() => passkeys.register(), 'パスキーを登録しました。')}>
        パスキーを登録
      </button>
      {!supportsPasskeys() && <p>この環境ではパスキーを利用できません。</p>}
      {items?.length === 0 && <p>登録済みのパスキーはありません。</p>}
      {items === null && !passkeyError && <p role="status">読み込み中...</p>}
      <ul className="account-passkeys">
        {(items ?? []).map(item => <PasskeyRow key={item.id} passkey={item} busy={busy || pending}
          onRename={(id, name) => changePasskey(() => passkeys.rename(id, name), 'パスキーの名前を保存しました。')}
          onRemove={id => changePasskey(() => passkeys.remove(id), 'パスキーを削除しました。')} />)}
      </ul>
      {passkeyError && <p className="login-error" role="alert">{passkeyError}</p>}
      {passkeyError && <button className="auth-button" disabled={busy || pending}
        onClick={() => changePasskey(() => Promise.resolve(), '一覧を更新しました。')}>一覧を再取得</button>}
    </section>}
    {notice && <p role="status" className="login-notice">{notice}</p>}
    {view === 'delete' && (
      <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
        <DeleteAccountForm user={user} busy={busy} setBusy={setBusy} onDeleted={onDeleted} onPending={() => setPending(true)} />
      </Suspense>
    )}
  </>
}

export default function AccountSettingsDialog({ open, requestTarget, buildings, refresh, user, profile, deletionOnly = false, onClose, onSaved, onDeleted, returnFocusRef }) {
  const [busy, setBusy] = useState(false)
  return <Dialog.Root open={open} onOpenChange={next => { if (!next && !busy) onClose() }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="login-overlay" />
      <Dialog.Viewport className="login-viewport">
        <Dialog.Popup className="login-dialog account-dialog" finalFocus={returnFocusRef} aria-describedby={undefined}>
          <SettingsContent requestTarget={requestTarget} buildings={buildings} refresh={refresh} deletionOnly={deletionOnly} user={user} profile={profile} busy={busy} setBusy={setBusy} onSaved={onSaved} onDeleted={onDeleted} />
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  </Dialog.Root>
}
