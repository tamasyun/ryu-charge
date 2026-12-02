import { getDataAccess } from '../lib/supabase'
import { academicUnitNames, ROOM_ACCESS_ALREADY_REGISTERED } from '../utils/roomAccess.js'
import { fetchAuthorNames } from './profiles'

export async function fetchAcademicUnits(client) {
  client ??= (await getDataAccess()).client
  const { data, error } = await client.from('academic_units')
    .select('id, parent_id, name').order('sort_order').order('id')
  if (error) throw error
  return data ?? []
}

export async function fetchRegisteredRoomIds(roomIds, access = null) {
  const { client, demo, check } = access ?? await getDataAccess()
  const registered = new Set()

  for (let offset = 0; offset < roomIds.length; offset += 100) {
    const { data, error } = await client.from('room_access_posts')
      .select('room_id').in('room_id', roomIds.slice(offset, offset + 100))
    if (error) throw error
    for (const { room_id } of data ?? []) registered.add(room_id)
  }
  check?.()

  if (demo) {
    const requestedRooms = new Set(roomIds)
    for (const { room_id } of demo.rows('room_access_posts')) {
      if (requestedRooms.has(room_id)) registered.add(room_id)
    }
  }
  return registered
}

export async function fetchRoomAccess(roomId) {
  const access = await getDataAccess()
  const { client, demo, check } = access
  const { data, error } = await client.from('room_access_posts')
    .select('id, room_id, user_id, weekdays, starts_at, ends_at, room_access_audiences(unit_id)')
    .eq('room_id', roomId).order('created_at', { ascending: false })
  // マイグレーション前も既存の教室画面を表示できるようにする。
  if (error && error.code !== 'PGRST205') throw error
  check?.()

  const publicPosts = (data ?? []).map(({ room_access_audiences, ...post }) => ({
    ...post, academic_unit_ids: room_access_audiences.map(({ unit_id }) => unit_id),
  }))
  const localPosts = demo
    ? demo.rows('room_access_posts').filter(post => post.room_id === roomId).slice(0, 1)
    : []
  const posts = publicPosts.length ? publicPosts : localPosts
  if (!posts.length) return { posts, names: new Map() }

  const [units, authorNames] = await Promise.all([
    fetchAcademicUnits(client),
    fetchAuthorNames(posts.map(post => post.user_id), access),
  ])
  check?.()
  return {
    names: academicUnitNames(units),
    posts: posts.map(post => ({ ...post, author_nickname: authorNames.get(post.user_id) })),
  }
}

export async function saveRoomAccess(record, id = null) {
  const access = await getDataAccess()
  const { client, demo, check } = access
  if (demo) {
    if (id) {
      check()
      return demo.changeBuildingRecord('room_access_posts', id, record)
    }
    const registered = await fetchRegisteredRoomIds([record.room_id], access)
    check()
    if (registered.has(record.room_id)) throw new Error(ROOM_ACCESS_ALREADY_REGISTERED)
    return demo.add('room_access_posts', [record])
  }
  const { error } = await client.rpc('save_room_access', {
    p_room_id: record.room_id,
    p_weekdays: record.weekdays,
    p_starts_at: record.starts_at,
    p_ends_at: record.ends_at,
    p_unit_ids: record.academic_unit_ids,
    p_post_id: id,
  })
  if (!id && error?.code === '23505') throw new Error(ROOM_ACCESS_ALREADY_REGISTERED)
  if (error) throw error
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
