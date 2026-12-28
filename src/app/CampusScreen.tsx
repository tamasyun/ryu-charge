import { CampusMap } from '../features/map'
import { Suspense, useState } from 'react'
import { useLinkedRequest } from '../features/requests'
import { useCampusNavigation } from './useCampusNavigation'
import { useCampusPosting } from './useCampusPosting'
import { useAuth } from '../features/auth'
import { AccountDialogs, AppHeader } from '../features/account'
import { DiscardConfirmation } from '../shared/components/PostDialogs'
import { usePostNavigation } from './usePostNavigation'
import {
  CampusDetails,
  BuildingPostButton,
  CampusEditor,
  RoomColumn,
  CampusLayout,
  CampusDirectory,
  useCampusBuildings,
  useCampusPanel,
  useCampusHistory,
  useCampusSelection,
  searchCampus,
} from '../features/campus'
import { useCampusReviews, ReviewForm, RoomReviews, RoomReviewSummary } from '../features/reviews'
import { useDemoCampusRefresh } from './useDemoCampusRefresh'
import { useRoomPhotos } from '../features/photos'

export default function CampusScreen() {
  const { canPost, isDemo } = useAuth()
  const [actionError, setActionError] = useState('')
  const [query, setQuery] = useState('')
  const [availableOnly, setAvailableOnly] = useState(false)
  const searching = availableOnly || Boolean(query.trim())
  const drafts = usePostNavigation(canPost)
  const { draftRef, navigate, confirmation } = drafts
  const selection = useCampusSelection()
  const campus = useCampusBuildings(selection)
  const { buildings, building, room } = campus
  const availabilityFilter = { checked: availableOnly, onChange: setAvailableOnly, message: campus.hoursMessage }
  const results = searchCampus(buildings, query, availableOnly)
  const mapBuildings = availableOnly ? [...new Set(results.rooms.map(item => item.building))] : buildings
  const panel = useCampusPanel(Boolean(building))
  const reviews = useCampusReviews(building)
  const photos = useRoomPhotos(building, setActionError)
  const { posts, account, resetPosting, setPostingIntent, openReview, requestRoomLogin, toggleBuildingPost } =
    useCampusPosting(campus, panel, reviews, setActionError)
  const { resetAfterHistoryNavigation, directRoomId, selectBuilding, selectRoom, deselectBuilding, closeDetails, openBuildingList } =
    useCampusNavigation({ panel, building, posts, resetPosting, searching, setPostingIntent, setActionError })
  useCampusHistory(drafts, resetAfterHistoryNavigation)
  useDemoCampusRefresh()
  useLinkedRequest(canPost && !isDemo, account.openRequest)
  const openRequest = canPost && !isDemo ? account.openRequest : null

  const error = actionError || campus.error || photos.error || campus.selectionError
  const roomInfo = (buildingId: string, roomId: string) => (
    <RoomReviewSummary overview={reviews.overview} buildingId={buildingId} roomId={roomId} />
  )
  const roomContent = room && (
    <Suspense fallback={<p role="status">レビューを読み込み中…</p>}>
      <RoomReviews roomId={room.id} savedInDemo={reviews.savedDemoRoom === room.id}
        onWrite={() => openReview()} onEdit={openReview} onLogin={() => requestRoomLogin('review')}
        onDeleted={reviews.handleDeleted} />
    </Suspense>
  )
  const { editor: reviewDraft } = reviews
  const reviewOpen = canPost && room && reviewDraft && reviewDraft.roomId === room.id
  const editor = reviewOpen ? (
    <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
      <ReviewForm key={reviewDraft.review?.id ?? room.id} draftRef={draftRef}
        roomId={room.id} roomName={room.name} review={reviewDraft.review} canPost={canPost}
        onCancel={() => navigate(reviews.closeEditor)} onSubmitted={reviews.handleSubmitted} />
    </Suspense>
  ) : building && posts.isOpen && canPost && (
    <CampusEditor draftRef={draftRef} navigate={navigate} building={building} posts={posts} />
  )
  const { isMobile, overviewRequest } = panel.layoutProps

  return (
    <div className="app">
      {confirmation && <DiscardConfirmation {...confirmation} />}
      <AppHeader {...account.headerProps} onOverview={() => navigate(() => {
        openBuildingList()
        setQuery('')
        setAvailableOnly(false)
        panel.restoreHeight()
        panel.requestOverview()
      })} />

      <div className="app-messages">
        <AccountDialogs {...account.dialogProps} buildings={buildings} refresh={campus.refresh} />
        {error && <p role="alert" className="app-error">{error}</p>}
      </div>

      <CampusLayout
        directory={campus.loading ? (
          <p role="status">建物と教室を読み込み中…</p>
        ) : (
          <CampusDirectory
            selectedBuildingId={building?.id} selectedRoomId={room?.id}
            availabilityFilter={availabilityFilter}
            results={results} query={query} onChange={setQuery}
            onSelect={(target, id) => navigate(() => selectBuilding(target, id))} onExpand={panel.expand}
          />
        )}
        map={
          <CampusMap
            panelOpen={panel.layoutProps.isDesktopOpen} split={panel.split}
            buildings={mapBuildings} selectedBuilding={building} isMobile={isMobile} overviewRequest={overviewRequest}
            onSelectBuilding={target => navigate(() => selectBuilding(target))}
            onDeselect={building ? () => navigate(deselectBuilding) : null}
          />
        }
        panel={{
          ...panel.layoutProps, openRequest, building, searching, roomId: room?.id,
          editor,
          onBack: () => navigate(() => {
            if (reviewOpen) reviews.closeEditor()
            else if (posts.isOpen) posts.setIsOpen(false)
            else if (room) selectRoom(null)
            else closeDetails()
          }),
          roomList: panel.split && building && (
            <RoomColumn building={building} currentRoomId={room?.id} onSelectRoom={id => navigate(() => selectRoom(id))}
              backToSearch={!room && searching} onBackToBuildings={!room ? () => navigate(closeDetails) : undefined}
              availabilityFilter={availabilityFilter} roomInfo={roomInfo} />
          ),
          onBackToDirectory: () => navigate(() => {
            if (searching && room?.id === directRoomId) closeDetails()
            else selectRoom(null)
          }),
          onClose: ({ collapse } = {}) => navigate(() => {
            deselectBuilding()
            if (collapse) panel.layoutProps.onSnapIndexChange(0)
          }),
          onOpenDesktop: openBuildingList,
          footer: building && !reviewOpen && (
            <BuildingPostButton open={posts.isOpen} saving={posts.saving} onToggle={() => navigate(toggleBuildingPost)} />
          ),
        }}
      >
        {building && (panel.split ? room : !editor) && (
          <CampusDetails
            drafts={drafts} split={panel.split} availabilityFilter={availabilityFilter}
            openRequest={openRequest} building={building} room={room} posts={posts} roomPhotoProps={photos.roomProps}
            roomContent={roomContent} roomInfo={roomInfo} onRoomLogin={requestRoomLogin}
            backToSearch={searching && (!room || room.id === directRoomId)}
            onSelectRoom={id => navigate(() => selectRoom(id))} onClose={() => navigate(closeDetails)} onExpand={panel.expand}
          />
        )}
      </CampusLayout>
    </div>
  )
}
