import DeferredDialog from './DeferredDialog'
import { lazyFeature } from '../../utils/lazyFeature'

const LoginDialog = lazyFeature(() => import('./LoginDialog'))
const ProfileDialog = lazyFeature(() => import('./ProfileDialog'))
const AccountSettingsDialog = lazyFeature(() => import('./AccountSettingsDialog'))

export default function AccountDialogs({ login, settings, buildings, refresh, profileSetup, notice, profileFailed }) {
  return (
    <>
      <DeferredDialog component={LoginDialog} key={login.initialMode} {...login} />
      {settings && <DeferredDialog component={AccountSettingsDialog} key={`settings-${settings.user.id}`} {...settings} buildings={buildings} refresh={refresh} />}
      {profileSetup && <DeferredDialog component={ProfileDialog} key={profileSetup.user.id} {...profileSetup} />}
      {notice && <p role="status" className="app-account-notice">{notice}</p>}
      {profileFailed && (
        <p role="alert" className="app-error">プロフィールを取得・保存できませんでした。「再試行」を押してください。</p>
      )}
    </>
  )
}
