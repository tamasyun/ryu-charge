import { useQuery } from '@tanstack/react-query'
import { campusKey } from '../../shared/lib/campusQueries'
import { fetchReviewOverview } from './reviews'

export function useReviewOverview(building: { id: string; rooms: { id: string }[] } | null, userId: string | null) {
  const roomIds = building?.rooms.map(room => room.id).sort() ?? []
  const query = useQuery({
    queryKey: campusKey(userId, 'reviews', 'overview', roomIds),
    queryFn: () => fetchReviewOverview(roomIds),
    enabled: roomIds.length > 0,
  })

  const status = !roomIds.length ? 'idle' : query.isPending ? 'loading' : query.isError ? 'error' : 'ready'
  return { buildingId: building?.id ?? null, status, byRoom: query.data ?? {} }
}
