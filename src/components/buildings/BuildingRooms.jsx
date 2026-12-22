import { Suspense, useEffect, useRef, useState } from 'react'
import { useRoomDependencies } from '../../hooks/useRoomDependencies'
import RoomAccessList from './RoomAccessList'
import PostActionsMenu from '../PostActionsMenu'
import { DeleteConfirmation } from '../PostDialogs'
import { roomEditDeadline } from '../../utils/roomEditDeadline.js'
import PhotoViewer from '../photos/PhotoViewer'
import { IMAGE_ACCEPT } from '../../utils/imageAccept.js'
import { authorLabel } from '../../utils/nickname'
import { lazyFeature } from '../../utils/lazyFeature'
import '../reviews/RoomReviews.css'

const BuildingDataForm = lazyFeature(() => import('./BuildingDataForm'))

function reviewOverviewLabel(overview, buildingId, roomId) {
  if (overview.buildingId !== buildingId || overview.status === 'loading') {
    return '概要を読み込み中...'
  }
  if (overview.status === 'error') return '概要を取得できませんでした'
  const summary = overview.byRoom[roomId]
  if (!summary) return 'まだレビューはありません'
  return `★ ${(summary.ratingTotal / summary.count).toFixed(1)} ・ レビュー${summary.count}件`
}

const recordLabels = { rooms: '教室', outlets: 'コンセント', room_access_posts: '教室の情報' }

function RoomDetails({
  openRequest, building, room, roomPhotos = {}, canPost, userId, uploadingRoomId, photoProgress,
  onAddPhotos, reviews, onBack, backLabel, onChangeRecord, onStartEdit, roomAccess,
}) {
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [currentTime, setCurrentTime] = useState(Date.now)
  const changeLock = useRef(false)
  const isRoomOwner = Boolean(userId && room.user_id === userId)
  const deadline = roomEditDeadline(room.created_at)
  const canManageRoom = isRoomOwner && deadline > currentTime

  const linked = useRoomDependencies(room, canManageRoom && openRequest, roomAccess?.data)
  const needsDeleteRequest = Boolean(openRequest && (
    !canManageRoom || linked || roomAccess?.data?.posts?.length || roomPhotos[room.id]?.length
  ))
  const target = { buildingId: building.id, roomId: room.id }

  useEffect(() => {
    if (!canManageRoom) return
    const timer = window.setTimeout(() => setCurrentTime(deadline), deadline - Date.now())
    return () => window.clearTimeout(timer)
  }, [canManageRoom, deadline])

  function startEdit(table, id, record) {
    setErrorMessage('')
    setEditing({ table, id, record })
    onStartEdit?.()
  }

  async function changeRecord(table, id, changes = null) {
    if (changeLock.current) return
    const label = recordLabels[table]

    changeLock.current = true
    setSaving(true)
    setErrorMessage('')
    try {
      await onChangeRecord(table, id, changes)
      setEditing(null)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : `${label}を${changes ? '保存' : '削除'}できませんでした。`)
    } finally {
      changeLock.current = false
      setSaving(false)
    }
  }

  const photos = roomPhotos[room.id] ?? []
  const isUploading = uploadingRoomId === room.id
  const editMode = { rooms: 'room', outlets: 'outlet', room_access_posts: 'room-access' }[editing?.table]
  const editRecord = editMode === 'room'
    ? (canManageRoom ? room : null)
    : editMode === 'room-access' ? editing.record
    : room.outlets.find(outlet => outlet.id === editing?.id && outlet.user_id === userId)
  const message = errorMessage && <p className="review-error" role="alert">{errorMessage}</p>

  if (editRecord) {
    return (
      <>
        {message}
        <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
          <BuildingDataForm
            building={building}
            formMode={editMode}
            record={editMode === 'outlet' ? { ...editRecord, room_id: room.id } : editRecord}
            onSubmit={fields => changeRecord(editing.table, editRecord.id, fields)}
            onCancel={() => {
              setEditing(null)
              setErrorMessage('')
            }}
            saving={saving}
          />
        </Suspense>
      </>
    )
  }

  return (
    <div className="room-detail-view">
      {deleting && <DeleteConfirmation
        label={recordLabels[deleting.table]}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          setDeleting(null)
          void changeRecord(deleting.table, deleting.id)
        }}
      />}
      {/* 一覧に戻るボタン */}
      <button
        type="button"
        className="review-back"
        onClick={onBack}
        style={{ marginBottom: '12px' }}
      >
        {backLabel}
      </button>

      <section className="room-detail" style={{ borderTop: 'none', paddingTop: 0 }}>
        <div className="room-detail-heading">
          <h3>
            {room.name}
            {room.floor != null ? `（${room.floor}階）` : ''}
            <span className="contributor-name">追加：{authorLabel(room)}</span>
          </h3>
          {(canManageRoom || openRequest) && (
            <PostActionsMenu
              label="教室"
              disabled={saving}
              onRequest={!canManageRoom && (() => openRequest({ ...target, kind: 'room', action: 'name' }))}
              onRequestDelete={needsDeleteRequest && (() => openRequest({ ...target, kind: 'room', action: 'delete' }))}
              onEdit={canManageRoom && (() => startEdit('rooms', room.id))}
              onDelete={!needsDeleteRequest && (() => setDeleting({ table: 'rooms', id: room.id }))}
            />
          )}
        </div>
        <p>{room.location_detail}</p>
        {message}
        {isRoomOwner && Number.isFinite(deadline) && (
          <p>
            {canManageRoom ? (
              <>編集・削除期限 <time dateTime={new Date(deadline).toISOString()}>
                {new Date(deadline).toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Tokyo' })}
              </time></>
            ) : '教室の編集・削除期限は終了しました。'}
          </p>
        )}

        <div className="room-photo-section">
          <div className="room-photo-list" role="group" aria-label={`${room.name}の写真`} data-base-ui-swipe-ignore>
            <PhotoViewer
              photos={photos.map(photo => ({
                id: photo.id,
                src: photo.image_url,
                alt: `${room.name}のコンセント・教室の写真`,
              }))}
              className="room-photo-item"
              imageClassName="room-photo"
              thumbnailWidth={168}
              thumbnailHeight={126}
            />
            {canPost && (
              <label className={`room-photo-add ${uploadingRoomId != null ? 'is-disabled' : ''}`}>
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M14 5h-3l-2 3H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="12" cy="13" r="3" />
                  <path d="M19 2v6m-3-3h6" strokeLinecap="round" />
                </svg>
                <span>{isUploading ? '追加中...' : '写真を追加'}</span>
                <input
                  type="file"
                  aria-label={`${room.name}に写真を追加`}
                  accept={IMAGE_ACCEPT}
                  multiple
                  disabled={uploadingRoomId != null}
                  onChange={event => {
                    const files = Array.from(event.target.files ?? [])
                    if (files.length > 0) onAddPhotos(room.id, files)
                    event.target.value = ''
                  }}
                />
              </label>
            )}
          </div>
          {isUploading && photoProgress && (
            <p role="status">
              {photoProgress.phase === 'processing' ? '写真を変換中' : photoProgress.phase === 'saving' ? '写真を保存中' : 'アップロード中'}
              ... {photoProgress.current} / {photoProgress.total}枚
            </p>
          )}
        </div>

        {room.outlets.length === 0 ? (
          <p>コンセントは未登録です。</p>
        ) : (
          <ul>
            {room.outlets.map(outlet => (
              <li key={outlet.id}>
                <strong>{outlet.location_detail}</strong>
                <div className="outlet-detail-meta">
                  <div>
                    <span>{outlet.ac_ports == null ? 'AC口数未確認' : `AC ${outlet.ac_ports}口`}</span>
                    <span className="contributor-name">追加：{authorLabel(outlet)}</span>
                  </div>
                  {userId && outlet.user_id === userId ? (
                    <PostActionsMenu
                      label={`コンセント「${outlet.location_detail}」`}
                      disabled={saving}
                      onEdit={() => startEdit('outlets', outlet.id)}
                      onDelete={() => setDeleting({ table: 'outlets', id: outlet.id })}
                    />
                  ) : openRequest && (
                    <PostActionsMenu label={`コンセント「${outlet.location_detail}」`} disabled={saving}
                      onRequest={() => openRequest({ ...target, kind: 'outlet', outletId: outlet.id, action: 'ports' })}
                      onRequestDelete={() => openRequest({ ...target, kind: 'outlet', outletId: outlet.id, action: 'delete' })} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {roomAccess && (
          <RoomAccessList
            userId={userId}
            data={roomAccess.data}
            failed={roomAccess.failed}
            saving={saving}
            onEdit={post => startEdit('room_access_posts', post.id, post)}
            onDelete={id => setDeleting({ table: 'room_access_posts', id })}
          />
        )}
      </section>
      {reviews}
    </div>
  )
}

export default function BuildingRooms({
  building, selectedRoom, onSelectRoom, reviewOverview, onBackToBuildings, backToSearch, ...roomDetails
}) {
  const backLabel = backToSearch ? '← 検索結果に戻る'
    : selectedRoom ? '← 教室一覧に戻る' : '← 建物一覧に戻る'
  if (building.rooms.length === 0) {
    return (
      <div>
        {onBackToBuildings && (
          <button
            type="button"
            className="review-back"
            onClick={onBackToBuildings}
            style={{ marginBottom: '12px' }}
          >
            {backLabel}
          </button>
        )}
        <p style={{ padding: '16px 0', color: 'var(--text)' }}>教室はまだ登録されていません。</p>
      </div>
    )
  }

  if (selectedRoom) {
    return (
      <RoomDetails
        key={selectedRoom.id}
        building={building}
        room={selectedRoom}
        onBack={backToSearch ? onBackToBuildings : () => onSelectRoom(null)}
        backLabel={backLabel}
        {...roomDetails}
      />
    )
  }

  return (
    <div className="room-selector-list" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '6px 0' }}>
      {/* ★ 建物一覧に戻るボタン */}
      {onBackToBuildings && (
        <button
          type="button"
          className="review-back"
          onClick={onBackToBuildings}
          style={{ marginBottom: '8px', alignSelf: 'flex-start' }}
        >
          {backLabel}
        </button>
      )}

      {building.rooms.map(room => {
        const outletCount = room.outlets.length
        return (
          <button
            key={room.id}
            type="button"
            onClick={() => onSelectRoom(room.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              background: 'var(--bg, #fff)',
              border: '1px solid var(--border, #e5e7eb)',
              borderRadius: '8px',
              textAlign: 'left',
              cursor: 'pointer',
              color: 'var(--text-h, #111)',
              font: 'inherit',
              transition: 'background 0.15s ease'
            }}
          >
            <div>
              <div style={{ fontWeight: '600', fontSize: '15px' }}>
                {room.name}
                {room.floor != null ? `（${room.floor}階）` : ''}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text, #666)', marginTop: '4px' }}>
                🔌 コンセント {outletCount}件 ・ {reviewOverviewLabel(reviewOverview, building.id, room.id)}
              </div>
            </div>
            <span style={{ color: 'var(--text, #999)', fontSize: '18px', marginLeft: '8px' }} aria-hidden="true">
              ›
            </span>
          </button>
        )
      })}
    </div>
  )
}
