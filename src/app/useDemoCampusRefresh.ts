import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth'
import { campusKey } from '../shared/lib/campusQueries'

export function useDemoCampusRefresh() {
  const { authState, isDemo } = useAuth()
  const { userId } = authState.scope
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!isDemo) return undefined

    function refresh() {
      if (document.visibilityState !== 'hidden') {
        void queryClient.invalidateQueries({ queryKey: campusKey(userId) })
      }
    }

    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [userId, isDemo, queryClient])
}
