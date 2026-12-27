import type { AuthChangeEvent, Session, SupabaseClient } from '@supabase/supabase-js'
import type { demoSession } from './session'

// デモのセッションをSupabaseのJWTや保存領域と混ぜない。
export function createAppAuth(auth: SupabaseClient['auth'], demo: typeof demoSession) {
  return {
    onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | { user: NonNullable<ReturnType<typeof demo.getUser>> } | null) => void) {
      let realSession: Session | null = null
      const unsubscribe = demo.subscribe(event => {
        const user = demo.getUser()
        callback(event, user ? { user } : realSession)
      })
      const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
        realSession = session
        const user = demo.getUser()
        callback(user ? 'SIGNED_IN' : event, user ? { user } : session)
      })
      return { data: { subscription: { unsubscribe() {
        unsubscribe()
        subscription.unsubscribe()
      } } } }
    },
    async getUser() {
      return demo.isActive() ? { data: { user: demo.getUser() }, error: null } : auth.getUser()
    },
    async signOut() {
      if (!demo.isActive()) return auth.signOut()
      demo.signOut()
      return { error: null }
    },
  }
}
