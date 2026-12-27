import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { appAuth } from '../../data/supabase'
import { campusKey } from '../../shared/lib/campusQueries'
import { demoSession } from '../../data/demo/session.ts'
import { useAccount } from '../../features/account'
import { isUniversityEmail, AuthContext, type AuthState } from '../../features/auth'

const INITIAL_SCOPE: AuthState['scope'] = { userId: null }

export default function AuthProvider({ children }: React.PropsWithChildren) {
  const queryClient = useQueryClient()
  const activeScope = useRef(INITIAL_SCOPE)
  const [authState, setAuthState] = useState<AuthState>({
    event: null, ready: false, user: null, scope: INITIAL_SCOPE,
  })

  const applyAuthState = useCallback((event: AuthState['event'], user: AuthState['user']) => {
    const previousScope = activeScope.current
    const userId = user?.id ?? null
    if (previousScope.userId !== userId) {
      activeScope.current = { userId }
      queryClient.removeQueries({ queryKey: campusKey(previousScope.userId) })
      queryClient.removeQueries({ queryKey: ['profile', previousScope.userId] })
    }
    setAuthState({ event, ready: true, user, scope: activeScope.current })
  }, [queryClient])

  useEffect(() => {
    const { data: { subscription } } = appAuth.onAuthStateChange((event: AuthState['event'], session: { user: AuthState['user'] } | null) => {
      applyAuthState(event, session?.user ?? null)
    })
    return () => subscription.unsubscribe()
  }, [applyAuthState])

  const account = useAccount(authState.user)
  const isDemo = demoSession.isUser(authState.user)
  const hasUniversityEmail = isUniversityEmail(authState.user?.email) || isDemo
  const canPost = authState.ready && hasUniversityEmail && account.status === 'ready'

  return (
    <AuthContext.Provider value={{
      authState, ...account, canPost, hasUniversityEmail, isDemo,
      clearAccount: () => applyAuthState('SIGNED_OUT', null),
      // SDK が先に SIGNED_OUT を通知する場合だけ、ログアウト完了処理を許可する。
      isCurrentSession: completion => activeScope.current === authState.scope ||
        (completion === 'sign-out' && activeScope.current.userId === null),
      signOut: appAuth.signOut,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
