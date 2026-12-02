import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { appAuth } from '../lib/supabase'
import { campusKey } from '../lib/campusQueries'
import { demoSession } from '../demo/session.js'
import { useAccount } from '../hooks/useAccount'
import { isUniversityEmail } from '../utils/universityEmail'
import { AuthContext } from './AuthContext'

const INITIAL_SCOPE = { userId: null }

export default function AuthProvider({ children }) {
  const queryClient = useQueryClient()
  const activeScope = useRef(INITIAL_SCOPE)
  const [authState, setAuthState] = useState({
    event: null, ready: false, user: null, scope: INITIAL_SCOPE,
  })

  const applyAuthState = useCallback((event, user) => {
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
    const { data: { subscription } } = appAuth.onAuthStateChange((event, session) => {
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
      isCurrentSession: () => activeScope.current === authState.scope,
      signOut: appAuth.signOut,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
