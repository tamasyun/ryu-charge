import PhotoViewer from '../photos/PhotoViewer'
import PostActionsMenu from '../PostActionsMenu'
import { deleteReview } from '../../services/reviews'
import { authorLabel } from '../../utils/nickname'

export default function ReviewList({ reviews = [], loading, failed, currentUserId, onEdit, onDeleted }) {
  // 自分のレビューを削除する処理
  async function handleDelete(reviewId) {
    if (!window.confirm('このレビューを削除しますか？')) return

    try {
      const result = await deleteReview(reviewId)
      onDeleted?.()
      if (result?.imageCleanupPending) alert('レビューを削除しました。写真ファイルの回収は確認待ちです。')
    } catch (error) {
      alert('削除に失敗しました: ' + (error?.message || 'エラー'))
    }
  }

  if (loading) return <p>レビューを読み込み中...</p>
  if (failed) return <p className="review-error" role="alert">レビューを取得できませんでした。</p>

  const average = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : null

  return (
    <div className="review-list">
      <p className="review-summary">
        {average === null ? 'まだレビューはありません。' : `★ ${average.toFixed(1)} / 5（${reviews.length}件）`}
      </p>
      {reviews.map(review => (
        <article key={review.id} className="review-item">
          <div className="review-item-header">
            <span className="review-stars" aria-label={`${review.rating}つ星`}>
              {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
            </span>
            <span className="contributor-name">{authorLabel(review.author_nickname)}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <time dateTime={review.created_at}>
                {new Date(review.created_at).toLocaleDateString('ja-JP')}
              </time>
              {currentUserId && review.user_id === currentUserId && (
                <PostActionsMenu
                  label="レビュー"
                  onEdit={onEdit ? () => onEdit(review) : undefined}
                  onDelete={() => handleDelete(review.id)}
                />
              )}
            </div>
          </div>
          {review.comment && <p>{review.comment}</p>}

          {/* 写真があれば表示 */}
          {review.image_url && (
            <div style={{ marginTop: '8px' }}>
              <PhotoViewer
                photos={[{ src: review.image_url, alt: 'レビュー写真' }]}
                className="review-photo-trigger"
                imageClassName="review-photo-thumbnail"
              />
            </div>
          )}
        </article>
      ))}
    </div>
  )
}
