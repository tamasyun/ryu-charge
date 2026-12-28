import { setDemoReviewLike } from './demoReviews'
import { getDataAccess } from '../../data/supabase'

export async function fetchReviewLikes(roomId: string) {
  const { client, demo, check } = await getDataAccess()
  const { data, error } = await client.rpc('review_like_counts', { p_room_id: roomId }, { get: true })
  check?.()
  if (error) throw error
  const likes = Object.fromEntries(data.map(row => [
    row.review_id, { count: Number(row.like_count), liked: row.liked },
  ]))
  for (const id of demo?.rows('likedReviews') ?? []) {
    likes[id] = { count: (likes[id]?.count ?? 0) + 1, liked: true }
  }
  return likes
}

export async function setReviewLike(reviewId: string, liked: boolean) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return setDemoReviewLike(demo, reviewId, liked)
  }
  const table = client.from('review_likes')
  if (liked) {
    const { error } = await table.insert({ review_id: reviewId })
    // 既に登録済みなら希望の状態に達している。
    if (error && error.code !== '23505') throw error
    return
  }
  const { error } = await table.delete().eq('review_id', reviewId)
  if (error) throw error
}
