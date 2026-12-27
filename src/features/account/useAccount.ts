import type { Profile, SessionUser, useAuth } from '../auth'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { demoSession } from '../../data/demo/session.ts'
import { supabase } from '../../data/supabase'
import { createAccountService } from './account'

const account = createAccountService(supabase)

export function useAccount(user: SessionUser | null) {
  const queryClient = useQueryClient()
  const userId = user?.id ?? null
  const queryKey = [
    'profile', userId, user?.email, user?.user_metadata?.nickname,
    user?.user_metadata?.faculty_id, user?.app_metadata?.provider,
  ]
  const query = useQuery({
    queryKey,
    queryFn: () => user ? account.loadProfile(user) : null,
    enabled: userId !== null,
  })

  const profile = query.isError ? null : query.data ?? null
  const status: ReturnType<typeof useAuth>['status'] = !userId ? 'idle'
    : query.isPending ? 'loading'
    : query.isError ? 'error'
    : profile && (profile.faculty_id || demoSession.isUser(user)) ? 'ready' : 'missing'

  return {
    profile,
    status,
    reloadProfile: query.refetch,
    updateProfile: (updated: Profile) => queryClient.setQueryData(queryKey, updated),
  }
}
