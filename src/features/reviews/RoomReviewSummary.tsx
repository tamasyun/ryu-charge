import type { useReviewOverview } from './useReviewOverview'
import { StarIcon } from '../../shared/components/InfoIcons'

type Overview = ReturnType<typeof useReviewOverview>

function reviewOverviewLabel(overview: Overview, buildingId: string, roomId: string) {
  if (overview.buildingId !== buildingId || overview.status === 'loading') {
    return 'レビューを確認中…'
  }
  if (overview.status === 'error') return 'レビュー取得失敗'
  const summary = overview.byRoom[roomId]
  if (!summary) return 'レビューなし'
  return `評価 ${(summary.ratingTotal / summary.count).toFixed(1)}（${summary.count}件）`
}

export default function RoomReviewSummary({ overview, buildingId, roomId }: {
  overview: Overview
  buildingId: string
  roomId: string
}) {
  return <span><StarIcon />{reviewOverviewLabel(overview, buildingId, roomId)}</span>
}
