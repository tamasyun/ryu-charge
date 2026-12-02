export const DEMO_EMAIL = 'demo@example.com'
export const DEMO_NOTICE = 'デモアカウントでログインしました。追加・変更はこのブラウザ内だけに保存され、公開データには反映されません。ブラウザのデータを消すと利用できなくなります。'
export const DEMO_STORAGE_KEY = 'ryu-charge:demo:v1'
export const SESSION_KEY = 'ryu-charge:demo-session:v1'
const LAST_ACCOUNT_KEY = 'ryu-charge:last-account-kind'

export function isDemoEmail(email) {
  return typeof email === 'string' && email.trim().toLowerCase() === DEMO_EMAIL
}

// 公開データのコピーは保存せず、このブラウザで行った追加・変更だけを持つ。
export function createDemoSession({
  storage = () => window.localStorage,
  session = () => window.sessionStorage,
} = {}) {
  const listeners = new Set()
  let generation = 0

  function read() {
    const raw = storage().getItem(DEMO_STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    if (data.version !== 1 || !data.userId || !['rooms', 'outlets', 'reviews', 'photos', 'passkeys'].every(key => Array.isArray(data[key]))) {
      throw new Error('デモの保存データを読み込めませんでした。')
    }
    return { ...data, room_access_posts: data.room_access_posts ?? [] }
  }

  function write(data) {
    try {
      storage().setItem(DEMO_STORAGE_KEY, JSON.stringify(data))
    } catch {
      throw new Error('ブラウザに保存できませんでした。空き容量や保存設定を確認してください。')
    }
  }

  function isActive() {
    try { return session().getItem(SESSION_KEY) === 'active' } catch { return false }
  }

  function rememberAccountKind(kind) {
    try { storage().setItem(LAST_ACCOUNT_KEY, kind) } catch { /* ログイン自体は継続する。 */ }
  }

  function requireActive() {
    if (!isActive()) throw new Error('デモアカウントにログインしてください。')
    const data = read()
    if (!data) throw new Error('デモの保存データがありません。再ログインしてください。')
    return data
  }

  function emit(event) {
    generation += 1
    for (const listener of listeners) listener(event)
  }

  const api = {
    isActive,
    read,
    shouldUsePasskey(email = '') {
      if (isDemoEmail(email)) return true
      if (typeof email !== 'string' || email.trim()) return false
      try {
        // 登録に失敗した場合もデモ側で理由を表示し、通常の認証へ誤って送らない。
        return storage().getItem(LAST_ACCOUNT_KEY) === 'demo' && Boolean(storage().getItem(DEMO_STORAGE_KEY))
      } catch { return false }
    },
    rememberRealSignIn() { rememberAccountKind('real') },
    // 画像処理・パスキー操作中のログアウトやアカウント切替を検出する。
    capture() {
      const { userId } = requireActive()
      const current = generation
      return () => {
        if (generation !== current || requireActive().userId !== userId) {
          throw new Error('ログイン状態が変わりました。もう一度お試しください。')
        }
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getUser() {
      if (!isActive()) return null
      const data = read()
      return data ? {
        id: data.userId, email: DEMO_EMAIL,
        app_metadata: { provider: 'browser-demo' }, user_metadata: { nickname: data.nickname },
      } : null
    },
    isUser(user) {
      return Boolean(isActive() && user?.app_metadata?.provider === 'browser-demo' && user.id === read()?.userId)
    },
    signOut() {
      session().removeItem(SESSION_KEY)
      emit('SIGNED_OUT')
    },
  }
  return { api, read, write, requireActive, rememberAccountKind, emit, storage, session }
}

export const defaultDemoSession = createDemoSession()
export const demoSession = defaultDemoSession.api

export async function loadDemoAccount() {
  return (await import('./account.js')).demoAccount
}

export async function loadActiveDemoAccount() {
  const guard = demoSession.capture()
  const account = await loadDemoAccount()
  guard()
  return account
}
