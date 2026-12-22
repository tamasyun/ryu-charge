import { StarIcon } from '../InfoIcons'
import { fetchReviewLikes } from '../../services/reviewLikes'
import { useQuery } from '@tanstack/react-query'
import ReviewList from './ReviewList'
import { useAuth } from '../../auth/AuthContext'
import { campusKey } from '../../lib/campusQueries'
import { checkUserHasReviewed, fetchReviews } from '../../services/reviews'
import './RoomReviews.css'

export default function RoomReviews({ roomId, savedInDemo, onWrite, onEdit, onLogin, onDeleted }) {
  const { authState, canPost, status: profileStatus } = useAuth()
  const { userId } = authState.scope
  const reviews = useQuery({
    queryKey: campusKey(userId, 'reviews', 'list', roomId),
    queryFn: () => fetchReviews(roomId),
  })
  const likes = useQuery({
    queryKey: campusKey(userId, 'reviews', 'likes', roomId),
    queryFn: () => fetchReviewLikes(roomId),
    enabled: Boolean(reviews.data?.length),
  })
  const posted = useQuery({
    queryKey: campusKey(userId, 'reviews', 'posted', roomId),
    queryFn: () => checkUserHasReviewed(roomId, userId),
    enabled: userId !== null,
  })
  const hasReviewed = posted.data === true
  const checking = !authState.ready || profileStatus === 'loading' || (userId !== null && posted.isPending)

  return (
    <section className="room-reviews">
      <div className="room-section-heading">
        <h4><StarIcon />レビュー</h4>
        <button
          type="button"
          className="room-post-button"
          disabled={checking || hasReviewed}
          onClick={canPost ? onWrite : onLogin}
        >
          {checking
            ? '確認中...'
            : !userId
            ? 'ログインして投稿'
            : hasReviewed
            ? 'レビュー済み'
            : 'レビューを投稿'}
        </button>
      </div>
      {savedInDemo && <p className="review-note" role="status">このタブに保存しました。</p>}
      {likes.isError && reviews.data?.length > 0 && (
        <p className="review-error" role="alert">
          いいねを取得できませんでした。<button type="button" onClick={() => likes.refetch()}>再試行</button>
        </p>
      )}
      <ReviewList
        reviews={reviews.data}
        roomId={roomId}
        likes={likes.isError ? undefined : likes.data}
        loading={reviews.isPending}
        failed={reviews.isError}
        currentUserId={userId}
        onEdit={canPost ? onEdit : undefined}
        onDeleted={onDeleted}
      />
    </section>
  )
}
