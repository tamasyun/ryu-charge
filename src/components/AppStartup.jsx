import { lazy, Suspense } from 'react'
import { AppErrorBoundary, StartupError } from './StartupError'
import { getEnvironmentErrors } from '../config/clientEnvironment'

const App = lazy(() => import('../App.jsx'))

export default function AppStartup() {
  const errors = getEnvironmentErrors(import.meta.env)
  if (errors.length) {
    return (
      <StartupError title="接続に必要な設定が不足しています">
        <p>開発環境または配信先の環境変数を確認してください。</p>
        <ul>{errors.map(message => <li key={message}>{message}</li>)}</ul>
      </StartupError>
    )
  }
  return (
    <AppErrorBoundary>
      <Suspense fallback={null}><App /></Suspense>
    </AppErrorBoundary>
  )
}
