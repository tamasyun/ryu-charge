import type { Tables } from '../../shared/lib/database.types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth'
import { campusKey } from '../../shared/lib/campusQueries'
import { setReviewLike } from './reviewLikes'

export default function ReviewLike({ review, roomId, summary }: {
  review: Pick<Tables<'room_reviews'>, 'id' | 'user_id'>
  roomId: string
  summary?: { liked: boolean; count: number }
}) {
  const { authState, canPost, isCurrentSession } = useAuth()
  const { userId } = authState.scope
  const queryClient = useQueryClient()
  const { liked = false, count = 0 } = summary ?? {}
  const change = useMutation({
    mutationFn: () => setReviewLike(review.id, !liked),
    onSuccess: () => {
      if (isCurrentSession()) {
        return queryClient.invalidateQueries({ queryKey: campusKey(userId, 'reviews', 'likes', roomId) })
      }
    },
  })
  const label = (
    <>
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24"
        stroke="currentColor" strokeWidth="1.8" fill={liked ? 'currentColor' : 'none'}>
        <path d="M12 21 3.5 12.5A5.6 5.6 0 0 1 12 5.2a5.6 5.6 0 0 1 8.5 7.3Z" />
      </svg>
      <span className="review-like-label">いいね </span>{count}
    </>
  )
  if (!canPost || userId === review.user_id) return <span className="review-like">{label}</span>
  return (
    <>
      <button
        type="button"
        className="review-like"
        title={liked ? 'いいねを取り消す' : 'いいね'}
        aria-label={`いいね ${count}`}
        aria-pressed={liked}
        disabled={change.isPending}
        onClick={() => change.mutate()}
      >
        {label}
      </button>
      {change.isError && <p className="post-error" role="alert">いいねを更新できませんでした。もう一度お試しください。</p>}
    </>
  )
}
