import type { useAccountDialogs } from './useAccountDialogs'
import { AccountIcon } from '../../shared/components/InfoIcons'
import { useAuth } from '../auth'

export default function AppHeader({ onOverview, openLogin, onAccountSettings, signingOut, onSignOut }: ReturnType<typeof useAccountDialogs>['headerProps'] & { onOverview: () => void }) {
  const { authState, profile, status: profileStatus, reloadProfile, hasUniversityEmail } = useAuth()
  const { user, ready: authReady } = authState
  return (
    <header className="app-header">
      <h1>
        <button type="button" className="brand-button" aria-label="琉CHARGE 地図全体に戻る" onClick={onOverview}>
          <svg viewBox="0 0 24 26" aria-hidden="true"><path d="M14.8 1 4 14.7h7.1L8.9 25 20 11.1h-7.1Z" /></svg>
          琉CHARGE
        </button>
      </h1>
      <div className="auth-header">
        {!authReady ? (
          <span className="auth-status">確認中...</span>
        ) : user ? (
          <>
            {profileStatus === 'ready' && profile ? (
              <button type="button" className="auth-nickname auth-nickname-button" title={profile.nickname}
                aria-label={`${profile.nickname}のアカウント設定`} onClick={onAccountSettings}>
                <AccountIcon name="nickname" />{profile.nickname}
              </button>
            ) : profileStatus === 'error' ? (
              <button type="button" className="auth-button" onClick={reloadProfile}>再試行</button>
            ) : <span className="auth-status">{profileStatus === 'loading' ? '確認中...' : 'ログイン中'}</span>}
            {!hasUniversityEmail && <span className="auth-restricted">大学メール以外は投稿不可</span>}
            <button type="button" className="auth-button" disabled={signingOut} onClick={onSignOut}>
              <AccountIcon name="logout" />{signingOut ? '処理中...' : 'ログアウト'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="auth-button" onClick={() => openLogin()}>ログイン</button>
            <button type="button" className="auth-button" onClick={() => openLogin(null, 'signup')}>新規登録</button>
          </>
        )}
      </div>
    </header>
  )
}
