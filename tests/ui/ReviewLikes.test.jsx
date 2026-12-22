// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthContext } from '../../src/auth/AuthContext'
import ReviewList from '../../src/components/reviews/ReviewList'
import RoomReviews from '../../src/components/reviews/RoomReviews'
import { getDataAccess } from '../../src/lib/supabase'

vi.mock('../../src/lib/supabase', () => ({ getDataAccess: vi.fn() }))
vi.mock('../../src/services/reviews', () => ({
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
  const auth = { authState: { scope: { userId: 'viewer' }, ready: true }, canPost: true, isCurrentSession: () => true }
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <RoomReviews roomId="room" />
      </AuthContext.Provider>
    </QueryClientProvider>
  )
  const retry = await screen.findByRole('button', { name: '再試行' })
  expect(screen.getByText('本文')).toBeTruthy()
  fireEvent.click(retry)
  const like = await screen.findByRole('button', { name: 'いいね 0' })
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
    id, created_at: `2026-01-0${id}T00:00:00Z`, rating: 4, comment: `投稿${id}`,
  })))
  const client = new QueryClient()
  const auth = { authState: { scope: { userId: null } }, canPost: false }
  const list = likes => (
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <ReviewList reviews={reviews} likes={likes} />
      </AuthContext.Provider>
    </QueryClientProvider>
  )
  const order = () => screen.getAllByRole('article').map(item => item.querySelector('p').textContent)
  const { rerender } = render(list({ 1: { count: 2 }, 2: { count: 2 } }))
  expect(order()).toEqual(['投稿2', '投稿1', '投稿3'])
  rerender(list(undefined))
  expect(order()).toEqual(['投稿3', '投稿2', '投稿1'])
  expect(screen.getByRole('combobox').disabled).toBe(true)
})
