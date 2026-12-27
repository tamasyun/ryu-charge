import type { SupabaseClient } from '@supabase/supabase-js'
import type { ClientDatabase as Database } from '../../shared/lib/clientDatabase'
import type { Tables } from '../../shared/lib/database.types'

type ReviewInput = Pick<Tables<'room_reviews'>, 'rating' | 'comment'>
type Overview = Record<string, { count: number; ratingTotal: number }>

import { demoReviews, updateDemoReview, removeDemoReview } from './demoReviews'
import { getDataAccess } from '../../data/supabase'
import { fetchAuthors } from '../../data/profiles'
import { createPhotoUploader } from '../photos'
import { createReviewDeleter } from './reviewDeletion.ts'

// レビュー一覧取得（image_url を追加）
export async function fetchReviews(roomId: string) {
  const access = await getDataAccess()
  const { client, demo, check } = access
  const { data, error } = await client
    .from('room_reviews')
    .select('id, rating, comment, image_url, user_id, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })

  if (error) throw error
  const authors = await fetchAuthors((data ?? []).map(review => review.user_id), access)
  check?.()
  const local = demo ? demoReviews(demo, roomId) : []
  return [...local.reverse(), ...(data ?? []).map(review => ({ ...review, ...authors.get(review.user_id ?? '') }))]
}

// 写真付きレビューはアップロードからDB登録・失敗時の回収まで一括して扱う。
export async function createReview({ roomId, rating, comment, imageFile = null }: ReviewInput & { roomId: string; imageFile?: File | null }) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    let imageUrl: string | null = null
    if (imageFile) {
      const { prepareDemoPhotos } = await import('../../data/demo/photos.ts')
      const [url] = await prepareDemoPhotos([imageFile])
      imageUrl = url
    }
    check()
    const [review] = demo.add('reviews', [{ room_id: roomId, rating, comment, image_url: imageUrl }])
    return { ...review, ...demo.author() }
  }
  if (imageFile) {
    await createPhotoUploader(client)({
      bucket: 'review-images', folder: 'reviews', files: [imageFile], table: 'room_reviews',
      makeRecord: (_path: string, imageUrl: string) => ({ room_id: roomId, rating, comment, image_url: imageUrl }),
    })
    return
  }
  const { error } = await client.from('room_reviews').insert({
    room_id: roomId, rating, comment, image_url: null,
  })
  if (error) throw error
}

export async function updateReview(id: string, { rating, comment }: ReviewInput) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return updateDemoReview(demo, id, { rating, comment })
  }
  const { data, error } = await client
    .from('room_reviews')
    .update({ rating, comment })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (data?.id !== id) throw new Error('レビューを編集できませんでした。投稿とログイン状態を確認してください。')
}

async function fetchReviewOverviewBeforeMigration(client: SupabaseClient<Database>, roomIds: string[]) {
  const byRoom: Overview = Object.create(null)
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client
      .from('room_reviews')
      .select('room_id, rating')
      .in('room_id', roomIds)
      .order('id')
      .range(offset, offset + pageSize - 1)

    if (error) throw error
    const reviews = data ?? []
    for (const review of reviews) {
      const summary = byRoom[review.room_id] ?? { count: 0, ratingTotal: 0 }
      summary.count += 1
      summary.ratingTotal += review.rating
      byRoom[review.room_id] = summary
    }
    if (reviews.length < pageSize) break
  }

  return byRoom
}

export async function fetchReviewOverview(roomIds: string[]) {
  const byRoom: Overview = Object.create(null)
  if (roomIds.length === 0) return byRoom
  const { client, demo, check } = await getDataAccess()

  for (let offset = 0; offset < roomIds.length; offset += 100) {
    const batch = roomIds.slice(offset, offset + 100)
    const { data, error } = await client.from('room_review_overview')
      .select('room_id,review_count,rating_total').in('room_id', batch)
    if (error?.code === 'PGRST205') {
      Object.assign(byRoom, await fetchReviewOverviewBeforeMigration(client, batch))
      continue
    }
    if (error) throw error
    for (const review of data ?? []) {
      if (review.room_id == null) continue
      byRoom[review.room_id] = { count: Number(review.review_count), ratingTotal: Number(review.rating_total) }
    }
  }

  check?.()
  if (check) {
    for (const review of demo.rows('reviews').filter((row: { room_id: string }) => roomIds.includes(row.room_id))) {
      const summary = byRoom[review.room_id] ?? { count: 0, ratingTotal: 0 }
      summary.count += 1
      summary.ratingTotal += review.rating
      byRoom[review.room_id] = summary
    }
  }

  return byRoom
}

export async function checkUserHasReviewed(roomId: string, userId: string | null) {
  if (!userId) return false
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return demo.getUser()?.id === userId && demoReviews(demo, roomId).length > 0
  }
  const { data, error } = await client
    .from('room_reviews')
    .select('id')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle()

  if (error) {
    console.error('投稿確認エラー:', error)
    return false
  }

  return Boolean(data) // 既にレビューがあれば true、なければ false
}

export async function deleteReview(id: string) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return removeDemoReview(demo, id)
  }
  return createReviewDeleter(client)(id)
}
