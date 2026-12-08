import { useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'

export function useAccountDialogs({ onLoginRequested, onNicknameChanged, onAccountDeleted, onError }) {
  const {
    authState, profile, status, reloadProfile, updateProfile, hasUniversityEmail,
    clearAccount, isCurrentSession, signOut,
  } = useAuth()
  const { user } = authState
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginMode, setLoginMode] = useState('login')
  const [dismissedProfileUserId, setDismissedProfileUserId] = useState(null)
  const [signingOut, setSigningOut] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const loginReturnFocus = useRef(null)
  const settingsReturnFocus = useRef(null)

  const [previousAuthState, setPreviousAuthState] = useState(authState)
  if (previousAuthState !== authState) {
    setPreviousAuthState(authState)
    if (authState.event === 'SIGNED_IN') setLoginOpen(false)
    if (previousAuthState.scope !== authState.scope || authState.event === 'SIGNED_OUT') setSettingsOpen(false)
  }

  function openLogin(intent = null, mode = 'login') {
    setNotice('')
    loginReturnFocus.current = document.activeElement
    onLoginRequested(intent)
    if (user) {
      setDismissedProfileUserId(null)
      if (status === 'error') reloadProfile()
      return
    }
    setLoginMode(mode)
    setLoginOpen(true)
  }

  function restoreLoginFocus() {
    const target = loginReturnFocus.current?.isConnected
      ? loginReturnFocus.current
      : document.querySelector('.auth-button')
    target?.focus()
  }

  function handleNicknameSaved(updated) {
    if (!isCurrentSession()) return
    updateProfile(updated)
    onNicknameChanged(updated)
  }

  function handleAccountDeleted(confirmed = true) {
    clearAccount()
    setSettingsOpen(false)
    onLoginRequested(null)
    onAccountDeleted()
    setNotice(confirmed ? 'アカウントを削除しました。' : 'セッションが無効になりました。再ログインして削除状態を確認してください。')
  }

  async function handleSignOut() {
    if (signingOut) return
    setSigningOut(true)
    onError('')
    try {
      const { error } = await signOut()
      if (error) throw error
      setLoginOpen(false)
      onLoginRequested(null)
    } catch (error) {
      onError(error instanceof Error ? error.message : 'ログアウトに失敗しました。')
    } finally {
      setSigningOut(false)
    }
  }

  return {
    openLogin,
    headerProps: {
      openLogin,
      onAccountSettings: event => {
        settingsReturnFocus.current = event.currentTarget
        setSettingsOpen(true)
      },
      onProfileSetup: () => setDismissedProfileUserId(null),
      signingOut,
      onSignOut: handleSignOut,
    },
    dialogProps: {
      login: {
        open: loginOpen && !user,
        initialMode: loginMode,
        onClose: () => setLoginOpen(false),
        onAfterClose: restoreLoginFocus,
        returnFocusRef: loginReturnFocus,
        onPasskeyNotice: setNotice,
      },
      settings: user && profile && {
        open: settingsOpen, user, profile, returnFocusRef: settingsReturnFocus,
        onClose: () => setSettingsOpen(false), onSaved: handleNicknameSaved, onDeleted: handleAccountDeleted,
      },
      profileSetup: user && {
        open: hasUniversityEmail && status === 'missing' && dismissedProfileUserId !== user.id,
        user, onClose: () => setDismissedProfileUserId(user.id), onSaved: reloadProfile,
      },
      notice,
      profileFailed: Boolean(user && status === 'error'),
    },
  }
}
