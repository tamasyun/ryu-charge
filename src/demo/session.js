export const DEMO_EMAIL = 'demo@example.com'
export const DEMO_NOTICE = 'デモアカウントでログインしました。追加・変更はこのタブだけに保存され、ログアウトすると消えます。'
export const DEMO_STORAGE_KEY = 'ryu-charge:demo-tab:v1'

export function isDemoEmail(email) {
  return typeof email === 'string' && email.trim().toLowerCase() === DEMO_EMAIL
}

// 公開データは保存せず、現在のタブで行った追加・変更だけを持つ。
export function createDemoSession({ storage = () => window.sessionStorage } = {}) {
  const listeners = new Set()
  let cachedRaw = null
  let cachedData = null

  function read() {
    try {
      const raw = storage().getItem(DEMO_STORAGE_KEY)
      if (raw !== cachedRaw) {
        cachedRaw = raw
        cachedData = null
        const data = raw ? JSON.parse(raw) : null
        if (data?.userId && ['rooms', 'outlets', 'reviews', 'photos', 'room_access_posts'].every(key => Array.isArray(data[key]))) {
          cachedData = data
        }
      }
    } catch {
      cachedRaw = null
      cachedData = null
    }
    return cachedData
  }

  function write(data) {
    try {
      const raw = JSON.stringify(data)
      storage().setItem(DEMO_STORAGE_KEY, raw)
      cachedRaw = raw
      cachedData = data
    } catch {
      throw new Error('このタブに保存できませんでした。空き容量や保存設定を確認してください。')
    }
  }

  function requireActive() {
    const data = read()
    if (!data) throw new Error('デモアカウントにログインしてください。')
    return data
  }

  function emit(event) {
    for (const listener of listeners) listener(event)
  }

  const api = {
    isActive: () => Boolean(read()),
    capture() {
      const { userId } = requireActive()
      return () => {
        if (read()?.userId !== userId) {
          throw new Error('ログイン状態が変わりました。もう一度お試しください。')
        }
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getUser() {
      const data = read()
      return data ? {
        id: data.userId, email: DEMO_EMAIL,
        app_metadata: { provider: 'browser-demo' }, user_metadata: { nickname: data.nickname },
      } : null
    },
    isUser(user) {
      return user?.app_metadata?.provider === 'browser-demo' && user.id === read()?.userId
    },
    signOut() {
      storage().removeItem(DEMO_STORAGE_KEY)
      cachedRaw = null
      cachedData = null
      emit('SIGNED_OUT')
    },
  }
  return { api, read, write, requireActive, emit }
}

export const defaultDemoSession = createDemoSession()
export const demoSession = defaultDemoSession.api

export async function loadDemoAccount() {
  return (await import('./account.js')).demoAccount
}

export async function loadActiveDemoAccount() {
  const check = demoSession.capture()
  const account = await loadDemoAccount()
  check()
  return account
}
