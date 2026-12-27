import { createProjectClient } from '../shared/lib/createSupabaseClient'
import { createAuthStorage } from '../features/auth'
import { loadDemoAccount } from './demo/load'
import { demoSession } from './demo/session.ts'
import { createAppAuth } from './demo/auth.ts'
import { guardedFetch } from './demo/network.ts'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`

function browserStorage(name: 'localStorage' | 'sessionStorage') {
  try {
    return window[name]
  } catch {
    return null
  }
}

const authStorage = createAuthStorage(
  storageKey,
  browserStorage('localStorage'),
  browserStorage('sessionStorage')
)

export const setKeepSignedIn = authStorage.setKeepSignedIn

// Authユーザー削除後、サーバーへのsignOutが失敗しても保存済みセッションを除去する。
export async function clearDeletedAccountSession(userId: string) {
  const { data: { session } } = await supabase.auth.getSession()
  if (session && session.user.id !== userId) return false
  const before = authStorage.storage.getItem(storageKey)
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } finally {
    // 別タブの再ログインで保存先が更新されていたら、新しいセッションを残す。
    if (authStorage.storage.getItem(storageKey) === before) authStorage.storage.removeItem(storageKey)
  }
  return true
}

export const supabase = createProjectClient(
  supabaseUrl,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    global: { fetch: guardedFetch({ isDemo: demoSession.isActive }) },
    auth: {
      // supabase-js 2.117以降、パスキーAPIは既定で有効（experimental.passkeyは非推奨）。
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey,
      storage: authStorage.storage,
    },
  }
)

const publicReadClient = createProjectClient(supabaseUrl, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ryu-charge-public-reader' },
  global: { fetch: guardedFetch({ readOnly: true }) },
})

export const appAuth = createAppAuth(supabase.auth, demoSession)
const normalAccess = { client: supabase, demo: null, check: null }

// 操作の開始時に接続先を確定する。読み取り中にデモを終了した場合は結果を破棄する。
type DataAccess = typeof normalAccess | {
  client: typeof publicReadClient
  demo: Awaited<ReturnType<typeof loadDemoAccount>>
  check: () => void
}

export async function getDataAccess(): Promise<DataAccess> {
  if (!demoSession.isActive()) return normalAccess
  const check = demoSession.capture()
  const demo = await loadDemoAccount()
  check()
  return { client: publicReadClient, demo, check }
}
