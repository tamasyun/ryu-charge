import type { Tables, TablesInsert } from '../../shared/lib/database.types'

export type Faculty = Pick<Tables<'academic_units'>, 'id' | 'name'>
export type DemoRecords = {
  rooms: TablesInsert<'rooms'>
  outlets: TablesInsert<'outlets'>
  reviews: Pick<Tables<'room_reviews'>, 'room_id' | 'comment' | 'rating' | 'image_url'>
  photos: { room_id: string; image_url: string; storage_path: null }
  room_access_posts: { room_id: string; periods: NonNullable<Tables<'room_access_posts'>['periods']> }
}
export type Saved = { id: string; created_at: string; user_id: string }
export type DemoData = {
  userId: string
  nickname: string
  faculty?: Faculty
  likedReviews?: string[]
} & { [K in keyof DemoRecords]: (DemoRecords[K] & Saved)[] }
