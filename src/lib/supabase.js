import { createProjectClient } from './createSupabaseClient'
import { createAuthStorage } from './authStorage'
import { demoSession, loadDemoAccount } from '../demo/session.js'
import { createAppAuth } from '../demo/auth.js'
import { guardedFetch } from '../demo/network.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`

function browserStorage(name) {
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
export async function clearDeletedAccountSession() {
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } finally {
    authStorage.storage.removeItem(storageKey)
  }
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
export async function getDataAccess() {
  if (!demoSession.isActive()) return normalAccess
  const check = demoSession.capture()
  const demo = await loadDemoAccount()
  check()
  return { client: publicReadClient, demo, check }
}
