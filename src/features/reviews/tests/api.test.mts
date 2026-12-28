import { expect, test, vi } from 'vitest'
import { requests, reply } from '../../../../tests/support/rest'
import { checkUserHasReviewed, createReview, deleteReview, fetchReviewOverview, fetchReviews, updateReview } from '../reviews'
import { fetchReviewLikes, setReviewLike } from '../reviewLikes'

test('未ログイン時は投稿確認を送らず、ログイン後は本人と教室で絞る', async () => {
  expect(await checkUserHasReviewed('r', null)).toBe(false)
  expect(requests).toHaveLength(0)
  reply([{ id: 'review' }])
  expect(await checkUserHasReviewed('r', 'me')).toBe(true)
  const params = new URL(requests[0].url).searchParams
  expect(params.get('user_id')).toBe('eq.me')
  expect(params.get('room_id')).toBe('eq.r')
  reply([])
  expect(await checkUserHasReviewed('r', 'me')).toBe(false)
})

test('投稿・編集・削除で書き込み結果を照合する', async () => {
  const fields = { rating: 5, comment: null }
  reply([])
  await createReview({ roomId: 'r', ...fields })
  expect(await requests[0].json()).toEqual({ ...fields, image_url: null, room_id: 'r' })
  reply([{ id: 'a' }])
  await updateReview('a', fields)
  expect(requests[1].method).toBe('PATCH')
  reply([])
  await expect(updateReview('a', fields)).rejects.toThrow('編集できません')
  reply([{ id: 'a', image_url: null }])
  await expect(deleteReview('a')).resolves.toEqual({ imageCleanupPending: false })
  expect(requests[3].method).toBe('DELETE')
})

test('レビュー集計は100件ずつ取得し、古いDBでは投稿から再集計する', async () => {
  expect(await fetchReviewOverview([])).toEqual({})
  expect(requests).toHaveLength(0)
  reply([{ room_id: '0', review_count: '2', rating_total: '7' }])
  reply({ code: 'PGRST205' }, 404)
  reply([{ room_id: '100', rating: 2 }, { room_id: '100', rating: 3 }])
  const overview = await fetchReviewOverview(Array.from({ length: 101 }, (_, i) => String(i)))
  expect(overview).toEqual({ 0: { count: 2, ratingTotal: 7 }, 100: { count: 2, ratingTotal: 5 } })
  expect(new URL(requests[2].url).searchParams.get('room_id')).toBe('in.(100)')
})

test('いいね追加の一意制約だけを冪等な成功とする', async () => {
  reply([{ review_id: 'a', like_count: '2', liked: true }])
  expect(await fetchReviewLikes('r')).toEqual({ a: { count: 2, liked: true } })
  reply({ code: '23505' }, 409)
  await setReviewLike('a', true)
  reply({ code: '23505' }, 409)
  await expect(setReviewLike('a', false)).rejects.toMatchObject({ code: '23505' })
  expect(requests.map(r => r.method)).toEqual(['GET', 'POST', 'DELETE'])
})

test('APIエラーは画面側へ伝える', async () => {
  const fields = { rating: 1, comment: null }
  for (const run of [() => fetchReviews('r'), () => fetchReviewOverview(['r']), () => fetchReviewLikes('r'),
    () => setReviewLike('a', true), () => createReview({ roomId: 'r', ...fields }), () => updateReview('a', fields)]) {
    reply({ code: '42501', message: 'denied' }, 403)
    await expect(run()).rejects.toMatchObject({ code: '42501' })
  }
})

test('集計の欠損行は無視し、旧形式の1000件を越えるデータも集計する', async () => {
  reply([{ room_id: null, review_count: '1', rating_total: '1' }])
  expect(await fetchReviewOverview(['r'])).toEqual({})
  reply({ code: 'PGRST205' }, 404)
  reply(Array.from({ length: 1000 }, () => ({ room_id: 'r', rating: 4 })))
  reply([{ room_id: 'r', rating: 2 }])
  expect(await fetchReviewOverview(['r'])).toEqual({ r: { count: 1001, ratingTotal: 4002 } })
  expect(new URL(requests[3].url).searchParams.get('offset')).toBe('1000')
  reply({ code: 'PGRST205' }, 404)
  reply({ code: '42501' }, 403)
  await expect(fetchReviewOverview(['r'])).rejects.toMatchObject({ code: '42501' })
})

test('投稿済み確認の失敗は記録し、他人の投稿とは判定しない', async () => {
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    reply({ code: '42501' }, 403)
    expect(await checkUserHasReviewed('r', 'student')).toBe(false)
    expect(report).toHaveBeenCalledWith('投稿確認エラー:', expect.objectContaining({ code: '42501' }))
  } finally {
    report.mockRestore()
  }
})

test('投稿者が退会していてもレビュー本文は表示対象に残る', async () => {
  const old = { id: 'a', user_id: null, comment: '入口', rating: 4 }
  reply([old])
  expect(await fetchReviews('r')).toEqual([old])
  expect(requests).toHaveLength(1)
})

test('一覧・集計・旧形式で取得結果が空のときに投稿者を問い合わせない', async () => {
  reply(null)
  expect(await fetchReviews('r')).toEqual([])
  reply(null)
  expect(await fetchReviewOverview(['r'])).toEqual({})
  reply({ code: 'PGRST205' }, 404)
  reply(null)
  expect(await fetchReviewOverview(['r'])).toEqual({})
  expect(requests.map(req => new URL(req.url).pathname.split('/').at(-1))).toEqual([
    'room_reviews', 'room_review_overview', 'room_review_overview', 'room_reviews',
  ])
})

test('いいねの追加と解除で送信する対象を確認し、解除時の権限エラーを伝える', async () => {
  reply(null)
  await setReviewLike('review-1', true)
  expect(await requests[0].json()).toEqual({ review_id: 'review-1' })
  reply(null)
  await setReviewLike('review-1', false)
  expect(requests[1].method).toBe('DELETE')
  expect(new URL(requests[1].url).searchParams.get('review_id')).toBe('eq.review-1')
  reply({ code: '42501' }, 403)
  await expect(setReviewLike('review-2', false)).rejects.toMatchObject({ code: '42501' })
  expect(new URL(requests[2].url).searchParams.get('review_id')).toBe('eq.review-2')
})
