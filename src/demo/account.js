import { roomEditDeadline } from '../utils/roomEditDeadline.js'
import { ROOM_ACCESS_ALREADY_REGISTERED } from '../utils/roomAccess.js'
import { createDemoSession, defaultDemoSession } from './session.js'

export { DEMO_EMAIL, DEMO_NOTICE, DEMO_STORAGE_KEY, isDemoEmail } from './session.js'

export function createDemoAccount(options = {}) {
  return createAccount(createDemoSession(options), options.uuid ?? (() => crypto.randomUUID()))
}

function createAccount({ api, read, write, requireActive, emit }, uuid) {
  const account = {
    ...api,
    signIn() {
      if (!read()) {
        write({
          userId: uuid(), nickname: 'デモアカウント',
          rooms: [], outlets: [], reviews: [], photos: [], room_access_posts: [],
        })
        emit('SIGNED_IN')
      }
      return { user: api.getUser() }
    },
    profile() {
      const data = requireActive()
      return { id: data.userId, nickname: data.nickname, faculty_id: data.faculty?.id, faculty: data.faculty }
    },
    updateFaculty({ id, name }) {
      write({ ...requireActive(), faculty: { id, name } })
      return account.profile()
    },
    updateNickname(nickname) {
      const data = requireActive()
      write({ ...data, nickname })
      return account.profile()
    },
    rows(table) { return requireActive()[table] },
    add(table, records) {
      const data = requireActive()
      const rows = records.map(record => ({
        ...record, id: record.id ?? uuid(), user_id: data.userId,
        created_at: new Date().toISOString(),
      }))
      if (table === 'reviews' && rows.some(row => data.reviews.some(item => item.room_id === row.room_id))) {
        throw new Error('この教室には既にレビューを投稿しています。')
      }
      if (table === 'room_access_posts') {
        const roomIds = new Set(data.room_access_posts.map(post => post.room_id))
        for (const row of rows) {
          if (roomIds.has(row.room_id)) throw new Error(ROOM_ACCESS_ALREADY_REGISTERED)
          roomIds.add(row.room_id)
        }
      }
      write({ ...data, [table]: [...data[table], ...rows] })
      return rows
    },
    changeBuildingRecord(table, id, changes) {
      const data = requireActive()
      const row = data[table].find(item => item.id === id && item.user_id === data.userId)
      if (!row) throw new Error('自分が追加した情報だけ変更できます。')

      if (table === 'rooms') {
        if (!(roomEditDeadline(row.created_at) > Date.now())) {
          throw new Error('教室の編集・削除期限が過ぎています。')
        }
        if (!changes && [data.outlets, data.reviews, data.photos, data.room_access_posts].some(rows => rows.some(item => item.room_id === id))) {
          throw new Error('利用条件・コンセント・レビュー・写真が登録されている教室は削除できません。')
        }
      }

      const rows = changes
        ? data[table].map(item => item === row ? { ...row, ...changes } : item)
        : data[table].filter(item => item !== row)
      write({ ...data, [table]: rows })
    },
    updateReview(id, { rating, comment }) {
      const data = requireActive()
      const current = data.reviews.find(row => row.id === id && row.user_id === data.userId)
      if (!current) throw new Error('自分が追加したレビューだけ編集できます。')
      const updated = { ...current, rating, comment }
      const reviews = data.reviews.map(row => row === current ? updated : row)
      write({ ...data, reviews })
      return { ...updated, ...account.author() }
    },
    removeReview(id) {
      const data = requireActive()
      if (!data.reviews.some(row => row.id === id)) throw new Error('自分が追加したレビューだけ削除できます。')
      write({ ...data, reviews: data.reviews.filter(row => row.id !== id) })
      return { imageCleanupPending: false }
    },
    mergeBuildings(buildings) {
      const data = requireActive()
      const author = row => ({ ...row, ...account.author() })
      return buildings.map(building => ({
        ...building,
        rooms: [...(building.rooms ?? []), ...data.rooms.filter(room => room.building_id === building.id).map(author)]
          .map(room => ({
            ...room,
            outlets: [...(room.outlets ?? []), ...data.outlets.filter(outlet => outlet.room_id === room.id).map(author)],
          }))
          .sort((a, b) => (a.floor ?? 0) - (b.floor ?? 0) || a.name.localeCompare(b.name, 'ja')),
      }))
    },
    author() {
      const { nickname, faculty } = requireActive()
      return { author_nickname: nickname, author_faculty: faculty?.name }
    },
    reviews(roomId) {
      const data = requireActive()
      return data.reviews.filter(row => row.room_id === roomId).map(row => ({ ...row, ...account.author() }))
    },
  }
  return account
}

export const demoAccount = createAccount(defaultDemoSession, () => crypto.randomUUID())
