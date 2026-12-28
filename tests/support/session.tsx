import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'
import { vi } from 'vitest'
import { AuthContext, type AuthState, type useAuth } from '../../src/features/auth/AuthContext'

export function sessionFixture(
  userId: string | null = 'student',
  status: ReturnType<typeof useAuth>['status'] = userId ? 'ready' : 'idle',
  hasUniversityEmail = !!userId,
  isDemo = false,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  const authState: AuthState = {
    event: 'INITIAL_SESSION', ready: true, scope: { userId },
    user: userId ? { id: userId, app_metadata: {}, user_metadata: {} } : null,
  }
  const session = {
    authState, profile: userId && status === 'ready' ? { id: userId, nickname: '学生' } : null,
    status, canPost: hasUniversityEmail && status === 'ready', hasUniversityEmail, isDemo,
    reloadProfile: vi.fn(), updateProfile: vi.fn(), clearAccount: vi.fn(),
    isCurrentSession: vi.fn(() => true), signOut: vi.fn<ReturnType<typeof useAuth>['signOut']>(),
  } satisfies ReturnType<typeof useAuth>
  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={client}>
        <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    )
  }
  return { client, session, wrapper: Wrapper }
}
