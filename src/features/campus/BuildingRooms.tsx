import type { DraftNavigation } from '../../shared/lib/draft'
import type { Room } from './buildings'
import type { CampusBuilding } from './useCampusBuildings'
import type { Table, Fields, useBuildingPosts } from './useBuildingPosts'
import type { useRoomPhotos } from '../photos'
import type { RequestTarget } from '../requests'
import type { Post } from '../room-access'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useRoomDependencies } from '../requests/public'
import { ClockIcon, PlugIcon } from '../../shared/components/InfoIcons'
import AvailabilityFilter from './AvailabilityFilter'
import DirectoryRow from './DirectoryRow'
import { RoomAccessList } from '../room-access/ui'
import PostActionsMenu from '../../shared/components/PostActionsMenu'
import { DeleteConfirmation } from '../../shared/components/PostDialogs'
import { roomEditDeadline } from '../../shared/utils/roomEditDeadline.ts'
import { PhotoViewer } from '../photos/ui'
import { IMAGE_ACCEPT } from '../photos'
import { authorLabel } from '../../shared/utils/nickname'
import { lazyFeature } from '../../shared/utils/lazyFeature'

const BuildingDataForm = lazyFeature(() => import('./BuildingDataForm'))

type BasicProps = {
  building: CampusBuilding
  selectedRoom?: Room | null
  onSelectRoom: (id: string | null) => void
  roomInfo?: (buildingId: string, roomId: string) => React.ReactNode
  onBackToBuildings?: () => void
  backToSearch?: boolean
  availabilityFilter: React.ComponentProps<typeof AvailabilityFilter> & { message: string }
  split: boolean
  currentRoomId?: string
}
type DetailProps = ReturnType<typeof useBuildingPosts>['roomProps'] & ReturnType<typeof useRoomPhotos>['roomProps'] & {
  openRequest: ((target: RequestTarget) => void) | null
  canPost: boolean
  userId?: string
  drafts?: DraftNavigation
  onStartEdit: () => void
  onAddRoomAccess: () => void
  roomContent?: React.ReactNode
}
type Target = { table: Table; id: string }

const recordLabels = { rooms: '教室', outlets: 'コンセント', room_access_posts: '利用時間' }

function RoomDetails({
  drafts, openRequest, building, room, roomPhotos = {}, canPost, userId, uploadingRoomId, photoProgress,
  onAddPhotos, roomContent, onBack, backLabel, onChangeRecord, onStartEdit, onAddRoomAccess, roomAccess,
}: DetailProps & {
  building: CampusBuilding; room: Room; onBack?: (() => void) | null; backLabel: string
}) {
  const [editing, setEditing] = useState<(Target & { record?: Post }) | null>(null)
  const [deleting, setDeleting] = useState<Target | null>(null)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [currentTime, setCurrentTime] = useState(Date.now)
  const changeLock = useRef(false)
  const isRoomOwner = Boolean(userId && room.user_id === userId)
  const deadline = roomEditDeadline(room.created_at)
  const canManageRoom = isRoomOwner && deadline > currentTime

  const linked = useRoomDependencies(room, canManageRoom && Boolean(openRequest), roomAccess?.data)
  const needsDeleteRequest = Boolean(openRequest && (
    !canManageRoom || linked || roomAccess?.data?.posts?.length || roomPhotos[room.id]?.length
  ))
  const target = { buildingId: building.id, roomId: room.id }

  useEffect(() => {
    if (!canManageRoom) return
    const timer = window.setTimeout(() => setCurrentTime(deadline), deadline - Date.now())
    return () => window.clearTimeout(timer)
  }, [canManageRoom, deadline])

  function startEdit(table: Table, id: string, record?: Post) {
    setErrorMessage('')
    setEditing({ table, id, record })
    onStartEdit?.()
  }

  async function changeRecord(table: Table, id: string, changes: Fields | null = null) {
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
  const editMode = editing && ({ rooms: 'room', outlets: 'outlet', room_access_posts: 'room-access' } as const)[editing.table]
  const editRecord = editMode === 'room'
    ? (canManageRoom ? room : null)
    : editMode === 'room-access' ? editing?.record
    : room.outlets.find(outlet => outlet.id === editing?.id && outlet.user_id === userId)
  const message = errorMessage && <p className="post-error" role="alert">{errorMessage}</p>

  if (editing && editMode && editRecord) {
    return (
      <>
        {message}
        <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
          <BuildingDataForm
            draftRef={drafts?.draftRef}
            building={building}
            formMode={editMode}
            record={editMode === 'outlet' ? { ...editRecord, room_id: room.id } : editRecord}
            onSubmit={fields => changeRecord(editing.table, editRecord.id, fields)}
            onCancel={() => {
              const cancel = () => {
                setEditing(null)
                setErrorMessage('')
              }
              if (drafts) drafts.navigate(cancel)
              else cancel()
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
      {onBack && <button
        type="button"
        className="post-back"
        onClick={onBack}
        style={{ marginBottom: '12px' }}
      >
        {backLabel}
      </button>}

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
              onRequest={!canManageRoom && openRequest ? () => openRequest({ ...target, kind: 'room', action: 'name' }) : undefined}
              onRequestDelete={needsDeleteRequest && openRequest ? () => openRequest({ ...target, kind: 'room', action: 'delete' }) : undefined}
              onEdit={canManageRoom ? () => startEdit('rooms', room.id) : undefined}
              onDelete={!needsDeleteRequest ? () => setDeleting({ table: 'rooms', id: room.id }) : undefined}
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
            onAdd={onAddRoomAccess}
            userId={userId}
            data={roomAccess.data}
            failed={roomAccess.failed}
            saving={saving}
            onEdit={post => startEdit('room_access_posts', post.id, post)}
            onDelete={id => setDeleting({ table: 'room_access_posts', id })}
          />
        )}
      </section>
      {roomContent}
    </div>
  )
}

export default function BuildingRooms(props: BasicProps & (DetailProps | { selectedRoom?: null })) {
  const {
  building, selectedRoom, onSelectRoom, roomInfo, onBackToBuildings, backToSearch, availabilityFilter, split, currentRoomId
  } = props
  const backLabel = backToSearch ? '← 検索結果に戻る'
    : selectedRoom ? '← 教室一覧に戻る' : '← 建物一覧に戻る'
  if (selectedRoom && 'onChangeRecord' in props) {
    return (
      <RoomDetails
        {...props}
        key={JSON.stringify([selectedRoom.id, props.userId])}
        building={building}
        room={selectedRoom}
        onBack={split ? null : backToSearch ? onBackToBuildings : () => onSelectRoom(null)}
        backLabel={backLabel}
      />
    )
  }

  const rooms = availabilityFilter.checked
    ? building.rooms.filter(room => building.availableRoomIds.has(room.id))
    : building.rooms
  return (
    <div className="room-selector-list">
      {(!split || backToSearch) && onBackToBuildings && (
        <button type="button" className="post-back" onClick={onBackToBuildings}>{backLabel}</button>
      )}
      {!split && (building.rooms.length > 0 || availabilityFilter.checked) && <AvailabilityFilter {...availabilityFilter} />}
      {availabilityFilter.checked && !rooms.length ? (
        <p role="status">{availabilityFilter.message || (split ? 'この建物には該当する教室がありません' : '該当する教室はありません')}</p>
      ) : building.rooms.length === 0 ? (
        <p>教室はまだ登録されていません。</p>
      ) : (
        <ul className="building-list" aria-label="教室一覧">
          {rooms.map(room => (
            <DirectoryRow key={room.id} current={room.id === currentRoomId} onClick={() => onSelectRoom(room.id)}>
              <span className="room-row-heading">
                <span>{room.name}{room.floor != null && `（${room.floor}階）`}</span>
                {building.availableRoomIds.has(room.id) && <span className="room-row-open"><ClockIcon /> 現在利用可能</span>}
              </span>
              <span className="room-row-info">
                <span><PlugIcon />コンセント {room.outlets.length}件</span>
                {roomInfo?.(building.id, room.id)}
              </span>
            </DirectoryRow>
          ))}
        </ul>
      )}
    </div>
  )
}
