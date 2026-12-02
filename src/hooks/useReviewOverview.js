import { useQuery } from '@tanstack/react-query'
import { campusKey } from '../lib/campusQueries'
import { fetchReviewOverview } from '../services/reviews'

export function useReviewOverview(building, userId) {
  const roomIds = building?.rooms.map(room => room.id).sort() ?? []
  const query = useQuery({
    queryKey: campusKey(userId, 'reviews', 'overview', roomIds),
    queryFn: () => fetchReviewOverview(roomIds),
    enabled: roomIds.length > 0,
  })

  const status = !roomIds.length ? 'idle' : query.isPending ? 'loading' : query.isError ? 'error' : 'ready'
  return { buildingId: building?.id ?? null, status, byRoom: query.data ?? {} }
}
