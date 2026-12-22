import { useMemo } from 'react'
import { useMinuteClock } from './useMinuteClock'
import { useQuery } from '@tanstack/react-query'
import { campusKey } from '../lib/campusQueries'
import { fetchCampusHours } from '../services/roomAccess'
import { indexRoomHours, summarizeBuildings } from '../utils/buildingAvailability'

export function useBuildingAvailability(buildings, authState) {
  const enabled = authState.ready && buildings.some(b => b.rooms.some(r => r.outlets.length))
  const now = useMinuteClock(enabled)
  const hours = useQuery({
    // 利用時間の追加・編集・削除時に教室詳細と一緒に再取得する。
    queryKey: campusKey(authState.scope.userId, 'room-access', { campus: true }),
    queryFn: fetchCampusHours,
    select: indexRoomHours,
    enabled,
    refetchOnWindowFocus: true,
    refetchInterval: 5 * 60 * 1000,
  })

  const data = hours.isError ? null : hours.data
  const summaries = useMemo(() => summarizeBuildings(buildings, data, now), [buildings, data, now])
  const hoursMessage = !enabled ? '' : hours.isError ? '利用時間を取得できませんでした。'
    : hours.isPending ? '利用時間を確認中…' : ''
  return { buildings: summaries, hoursMessage }
}
