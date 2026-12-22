import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/AuthContext'
import { campusKey } from '../../lib/campusQueries'
import { setReviewLike } from '../../services/reviewLikes'

export default function ReviewLike({ review, roomId, summary }) {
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
  const label = <><span aria-hidden="true">{liked ? '♥' : '♡'}</span> いいね {count}</>
  if (!canPost || userId === review.user_id) return <span className="review-like">{label}</span>
  return (
    <>
      <button
        type="button"
        className="review-like"
        aria-pressed={liked}
        disabled={change.isPending}
        onClick={() => change.mutate()}
      >
        {label}
      </button>
      {change.isError && <p className="review-error" role="alert">いいねを更新できませんでした。もう一度お試しください。</p>}
    </>
  )
}
