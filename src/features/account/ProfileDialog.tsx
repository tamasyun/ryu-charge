import type { Profile, SessionUser } from '../auth'
import { useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { supabase } from '../../data/supabase'
import { createAccountService } from './account'
import NicknameField from './NicknameField'
import FacultyField from './FacultyField'
import './LoginDialog.css'

const account = createAccountService(supabase)

export default function ProfileDialog({ open, user, profile, onRequestDeletion, onSignOut, signingOut, onSaved }: {
  open: boolean; user: SessionUser; profile?: Profile | null; onRequestDeletion: () => void
  onSignOut: () => Promise<boolean | undefined>; signingOut: boolean; onSaved: (profile: Profile) => void
}) {
  const initialName = user.user_metadata?.nickname
  const [nickname, setNickname] = useState(typeof initialName === 'string' ? initialName : '')
  const [faculty, setFaculty] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const disabled = busy || signingOut

  async function handleSave(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || !faculty) return
    setBusy(true)
    setErrorMessage('')
    try {
      const updated = profile
        ? await account.updateFaculty(user, faculty)
        : await account.initializeProfile(user, nickname, faculty.id)
      onSaved(updated)
    } catch {
      setErrorMessage('プロフィールを保存できませんでした。もう一度お試しください。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root open={open}>
      <Dialog.Portal>
        <Dialog.Backdrop className="login-overlay" />
        <Dialog.Viewport className="login-viewport">
          <Dialog.Popup className="login-dialog" aria-describedby={undefined}>
            <div className="login-dialog-header">
              <Dialog.Title>{profile ? '所属学部を設定' : 'プロフィールを設定'}</Dialog.Title>
            </div>
            <form className="login-form" onSubmit={handleSave}>
              {!profile && <NicknameField value={nickname} onChange={setNickname} disabled={disabled} autoFocus />}
              <FacultyField value={faculty?.id ?? ''} onChange={setFaculty} disabled={disabled} />
              <button className="login-submit" type="submit" disabled={disabled || !faculty}>
                {busy ? '保存中...' : '保存して続ける'}
              </button>
              <button className="login-secondary" type="button" disabled={disabled}
                onClick={async () => {
                  if (!await onSignOut()) setErrorMessage('ログアウトできませんでした。もう一度お試しください。')
                }}>ログアウト</button>
              {profile && <button className="login-secondary" type="button" disabled={disabled}
                onClick={onRequestDeletion}>アカウント削除</button>}
              {errorMessage && <p className="login-error" role="alert">{errorMessage}</p>}
            </form>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
