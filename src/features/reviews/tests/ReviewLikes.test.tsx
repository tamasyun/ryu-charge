// @vitest-environment jsdom
import { required } from '../../../../tests/support/required.mts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthContext } from '../../auth/AuthContext'
import { sessionFixture } from '../../../../tests/support/session'
import ReviewLike from '../ReviewLike'
import ReviewList from '../ReviewList'
import RoomReviews from '../RoomReviews'
const getDataAccess = vi.hoisted(() => vi.fn())

vi.mock('../../../data/supabase', () => ({ getDataAccess }))
vi.mock('../reviews', () => ({
  fetchReviews: async () => [{ id: 'review', user_id: 'author', comment: '本文', rating: 4 }],
  checkUserHasReviewed: async () => false,
  deleteReview: vi.fn(),
}))
afterEach(cleanup)

it('keeps reviews readable on failure and refreshes the signed-in count after each write', async () => {
  const eq = vi.fn().mockResolvedValue({ error: null })
  const insert = vi.fn().mockResolvedValueOnce({ error: { code: '42501' } }).mockResolvedValue({ error: null })
  const from = vi.fn(() => ({ insert, delete: () => ({ eq }) }))
  const rpc = vi.fn()
    .mockResolvedValueOnce({ error: new Error('offline') })
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ review_id: 'review', like_count: 1, liked: true }] })
    .mockResolvedValue({ data: [] })
  getDataAccess.mockResolvedValue({ client: { from, rpc } })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const auth = session('viewer')
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <RoomReviews roomId="room" savedInDemo={false} onWrite={vi.fn()} onEdit={vi.fn()} onLogin={vi.fn()} onDeleted={vi.fn()} />
      </AuthContext.Provider>
    </QueryClientProvider>
  )
  const retry = await screen.findByRole<HTMLButtonElement>('button', { name: '再試行' })
  expect(screen.getByText('本文')).toBeTruthy()
  fireEvent.click(retry)
  const like = await screen.findByRole<HTMLButtonElement>('button', { name: 'いいね 0' })
  fireEvent.click(like)
  expect((await screen.findByRole('alert')).textContent).toContain('更新できません')
  expect(like.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(like)
  await waitFor(() => expect(like.getAttribute('aria-pressed')).toBe('true'))
  expect(from).toHaveBeenCalledWith('review_likes')
  expect(insert).toHaveBeenCalledWith({ review_id: 'review' })
  fireEvent.click(like)
  await waitFor(() => expect(like.getAttribute('aria-pressed')).toBe('false'))
  expect(eq).toHaveBeenCalledWith('review_id', 'review')
})

it('orders equal counts by posting time and falls back to newest when likes are unavailable', () => {
  const reviews = Object.freeze([1, 3, 2].map(id => ({
    id: String(id), user_id: null, image_url: null, created_at: `2026-01-0${id}T00:00:00Z`, rating: 4, comment: `投稿${id}`,
  })))
  const client = new QueryClient()
  const auth = session(null)
  const list = (likes: React.ComponentProps<typeof ReviewList>['likes']) => (
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <ReviewList roomId="room" loading={false} failed={false} currentUserId={null} reviews={reviews} likes={likes} />
      </AuthContext.Provider>
    </QueryClientProvider>
  )
  const order = () => screen.getAllByRole('article').map(item => required(item.querySelector('p')).textContent)
  const { rerender } = render(list({ 1: { count: 2, liked: false }, 2: { count: 2, liked: false } }))
  expect(order()).toEqual(['投稿2', '投稿1', '投稿3'])
  rerender(list(undefined))
  expect(order()).toEqual(['投稿3', '投稿2', '投稿1'])
  expect(screen.getByRole<HTMLSelectElement>('combobox').disabled).toBe(true)
})

function session(userId: string | null): React.ContextType<typeof AuthContext> {
  return {
    authState: { event: null, ready: true, scope: { userId }, user: userId ? { id: userId, app_metadata: {}, user_metadata: {} } : null },
    profile: null, status: 'ready', canPost: !!userId, hasUniversityEmail: !!userId, isDemo: false,
    reloadProfile: vi.fn(), updateProfile: vi.fn(), clearAccount: vi.fn(), isCurrentSession: () => true, signOut: vi.fn(),
  }
}

it('does not invalidate the new user’s queries when an earlier like finishes', async () => {
  const pending = Promise.withResolvers<{ error: null }>()
  const insert = vi.fn().mockReturnValue(pending.promise)
  getDataAccess.mockResolvedValue({ client: { from: () => ({ insert }) } })
  const { client, wrapper, session: viewer } = sessionFixture('viewer')
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  render(<ReviewLike roomId="room" review={{ id: 'r', user_id: 'author' }} />, { wrapper })
  const like = screen.getByRole<HTMLButtonElement>('button', { name: 'いいね 0' })
  fireEvent.click(like)
  await waitFor(() => expect(insert).toHaveBeenCalledOnce())
  viewer.isCurrentSession.mockReturnValue(false)
  await act(async () => pending.resolve({ error: null }))
  await waitFor(() => expect(client.isMutating()).toBe(0))
  expect(invalidate).not.toHaveBeenCalled()
})
