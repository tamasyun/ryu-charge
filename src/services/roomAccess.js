import { getDataAccess } from '../lib/supabase'
import { fetchAuthors } from './profiles'

export async function fetchAcademicUnits(client) {
  client ??= (await getDataAccess()).client
  const { data, error } = await client.from('academic_units')
    .select('id, parent_id, name').order('sort_order').order('id')
  if (error) throw error
  return data ?? []
}

const legacyFields = 'id, room_id, created_at, weekdays, starts_at, ends_at'
const schemaMissing = error => ['PGRST204', '42703'].includes(error?.code)

async function loadAccessPosts(access, roomId) {
  const baseFields = roomId == null ? legacyFields : legacyFields + ', user_id'
  const { client, demo, check } = access
  const publicPosts = []
  let fields = baseFields + ', periods'
  const size = 100
  for (let offset = 0; ; offset += size) {
    const load = columns => {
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
    publicPosts.push(...(data ?? []))
    if ((data?.length ?? 0) < size) break
  }

  const localPosts = demo ? demo.rows('room_access_posts').filter(post => roomId == null || post.room_id === roomId) : []
  return [...localPosts, ...publicPosts]
}

// 地図では投稿者を取得せず、全教室の利用時間をまとめて読む。
export async function fetchCampusHours() {
  return loadAccessPosts(await getDataAccess(), null)
}

export async function fetchRoomAccess(roomId) {
  const access = await getDataAccess()
  const posts = await loadAccessPosts(access, roomId)
  if (!posts.length) return { posts }
  const authors = await fetchAuthors(posts.map(post => post.user_id), access)
  access.check?.()
  return { posts: posts.map(post => ({ ...post, ...authors.get(post.user_id) })) }
}

export async function saveRoomAccess(record, id = null) {
  const { client, demo, check } = await getDataAccess()
  if (!record.periods?.length) throw new Error('時間帯を1つ以上設定してください。')
  if (demo) {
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
  if (data?.length !== 1) throw new Error('教室の情報を保存できませんでした。投稿者を確認してください。')
  check?.()
}

export async function deleteRoomAccess(id) {
  const { client, demo, check } = await getDataAccess()
  if (demo) {
    check()
    return demo.changeBuildingRecord('room_access_posts', id, null)
  }

  const { data, error } = await client.from('room_access_posts').delete().eq('id', id).select('id')
  if (error) throw error
  if (data?.length !== 1 || data[0].id !== id) {
    throw new Error('教室の情報を削除できませんでした。投稿者を確認してください。')
  }
}
