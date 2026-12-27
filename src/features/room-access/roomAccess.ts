import type { Period, Schedule } from './utils/weeklyHours'
import type { Tables } from '../../shared/lib/database.types'
import { getDataAccess } from '../../data/supabase'
import { fetchAuthors } from '../../data/profiles'

export async function fetchAcademicUnits(client?: Access['client']) {
  client ??= (await getDataAccess()).client
  const { data, error } = await client.from('academic_units')
    .select('id, parent_id, name').order('sort_order').order('id')
  if (error) throw error
  return data ?? []
}

type Access = Awaited<ReturnType<typeof getDataAccess>>
export type AccessInput = { room_id: string; periods: Period[] }
export type Post = Schedule & Pick<Tables<'room_access_posts'>, 'id' | 'room_id' | 'user_id'>

function isPeriod(value: unknown): value is Period {
  return !!value && typeof value === 'object' &&
    'day' in value && typeof value.day === 'number' && Number.isInteger(value.day) && value.day >= 1 && value.day <= 7 &&
    'available' in value && typeof value.available === 'boolean' &&
    'start' in value && typeof value.start === 'number' && value.start >= 0 &&
    'end' in value && typeof value.end === 'number' && value.end <= 1440 && value.start < value.end &&
    'updatedAt' in value && typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
}

function readPost(value: unknown): Post {
  const invalid = new Error('利用時間の形式が不正です。')
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' ||
      !('room_id' in value) || typeof value.room_id !== 'string') throw invalid
  const row = {
    ...value, id: value.id, room_id: value.room_id,
    user_id: 'user_id' in value && typeof value.user_id === 'string' ? value.user_id : null,
  }
  if ('periods' in value && value.periods != null) {
    if (!Array.isArray(value.periods) || !value.periods.every(isPeriod)) throw invalid
    return { ...row, periods: value.periods }
  }
  if (!('weekdays' in value) || !Array.isArray(value.weekdays) || !value.weekdays.every(Number.isInteger) ||
      !('starts_at' in value) || typeof value.starts_at !== 'string' ||
      !('ends_at' in value) || typeof value.ends_at !== 'string' ||
      !('created_at' in value) || typeof value.created_at !== 'string') throw invalid
  return { ...row, weekdays: value.weekdays, starts_at: value.starts_at, ends_at: value.ends_at, created_at: value.created_at }
}

const legacyFields = 'id, room_id, created_at, weekdays, starts_at, ends_at'
const schemaMissing = (error: { code: string } | null) => ['PGRST204', '42703'].includes(error?.code ?? '')

async function loadAccessPosts(access: Access, roomId: string | null): Promise<Post[]> {
  const baseFields = roomId == null ? legacyFields : legacyFields + ', user_id'
  const { client, demo, check } = access
  const publicPosts: Post[] = []
  let fields = baseFields + ', periods'
  const size = 100
  for (let offset = 0; ; offset += size) {
    const load = (columns: string) => {
      let query = client.from('room_access_posts').select(columns)
      if (roomId != null) query = query.eq('room_id', roomId)
      return query.order('created_at', { ascending: false }).order('id').range(offset, offset + size - 1)
    }
    let { data, error } = await load(fields)
    if (schemaMissing(error) && fields !== baseFields) {
      fields = baseFields
      const fallback = await load(fields)
      data = fallback.data
      error = fallback.error
    }
    if (error?.code === 'PGRST205') break
    if (error) throw error
    check?.()
    publicPosts.push(...(data ?? []).map(readPost))
    if ((data?.length ?? 0) < size) break
  }

  const localPosts = demo ? demo.rows('room_access_posts').map(readPost).filter((post: Post) => roomId == null || post.room_id === roomId) : []
  return [...localPosts, ...publicPosts]
}

// 地図では投稿者を取得せず、全教室の利用時間をまとめて読む。
export async function fetchCampusHours() {
  return loadAccessPosts(await getDataAccess(), null)
}

export async function fetchRoomAccess(roomId: string) {
  const access = await getDataAccess()
  const posts = await loadAccessPosts(access, roomId)
  if (!posts.length) return { posts }
  const authors = await fetchAuthors(posts.map(post => post.user_id), access)
  access.check?.()
  return { posts: posts.map(post => ({ ...post, ...authors.get(post.user_id ?? '') })) }
}

export async function saveRoomAccess(record: AccessInput, id: string | null = null) {
  const { client, demo, check } = await getDataAccess()
  if (!record.periods?.length) throw new Error('時間帯を1つ以上設定してください。')
  if (check) {
    check()
    if (id) return demo.changeBuildingRecord('room_access_posts', id, record)
    return demo.add('room_access_posts', [record])
  }
  // DBで更新日時を決める。クライアントからは操作順と時間帯だけを送る。
  const periods = [...record.periods].sort((a, b) => a.updatedAt - b.updatedAt)
    .map(({ day, available, start, end }) => ({ day, available, start, end }))
  const query = id
    ? client.from('room_access_posts').update({ periods }).eq('id', id).eq('room_id', record.room_id)
    : client.from('room_access_posts').insert({ room_id: record.room_id, periods })
  const { data, error } = await query.select('id')
  if (schemaMissing(error)) throw new Error('曜日別の利用時間を保存するにはDBの更新が必要です。')
  if (error) throw error
  if (data?.length !== 1) throw new Error('利用時間を保存できませんでした。投稿者を確認してください。')
}

export async function deleteRoomAccess(id: string) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return demo.changeBuildingRecord('room_access_posts', id, null)
  }

  const { data, error } = await client.from('room_access_posts').delete().eq('id', id).select('id')
  if (error) throw error
  if (data?.length !== 1 || data[0].id !== id) {
    throw new Error('利用時間を削除できませんでした。投稿者を確認してください。')
  }
}
