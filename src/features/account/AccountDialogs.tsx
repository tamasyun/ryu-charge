import type { useAccountDialogs } from './useAccountDialogs'
import type { RequestBuilding } from '../requests'
import DeferredDialog from './DeferredDialog'
import { lazyFeature } from '../../shared/utils/lazyFeature'

const LoginDialog = lazyFeature(() => import('./LoginDialog'))
const ProfileDialog = lazyFeature(() => import('./ProfileDialog'))
const AccountSettingsDialog = lazyFeature(() => import('./AccountSettingsDialog'))

export default function AccountDialogs({ login, settings, buildings, refresh, profileSetup, notice, profileFailed }: ReturnType<typeof useAccountDialogs>['dialogProps'] & {
  buildings: RequestBuilding[]; refresh: () => Promise<void>
}) {
  return (
    <>
      <DeferredDialog open={login.open} key={login.initialMode}>
        <LoginDialog {...login} />
      </DeferredDialog>
      {settings && <DeferredDialog open={settings.open} key={`settings-${settings.user.id}`}>
        <AccountSettingsDialog {...settings} buildings={buildings} refresh={refresh} />
      </DeferredDialog>}
      {profileSetup && <DeferredDialog open={profileSetup.open} key={profileSetup.user.id}>
        <ProfileDialog {...profileSetup} />
      </DeferredDialog>}
      {notice && <p role="status" className="app-account-notice">{notice}</p>}
      {profileFailed && (
        <p role="alert" className="app-error">プロフィールを取得・保存できませんでした。「再試行」を押してください。</p>
      )}
    </>
  )
}
