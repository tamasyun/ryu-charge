import type { Review } from './useCampusReviews'
import ReviewLike from './ReviewLike'
import { StarIcon } from '../../shared/components/InfoIcons'
import { useRef, useState } from 'react'
import { DeleteConfirmation } from '../../shared/components/PostDialogs'
import { PhotoViewer } from '../photos/ui'
import PostActionsMenu from '../../shared/components/PostActionsMenu'
import { deleteReview } from './reviews'
import { authorLabel } from '../../shared/utils/nickname'

export default function ReviewList({ reviews = [], roomId, likes, loading, failed, currentUserId, onEdit, onDeleted }: {
  reviews?: readonly Review[]
  roomId: string
  likes?: Record<string, { count: number; liked: boolean }>
  loading: boolean
  failed: boolean
  currentUserId: string | null
  onEdit?: (review: Review) => void
  onDeleted?: () => void
}) {
  const [sort, setSort] = useState('likes')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)

  async function handleDelete(reviewId: string) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await deleteReview(reviewId)
      onDeleted?.()
      if (result?.imageCleanupPending) setNotice('レビューを削除しました。写真ファイルの回収は確認待ちです。')
    } catch (error) {
      setError(`レビューを削除できませんでした。${error instanceof Error ? error.message : ''}`)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  if (loading) return <p>レビューを読み込み中...</p>
  if (failed) return <p className="post-error" role="alert">レビューを取得できませんでした。</p>

  const order = likes ? sort : 'newest'
  const sortedReviews = [...reviews].sort((a, b) => {
    if (likes && order === 'likes') {
      const difference = (likes[b.id]?.count ?? 0) - (likes[a.id]?.count ?? 0)
      if (difference) return difference
    }
    return Date.parse(b.created_at) - Date.parse(a.created_at)
  })
  const average = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : null

  return (
    <div className="review-list">
      {error && <p className="post-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {deleting && <DeleteConfirmation
        label="レビュー"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          setDeleting(null)
          void handleDelete(deleting)
        }}
      />}
      <div className="review-summary">
        <span>{average === null ? 'まだレビューはありません。' : <><StarIcon filled /> {average.toFixed(1)} / 5（{reviews.length}件）</>}</span>
        {reviews.length > 0 && (
          <select
            aria-label="レビューの並び順"
            value={order}
            disabled={!likes}
            onChange={event => setSort(event.target.value)}
          >
            <option value="likes">いいね順</option>
            <option value="newest">新着順</option>
          </select>
        )}
      </div>
      {sortedReviews.map(review => (
        <article key={review.id} className="review-item">
          <div className="review-item-header">
            <span className="review-stars" role="img" aria-label={`${review.rating}つ星`}>
              {[1, 2, 3, 4, 5].map(value => <StarIcon key={value} filled={value <= review.rating} />)}
            </span>
            <span className="contributor-name">{authorLabel(review)}</span>
            <div className="review-item-actions">
              <time dateTime={review.created_at}>
                {new Date(review.created_at).toLocaleDateString('ja-JP')}
              </time>
              {currentUserId && review.user_id === currentUserId && (
                <PostActionsMenu
                  label="レビュー"
                  disabled={busy}
                  onEdit={onEdit ? () => onEdit(review) : undefined}
                  onDelete={() => setDeleting(review.id)}
                />
              )}
            </div>
          </div>
          {review.comment && <p>{review.comment}</p>}

          {/* 写真があれば表示 */}
          {review.image_url && (
            <div className="review-photo">
              <PhotoViewer
                photos={[{ src: review.image_url, alt: 'レビュー写真' }]}
                className="review-photo-trigger"
                imageClassName="review-photo-thumbnail"
              />
            </div>
          )}
          {likes && <ReviewLike review={review} roomId={roomId} summary={likes[review.id]} />}
        </article>
      ))}
    </div>
  )
}
