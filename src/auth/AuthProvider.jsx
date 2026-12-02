import { useEffect, useState } from 'react'
import { appAuth } from '../lib/supabase'
import { demoSession } from '../demo/session.js'
import { useAccount } from '../hooks/useAccount'
import { isUniversityEmail } from '../utils/universityEmail'
import { AuthContext } from './AuthContext'

export default function AuthProvider({ children }) {
  const [authState, setAuthState] = useState({ event: null, ready: false, user: null })

  useEffect(() => {
    const { data: { subscription } } = appAuth.onAuthStateChange((event, session) => {
      setAuthState({ event, ready: true, user: session?.user ?? null })
    })
    return () => subscription.unsubscribe()
  }, [])

  const account = useAccount(authState.user)
  const isDemo = demoSession.isUser(authState.user)
  const hasUniversityEmail = isUniversityEmail(authState.user?.email) || isDemo
  const canPost = authState.ready && hasUniversityEmail && account.status === 'ready'

  function clearAccount() {
    setAuthState({ event: 'SIGNED_OUT', ready: true, user: null })
  }

  return (
    <AuthContext.Provider value={{
      authState, ...account, canPost, hasUniversityEmail, isDemo, clearAccount,
      signOut: appAuth.signOut,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
