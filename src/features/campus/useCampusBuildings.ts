import type { Building } from './buildings'
import type { Profile } from '../auth'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth'
import { campusKey } from '../../shared/lib/campusQueries'
import { useBuildingAvailability } from '../room-access'
import { fetchBuildings } from './buildings'

export type CampusBuilding = ReturnType<typeof useCampusBuildings>['buildings'][number]

const EMPTY_BUILDINGS: Building[] = []

export function useCampusBuildings({ buildingId, roomId }: { buildingId: string | null; roomId: string | null }) {
  const { authState } = useAuth()
  const queryClient = useQueryClient()
  const queryKey = campusKey(authState.scope.userId, 'buildings')
  const query = useQuery({ queryKey, queryFn: fetchBuildings, enabled: authState.ready })
  const { buildings, hoursMessage } = useBuildingAvailability(query.data ?? EMPTY_BUILDINGS, authState)
  const building = buildings.find(record => record.id === buildingId) ?? null
  const room = building?.rooms.find(record => record.id === roomId) ?? null

  function updateAuthorProfile({ id, nickname, faculty }: Profile) {
    function updateAuthor<T extends { user_id: string | null }>(record: T) {
      return record.user_id === id ? { ...record, author_nickname: nickname, author_faculty: faculty?.name } : record
    }

    queryClient.setQueryData<Building[]>(queryKey, items => items?.map(building => ({
      ...building,
      rooms: building.rooms.map(room => ({
        ...updateAuthor(room),
        outlets: room.outlets.map(updateAuthor),
      })),
    })))
  }

  let selectionError = ''
  if (query.isSuccess && buildingId && !building) selectionError = '指定された建物が見つかりません。'
  if (query.isSuccess && building && roomId && !room) selectionError = '指定された教室が見つかりません。'

  return {
    buildings, building, room, hoursMessage, selectionError, updateAuthorProfile,
    loading: query.isPending,
    error: query.isError ? query.error?.message || '建物を取得できませんでした。' : '',
    refresh: () => queryClient.invalidateQueries({ queryKey }, { throwOnError: true }),
  }
}
