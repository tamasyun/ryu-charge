import { Suspense } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { lazyFeature } from '../../utils/lazyFeature'

const BuildingRooms = lazyFeature(() => import('./BuildingRooms'))
const BuildingDataForm = lazyFeature(() => import('./BuildingDataForm'))
const RoomReviews = lazyFeature(() => import('../reviews/RoomReviews'))
const ReviewForm = lazyFeature(() => import('../reviews/ReviewForm'))

export function BuildingPostButton({ open, saving, onToggle }) {
  const { authState, hasUniversityEmail, status } = useAuth()
  if (!authState.ready || !authState.user) return null

  let label = open ? 'キャンセル' : '＋ 追加'
  if (!hasUniversityEmail) label = '追加できません'
  else if (status === 'loading') label = '確認中...'
  else if (status === 'missing') label = 'プロフィールを設定'

  return (
    <div className="detail-footer">
      <button type="button" className="add-button" disabled={saving || status === 'loading'} onClick={onToggle}>
        {label}
      </button>
    </div>
  )
}

export default function CampusDetails({
  openRequest, building, room, posts, reviews, roomPhotoProps, reviewOpen, onReview, onRoomLogin,
  onSelectRoom, onClose, onExpand, backToSearch, availabilityFilter,
}) {
  const { authState, canPost } = useAuth()

  if (reviewOpen) {
    const { review } = reviews.editor
    return (
      <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
        <ReviewForm
          key={review?.id ?? room.id}
          roomId={room.id}
          roomName={room.name}
          review={review}
          canPost={canPost}
          onCancel={reviews.closeEditor}
          onSubmitted={reviews.handleSubmitted}
        />
      </Suspense>
    )
  }

  if (posts.isOpen && canPost) {
    return (
      <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
        <BuildingDataForm building={building} {...posts.formProps} />
      </Suspense>
    )
  }

  return (
    <Suspense fallback={<p role="status">教室を読み込み中…</p>}>
      <BuildingRooms
        availabilityFilter={availabilityFilter}
        openRequest={openRequest}
        building={building}
        selectedRoom={room}
        onSelectRoom={onSelectRoom}
        reviewOverview={reviews.overview}
        canPost={canPost}
        userId={authState.user?.id}
        onStartEdit={onExpand}
        onAddRoomAccess={canPost ? () => {
          posts.setMode('room-access')
          posts.setIsOpen(true)
          onExpand()
        } : () => onRoomLogin('room-access')}
        backToSearch={backToSearch}
        onBackToBuildings={onClose}
        {...posts.roomProps}
        {...roomPhotoProps}
        reviews={room && (
          <Suspense fallback={<p role="status">レビューを読み込み中…</p>}>
            <RoomReviews
              roomId={room.id}
              savedInDemo={reviews.savedDemoRoom === room.id}
              onWrite={() => onReview()}
              onEdit={onReview}
              onLogin={() => onRoomLogin('review')}
              onDeleted={reviews.handleDeleted}
            />
          </Suspense>
        )}
      />
    </Suspense>
  )
}
