import type { DemoData } from './types'

type DemoEvent = 'SIGNED_IN' | 'SIGNED_OUT'
type Listener = (event: DemoEvent) => void

function isDemoData(value: unknown): value is DemoData {
  if (!value || typeof value !== 'object') return false
  return 'userId' in value && typeof value.userId === 'string' && !!value.userId &&
    'nickname' in value && typeof value.nickname === 'string' &&
    'rooms' in value && Array.isArray(value.rooms) &&
    'outlets' in value && Array.isArray(value.outlets) &&
    'reviews' in value && Array.isArray(value.reviews) &&
    'photos' in value && Array.isArray(value.photos) &&
    'room_access_posts' in value && Array.isArray(value.room_access_posts)
}

export const DEMO_EMAIL = 'demo@example.com'
export const DEMO_NOTICE = 'デモアカウントでログインしました。追加・変更はこのタブだけに保存され、ログアウトすると消えます。'
export const DEMO_STORAGE_KEY = 'ryu-charge:demo-tab:v1'

export function isDemoEmail(email: unknown) {
  return typeof email === 'string' && email.trim().toLowerCase() === DEMO_EMAIL
}

// 公開データは保存せず、現在のタブで行った追加・変更だけを持つ。
export function createDemoSession({ storage = () => window.sessionStorage }: {
  storage?: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
} = {}) {
  const listeners = new Set<Listener>()
  let cachedRaw: string | null = null
  let cachedData: DemoData | null = null

  function read() {
    try {
      const raw = storage().getItem(DEMO_STORAGE_KEY)
      if (raw !== cachedRaw) {
        cachedRaw = raw
        cachedData = null
        const data: unknown = raw ? JSON.parse(raw) : null
        if (isDemoData(data)) {
          cachedData = data
        }
      }
    } catch {
      cachedRaw = null
      cachedData = null
    }
    return cachedData
  }

  function write(data: DemoData) {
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

  function emit(event: DemoEvent) {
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
    subscribe(listener: Listener) {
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
    isUser(user: { id: string; app_metadata?: { provider?: string } } | null) {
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
