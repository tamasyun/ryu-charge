import { getDataAccess } from '../lib/supabase'

export async function fetchReviewLikes(roomId) {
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

export async function setReviewLike(reviewId, liked) {
  const { client, demo, check } = await getDataAccess()
  if (demo) {
    check()
    return demo.setReviewLike(reviewId, liked)
  }
  const table = client.from('review_likes')
  const { error } = liked
    ? await table.insert({ review_id: reviewId })
    : await table.delete().eq('review_id', reviewId)
  if (error && !(liked && error.code === '23505')) throw error
}
