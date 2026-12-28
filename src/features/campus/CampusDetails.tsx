import type { Draft, DraftNavigation } from '../../shared/lib/draft'
import type { Room } from './buildings'
import type { CampusBuilding } from './useCampusBuildings'
import type { useBuildingPosts } from './useBuildingPosts'
import type { useRoomPhotos } from '../photos'
import type { RequestTarget } from '../requests'
import { Suspense } from 'react'
import { useAuth } from '../auth'
import { lazyFeature } from '../../shared/utils/lazyFeature'

const BuildingRooms = lazyFeature(() => import('./BuildingRooms'))
const BuildingDataForm = lazyFeature(() => import('./BuildingDataForm'))

export function RoomColumn(props: Omit<React.ComponentProps<typeof BuildingRooms>, 'split' | 'selectedRoom'>) {
  return (
    <Suspense fallback={<p role="status">教室を読み込み中…</p>}>
      <BuildingRooms {...props} split />
    </Suspense>
  )
}

export function BuildingPostButton({ open, saving, onToggle }: { open: boolean; saving: boolean; onToggle: () => void }) {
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

type CampusProps = {
  building: CampusBuilding
  room: Room | null
  posts: ReturnType<typeof useBuildingPosts>
}

export function CampusEditor({ draftRef, navigate, building, posts }: Omit<CampusProps, 'room'> & {
  draftRef: React.Ref<Draft>
  navigate: DraftNavigation['navigate']
}) {
  const { canPost } = useAuth()
  if (posts.isOpen && canPost) {
    return (
      <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
        <BuildingDataForm key={posts.formProps.formMode} draftRef={draftRef} building={building} {...posts.formProps}
          onFormModeChange={mode => navigate(() => posts.setMode(mode))} />
      </Suspense>
    )
  }

  return null
}

export default function CampusDetails({
  drafts, openRequest, building, room, posts, roomInfo, roomContent, roomPhotoProps, onRoomLogin,
  onSelectRoom, onClose, onExpand, backToSearch, availabilityFilter, split,
}: CampusProps & {
  drafts: DraftNavigation
  openRequest: ((target: RequestTarget) => void) | null
  roomPhotoProps: ReturnType<typeof useRoomPhotos>['roomProps']
  roomInfo?: React.ComponentProps<typeof BuildingRooms>['roomInfo']
  roomContent?: React.ReactNode
  onRoomLogin: (type: 'room-access') => void
  onSelectRoom: (id: string | null) => void
  onClose: () => void
  onExpand: () => void
  backToSearch: boolean
  availabilityFilter: React.ComponentProps<typeof BuildingRooms>['availabilityFilter']
  split: boolean
}) {
  const { authState, canPost } = useAuth()

  return (
    <Suspense fallback={<p role="status">教室を読み込み中…</p>}>
      <BuildingRooms
        key={String(posts.isOpen)} drafts={drafts} split={split} availabilityFilter={availabilityFilter}
        openRequest={openRequest}
        building={building}
        selectedRoom={room}
        onSelectRoom={onSelectRoom}
        roomInfo={roomInfo}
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
        roomContent={roomContent}
      />
    </Suspense>
  )
}
