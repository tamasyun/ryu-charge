import { useQuery, useQueryClient } from '@tanstack/react-query'
import { demoSession } from '../demo/session.js'
import { supabase } from '../lib/supabase'
import { createAccountService } from '../services/account'

const account = createAccountService(supabase)

export function useAccount(user) {
  const queryClient = useQueryClient()
  const userId = user?.id ?? null
  const queryKey = [
    'profile', userId, user?.email, user?.user_metadata?.nickname,
    user?.user_metadata?.faculty_id, user?.app_metadata?.provider,
  ]
  const query = useQuery({
    queryKey,
    queryFn: () => account.loadProfile(user),
    enabled: userId !== null,
  })

  const profile = query.isError ? null : query.data ?? null
  const status = !userId ? 'idle'
    : query.isPending ? 'loading'
    : query.isError ? 'error'
    : profile && (profile.faculty_id || demoSession.isUser(user)) ? 'ready' : 'missing'

  return {
    profile,
    status,
    reloadProfile: query.refetch,
    updateProfile: updated => queryClient.setQueryData(queryKey, updated),
  }
}
