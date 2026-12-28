// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { requests, reply } from '../support/rest'
import { demoAccount } from '../../src/data/demo/account'
import { supabase } from '../../src/data/supabase'
import { createAccountService } from '../../src/features/account/account'
import { createRoom, createOutlet, changeBuildingRecord, fetchBuildings } from '../../src/features/campus/buildings'
import { fetchRoomAccess, deleteRoomAccess, saveRoomAccess, fetchCampusHours } from '../../src/features/room-access/roomAccess'
import { createReview, checkUserHasReviewed, deleteReview, fetchReviewOverview, updateReview } from '../../src/features/reviews/reviews'
import { fetchReviewLikes, setReviewLike } from '../../src/features/reviews/reviewLikes'

const room = { id: 'local', building_id: 'b', name: '試用教室' }
const period = { day: 7, start: 60, end: 110, available: true, updatedAt: 1 }

beforeEach(() => { demoAccount.signIn() })
afterEach(() => {
  demoAccount.signOut()
  vi.useRealTimers()
})

it('overlays local edits on a public building but refuses to remove linked rooms and public data', async () => {
  const account = createAccountService(supabase)
  const user = demoAccount.getUser()
  if (!user) throw new Error('デモユーザーがありません')
  await account.updateFaculty(user, { id: 's', name: '理学部' })
  await account.updateNickname(user, '　利用者 ')
  await createRoom(room)
  await createOutlet({ id: 'o', room_id: room.id, location_detail: '入口' })
  await changeBuildingRecord('rooms', room.id, { name: '新しい名前' })
  await changeBuildingRecord('outlets', 'o', { ac_ports: 4 })
  await expect(changeBuildingRecord('rooms', 'public')).rejects.toThrow('自分が追加')
  await expect(changeBuildingRecord('rooms', room.id)).rejects.toThrow('削除できません')
  reply([{ id: 'b', rooms: [{ id: 'public', name: '公開', floor: 2 }] }])
  const [building] = await fetchBuildings()
  expect(building.rooms[0]).toMatchObject({
    name: '新しい名前', author_nickname: '利用者', author_faculty: '理学部',
    outlets: [{ id: 'o', ac_ports: 4, author_nickname: '利用者' }],
  })
  await changeBuildingRecord('outlets', 'o')
  await changeBuildingRecord('rooms', room.id)
  expect(demoAccount.rows('rooms')).toEqual([])
  expect(requests.map(req => req.method)).toEqual(['GET'])
})

it('enforces the edit deadline exactly one week after creation', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const now = Date.now()
  await createRoom(room)
  vi.setSystemTime(now + 7 * 86400000 - 1)
  await changeBuildingRecord('rooms', room.id, { name: '期限内' })
  vi.setSystemTime(now + 7 * 86400000)
  await expect(changeBuildingRecord('rooms', room.id, { name: '期限外' })).rejects.toThrow('期限')
  await expect(changeBuildingRecord('rooms', room.id)).rejects.toThrow('期限')
  expect(demoAccount.rows('rooms')[0].name).toBe('期限内')
  expect(requests).toHaveLength(0)
})

it('keeps local availability scoped by room, and updates both detail and campus results', async () => {
  const [post] = await saveRoomAccess({ room_id: 'r', periods: [period] }) ?? []
  await saveRoomAccess({ room_id: 's', periods: [period] })
  const next = { ...period, available: false }
  await saveRoomAccess({ room_id: 'r', periods: [next] }, post.id)
  reply([])
  const { posts } = await fetchRoomAccess('r')
  expect(posts).toHaveLength(1)
  expect(posts[0]).toMatchObject({ room_id: 'r', periods: [next], author_nickname: 'デモアカウント' })
  reply([])
  expect(await fetchCampusHours()).toHaveLength(2)
  await deleteRoomAccess(post.id)
  reply([])
  expect(await fetchRoomAccess('r')).toEqual({ posts: [] })
  expect(requests.map(req => req.method)).toEqual(['GET', 'GET', 'GET'])
})

it('merges trial ratings and likes without changing public counts or allowing self-likes', async () => {
  const review = await createReview({ roomId: 'r', rating: 2, comment: null })
  if (!review) throw new Error('デモ投稿がありません')
  await updateReview(review.id, { rating: 4, comment: '変更後' })
  expect(await checkUserHasReviewed('r', review.user_id)).toBe(true)
  expect(await checkUserHasReviewed('r', 'other')).toBe(false)
  await expect(updateReview('foreign', { rating: 1, comment: null })).rejects.toThrow('自分')
  await expect(deleteReview('foreign')).rejects.toThrow('自分')
  await expect(setReviewLike(review.id, true)).rejects.toThrow('自分')
  await setReviewLike('public', true)
  await setReviewLike('public', true)
  await setReviewLike('new', true)
  reply([{ review_id: 'public', like_count: 2, liked: false }])
  expect(await fetchReviewLikes('r')).toEqual({ public: { count: 3, liked: true }, new: { count: 1, liked: true } })
  await setReviewLike('new', false)
  reply([{ room_id: 'r', review_count: 1, rating_total: 5 }])
  expect(await fetchReviewOverview(['r'])).toEqual({ r: { count: 2, ratingTotal: 9 } })
  await deleteReview(review.id)
  expect(await checkUserHasReviewed('r', review.user_id)).toBe(false)
  expect(requests.map(req => req.method)).toEqual(['GET', 'GET'])
})
