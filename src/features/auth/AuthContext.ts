import type { AuthChangeEvent, User } from '@supabase/supabase-js'
import type { Tables } from '../../shared/lib/database.types'
import { createContext, useContext } from 'react'

// SDK の任意メタデータは検証した値だけを画面や DB に渡す。
export type SessionUser = Pick<User, 'id' | 'email'> & {
  app_metadata: Record<string, unknown> & { provider?: string }
  user_metadata: Record<string, unknown>
}
export type Profile = Pick<Tables<'profiles'>, 'id' | 'nickname'> & {
  faculty_id?: string | null
  faculty?: { name: string } | null
}
export type AuthState = {
  event: AuthChangeEvent | null
  ready: boolean
  user: SessionUser | null
  scope: { userId: string | null }
}
type Session = {
  authState: AuthState
  profile: Profile | null
  status: 'idle' | 'loading' | 'error' | 'ready' | 'missing'
  canPost: boolean
  hasUniversityEmail: boolean
  isDemo: boolean
  reloadProfile: () => void
  updateProfile: (profile: Profile) => void
  clearAccount: () => void
  isCurrentSession: (completion?: 'sign-out') => boolean
  signOut: () => Promise<{ error: Error | null }>
}

export const AuthContext = createContext<Session | null>(null)

export function useAuth() {
  const session = useContext(AuthContext)
  if (!session) throw new Error('AuthProvider がありません')
  return session
}
