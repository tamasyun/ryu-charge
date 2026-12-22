import ReviewLike from './ReviewLike'
import { useRef, useState } from 'react'
import { DeleteConfirmation } from '../PostDialogs'
import PhotoViewer from '../photos/PhotoViewer'
import PostActionsMenu from '../PostActionsMenu'
import { deleteReview } from '../../services/reviews'
import { authorLabel } from '../../utils/nickname'

export default function ReviewList({ reviews = [], roomId, likes, loading, failed, currentUserId, onEdit, onDeleted }) {
  const [deleting, setDeleting] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)

  async function handleDelete(reviewId) {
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
      setError(`レビューを削除できませんでした。${error?.message ?? ''}`)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  if (loading) return <p>レビューを読み込み中...</p>
  if (failed) return <p className="review-error" role="alert">レビューを取得できませんでした。</p>

  const average = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : null

  return (
    <div className="review-list">
      {error && <p className="review-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {deleting && <DeleteConfirmation
        label="レビュー"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          setDeleting(null)
          void handleDelete(deleting)
        }}
      />}
      <p className="review-summary">
        {average === null ? 'まだレビューはありません。' : `★ ${average.toFixed(1)} / 5（${reviews.length}件）`}
      </p>
      {reviews.map(review => (
        <article key={review.id} className="review-item">
          <div className="review-item-header">
            <span className="review-stars" aria-label={`${review.rating}つ星`}>
              {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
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
