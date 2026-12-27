import type { Profile } from '../auth'

import type { RequestTarget } from '../requests'
export type LoginIntent = { type: 'add'; buildingId: string } | { type: 'review' | 'room-access'; roomId: string; buildingId: string }

import { useRef, useState } from 'react'
import { useAuth } from '../auth'

export function useAccountDialogs({ onLoginRequested, onProfileChanged, onAccountDeleted, onError }: {
  onLoginRequested: (intent: LoginIntent | null) => void
  onProfileChanged: (profile: Profile) => void
  onAccountDeleted: () => void
  onError: (message: string) => void
}) {
  const {
    authState, profile, status, reloadProfile, updateProfile, hasUniversityEmail,
    clearAccount, isCurrentSession, signOut,
  } = useAuth()
  const { user } = authState
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginMode, setLoginMode] = useState<'login' | 'signup'>('login')
  const [signingOutScope, setSigningOutScope] = useState<typeof authState.scope | null>(null)
  const signingOut = signingOutScope === authState.scope
  const [requestTarget, setRequestTarget] = useState<RequestTarget | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const loginReturnFocus = useRef<HTMLElement | null>(null)
  const settingsReturnFocus = useRef<HTMLElement | null>(null)

  const [previousAuthState, setPreviousAuthState] = useState(authState)
  if (previousAuthState !== authState) {
    setPreviousAuthState(authState)
    if (authState.event === 'SIGNED_IN') setLoginOpen(false)
    if (previousAuthState.scope !== authState.scope || authState.event === 'SIGNED_OUT') setSettingsOpen(false)
  }

  function openLogin(intent: LoginIntent | null = null, mode: 'login' | 'signup' = 'login') {
    setNotice('')
    loginReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    onLoginRequested(intent)
    if (user) {
      if (status === 'error') reloadProfile()
      return
    }
    setLoginMode(mode)
    setLoginOpen(true)
  }

  function restoreLoginFocus() {
    const target = loginReturnFocus.current?.isConnected
      ? loginReturnFocus.current
      : document.querySelector<HTMLElement>('.auth-button')
    target?.focus()
  }

  function handleProfileSaved(updated: Profile) {
    if (!isCurrentSession()) return
    updateProfile(updated)
    onProfileChanged(updated)
  }

  function handleAccountDeleted(confirmed = true) {
    if (!isCurrentSession('sign-out')) return
    clearAccount()
    setSettingsOpen(false)
    onLoginRequested(null)
    onAccountDeleted()
    setNotice(confirmed ? 'アカウントを削除しました。' : 'セッションが無効になりました。再ログインして削除状態を確認してください。')
  }

  async function handleSignOut() {
    if (signingOut) return
    setSigningOutScope(authState.scope)
    onError('')
    try {
      const { error } = await signOut()
      if (error) throw error
      if (!isCurrentSession('sign-out')) return
      setLoginOpen(false)
      onLoginRequested(null)
      return true
    } catch (error) {
      if (isCurrentSession()) onError(error instanceof Error ? error.message : 'ログアウトに失敗しました。')
    } finally {
      setSigningOutScope(current => current === authState.scope ? null : current)
    }
  }

  return {
    openLogin,
    openRequest: (target: RequestTarget) => {
      settingsReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setRequestTarget(target)
      setSettingsOpen(true)
    },
    headerProps: {
      openLogin,
      onAccountSettings: (event: React.MouseEvent<HTMLButtonElement>) => {
        setRequestTarget(null)
        settingsReturnFocus.current = event.currentTarget
        setSettingsOpen(true)
      },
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
        open: settingsOpen, requestTarget, user, profile, returnFocusRef: settingsReturnFocus,
        deletionOnly: status === 'missing',
        onClose: () => setSettingsOpen(false), onSaved: handleProfileSaved, onDeleted: handleAccountDeleted,
      },
      profileSetup: user && {
        open: hasUniversityEmail && status === 'missing' && !settingsOpen,
        onRequestDeletion: () => setSettingsOpen(true),
        user, profile, onSignOut: handleSignOut, signingOut, onSaved: handleProfileSaved,
      },
      notice,
      profileFailed: Boolean(user && status === 'error'),
    },
  }
}
