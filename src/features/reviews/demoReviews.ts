import type { createDemoAccount } from '../../data/demo/account'
import type { DemoRecords } from '../../data/demo/types'

type Demo = ReturnType<typeof createDemoAccount>

export function demoReviews(demo: Demo, roomId: string) {
  return demo.rows('reviews').filter(row => row.room_id === roomId).map(row => ({ ...row, ...demo.author() }))
}

export function updateDemoReview(demo: Demo, id: string, { rating, comment }: Pick<DemoRecords['reviews'], 'rating' | 'comment'>) {
  const rows = demo.rows('reviews')
  const current = rows.find(row => row.id === id && row.user_id === demo.rows('userId'))
  if (!current) throw new Error('自分が追加したレビューだけ編集できます。')
  const updated = { ...current, rating, comment }
  demo.replaceRows('reviews', rows.map(row => row === current ? updated : row))
  return { ...updated, ...demo.author() }
}

export function setDemoReviewLike(demo: Demo, id: string, liked: boolean) {
  if (demo.rows('reviews').some(row => row.id === id)) throw new Error('自分のレビューにはいいねできません。')
  const ids = new Set(demo.rows('likedReviews'))
  if (liked) ids.add(id)
  else ids.delete(id)
  demo.replaceRows('likedReviews', [...ids])
}

export function removeDemoReview(demo: Demo, id: string) {
  const rows = demo.rows('reviews')
  if (!rows.some(row => row.id === id && row.user_id === demo.rows('userId'))) {
    throw new Error('自分が追加したレビューだけ削除できます。')
  }
  demo.replaceRows('reviews', rows.filter(row => row.id !== id))
  return { imageCleanupPending: false }
}
