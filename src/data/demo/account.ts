import type { DemoData, DemoRecords, Faculty } from './types'
import type { Tables } from '../../shared/lib/database.types'

type Room = Omit<Tables<'rooms'>, 'building_id'>
type Outlet = Omit<Tables<'outlets'>, 'room_id'>

import { roomEditDeadline } from '../../shared/utils/roomEditDeadline.ts'
import { createDemoSession, defaultDemoSession } from './session.ts'

export { DEMO_EMAIL, DEMO_NOTICE, DEMO_STORAGE_KEY, isDemoEmail } from './session.ts'

export function createDemoAccount(options: Parameters<typeof createDemoSession>[0] & { uuid?: () => string } = {}) {
  return createAccount(createDemoSession(options), options.uuid ?? (() => crypto.randomUUID()))
}

function createAccount({ api, read, write, requireActive, emit }: ReturnType<typeof createDemoSession>, uuid: () => string) {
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
    updateFaculty({ id, name }: Faculty) {
      write({ ...requireActive(), faculty: { id, name } })
      return account.profile()
    },
    updateNickname(nickname: string) {
      const data = requireActive()
      write({ ...data, nickname })
      return account.profile()
    },
    rows<K extends keyof DemoData>(table: K) { return requireActive()[table] },
    add<K extends keyof DemoRecords>(table: K, records: (DemoRecords[K] & { id?: string })[]) {
      const data = requireActive()
      const rows = records.map(record => ({
        ...record, id: record.id ?? uuid(), user_id: data.userId,
        created_at: new Date().toISOString(),
      }))
      if (table === 'reviews' && rows.some(row => data.reviews.some(item => 'room_id' in row && item.room_id === row.room_id))) {
        throw new Error('この教室には既にレビューを投稿しています。')
      }
      write({ ...data, [table]: [...data[table], ...rows] })
      return rows
    },
    changeBuildingRecord(table: 'rooms' | 'outlets' | 'room_access_posts', id: string, changes: object | null) {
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
    replaceRows<K extends keyof DemoRecords | 'likedReviews'>(key: K, rows: DemoData[K]) {
      write({ ...requireActive(), [key]: rows })
    },
    mergeBuildings<T extends { id: string; rooms: (Room & { outlets: Outlet[] })[] }>(buildings: T[]) {
      const data = requireActive()
      const author = <R extends object>(row: R) => ({ ...row, ...account.author() })
      return buildings.map(building => ({
        ...building,
        rooms: [...building.rooms, ...data.rooms.filter(room => room.building_id === building.id).map(room => author({
          ...room, floor: room.floor ?? null, location_detail: room.location_detail ?? '', outlets: [],
        }))]
          .map(room => ({
            ...room,
            outlets: [...room.outlets, ...data.outlets.filter(outlet => outlet.room_id === room.id).map(outlet => author({
              ...outlet, ac_ports: outlet.ac_ports ?? null,
            }))],
          }))
          .sort((a, b) => (a.floor ?? 0) - (b.floor ?? 0) || a.name.localeCompare(b.name, 'ja')),
      }))
    },
    author() {
      const { nickname, faculty } = requireActive()
      return { author_nickname: nickname, author_faculty: faculty?.name }
    },
  }
  return account
}

export const demoAccount = createAccount(defaultDemoSession, () => crypto.randomUUID())
