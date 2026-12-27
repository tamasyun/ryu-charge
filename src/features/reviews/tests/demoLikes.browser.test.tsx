import { afterEach, expect, it, vi } from 'vitest'
import { demoAccount } from '../../../data/demo/account'
import { fetchReviewLikes, setReviewLike } from '../reviewLikes'

afterEach(() => {
  demoAccount.signOut()
  vi.restoreAllMocks()
})

it('overlays likes on public counts and drops them when the trial ends', async () => {
  demoAccount.signIn()
  const reads: Request[] = []
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init)
    reads.push(request)
    return Response.json([{ review_id: 'a', like_count: 2, liked: false }])
  })
  await setReviewLike('a', true)
  await setReviewLike('b', true)
  expect(await fetchReviewLikes('r')).toEqual({ a: { count: 3, liked: true }, b: { count: 1, liked: true } })
  await setReviewLike('a', false)
  expect((await fetchReviewLikes('r')).a).toEqual({ count: 2, liked: false })
  demoAccount.signOut()
  expect(await fetchReviewLikes('r')).toEqual({ a: { count: 2, liked: false } })
  expect(reads.map(request => request.method)).toEqual(['GET', 'GET', 'GET'])
})
