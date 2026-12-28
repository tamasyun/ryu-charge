import type { Tables, TablesInsert, TablesUpdate } from '../../shared/lib/database.types'
import { getDataAccess } from '../../data/supabase'
import { fetchAuthors } from '../../data/profiles'

export async function createRoom(record: TablesInsert<'rooms'>) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return demo.add('rooms', [record])
  }
  const { error } = await client.from('rooms').insert(record)
  if (error) throw error
}

export async function createOutlet(record: TablesInsert<'outlets'>) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return demo.add('outlets', [record])
  }
  const { error } = await client.from('outlets').insert(record)
  if (error) throw error
}

export async function changeBuildingRecord(
  table: 'rooms' | 'outlets', id: string, changes: TablesUpdate<'rooms'> | TablesUpdate<'outlets'> | null = null,
) {
  const { client, demo, check } = await getDataAccess()
  if (check) {
    check()
    return demo.changeBuildingRecord(table, id, changes)
  }

  const records = client.from(table)
  const request = changes ? records.update(changes) : records.delete()
  const { data, error } = await request.eq('id', id).select('id')

  if (!changes && table === 'rooms' && error?.code === '23503') {
    throw new Error('利用条件・コンセント・レビュー・写真が登録されている教室は削除できません。')
  }
  if (error) throw error
  if (data?.length !== 1 || data[0].id !== id) {
    throw new Error(table === 'rooms'
      ? '教室を変更できませんでした。編集・削除期限と投稿者を確認してください。'
      : 'コンセントを変更できませんでした。投稿者を確認してください。')
  }
}

type Author = { author_nickname?: string; author_faculty?: string }
type Outlet = Omit<Tables<'outlets'>, 'room_id'> & Author
export type Room = Omit<Tables<'rooms'>, 'building_id'> & Author & { outlets: Outlet[] }
export type Building = Tables<'buildings'> & { rooms: Room[] }

export async function fetchBuildings(): Promise<Building[]> {
  const access = await getDataAccess()
  const { client, demo, check } = access
  const { data, error } = await client
    .from('buildings')
    .select(`
      id, name, latitude, longitude,
      rooms (
        id, name, floor, location_detail, user_id, created_at,
        outlets (id, location_detail, ac_ports, user_id)
      )
    `)
    .order('id')

  if (error) throw error

  const authors = await fetchAuthors((data ?? []).flatMap(building =>
    (building.rooms ?? []).flatMap(room => [room.user_id, ...(room.outlets ?? []).map(outlet => outlet.user_id)])
  ), access)

  const buildings = (data ?? []).map(building => ({
    ...building,
    rooms: (building.rooms ?? [])
      .map(room => ({
        ...room,
        ...authors.get(room.user_id ?? ''),
        outlets: (room.outlets ?? []).map(outlet => ({
          ...outlet, ...authors.get(outlet.user_id ?? ''),
        })),
      }))
      .sort((a, b) =>
        (a.floor ?? 0) - (b.floor ?? 0) || a.name.localeCompare(b.name, 'ja')
      ),
  }))
  check?.()
  return demo ? demo.mergeBuildings(buildings) : buildings
}
