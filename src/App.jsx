import { useEffect, useEffectEvent, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './App.css'
import AuthProvider from './auth/AuthProvider'
import { useAuth } from './auth/AuthContext'
import AccountDialogs from './components/auth/AccountDialogs'
import { DiscardConfirmation } from './components/PostDialogs'
import { usePostNavigation } from './hooks/usePostNavigation'
import AppHeader from './components/auth/AppHeader'
import CampusDetails, { BuildingPostButton, CampusEditor, RoomColumn } from './components/buildings/CampusDetails'
import CampusLayout from './components/buildings/CampusLayout'
import CampusDirectory from './components/buildings/CampusDirectory'
import { useAccountDialogs } from './hooks/useAccountDialogs'
import { useBuildingPosts } from './hooks/useBuildingPosts'
import { useCampusBuildings } from './hooks/useCampusBuildings'
import { useCampusPanel } from './hooks/useCampusPanel'
import { useCampusReviews } from './hooks/useCampusReviews'
import { useCampusSelection, selectCampusLocation } from './hooks/useCampusSelection'
import { useDemoCampusRefresh } from './hooks/useDemoCampusRefresh'
import { usePostingIntent } from './hooks/usePostingIntent'
import { searchCampus } from './utils/campusSearch'
import { useRoomPhotos } from './hooks/useRoomPhotos'

function AppContent() {
  const { authState, canPost, isDemo, hasUniversityEmail } = useAuth()
  const [actionError, setActionError] = useState('')
  const [query, setQuery] = useState('')
  const [directRoomId, setDirectRoomId] = useState(null)
  const [availableOnly, setAvailableOnly] = useState(false)
  const searching = availableOnly || Boolean(query.trim())
  const campus = useCampusBuildings(useCampusSelection())
  const { buildings, building, room } = campus
  const availabilityFilter = { checked: availableOnly, onChange: setAvailableOnly, message: campus.hoursMessage }
  const results = searchCampus(buildings, query, availableOnly)
  const mapBuildings = availableOnly ? [...new Set(results.rooms.map(item => item.building))] : buildings
  const panel = useCampusPanel(Boolean(building))
  const reviews = useCampusReviews(building)
  const photos = useRoomPhotos(building, setActionError)
  const posts = useBuildingPosts({
    building, room, refreshBuildings: campus.refresh,
    onSelectRoom: roomId => selectCampusLocation(building.id, roomId),
    requestLogin: requestBuildingPostLogin,
    onError: setActionError,
  })
  const setPostingIntent = usePostingIntent(canPost, buildings, resumePosting)
  const account = useAccountDialogs({
    onLoginRequested: setPostingIntent,
    onProfileChanged: updated => {
      campus.updateAuthorProfile(updated)
      reviews.refreshReviews()
      void posts.refreshRoomAccess()
    },
    onAccountDeleted: () => {
      posts.setIsOpen(false)
      reviews.closeEditor()
    },
    onError: setActionError,
  })
  useDemoCampusRefresh()
  const openRequest = canPost && !isDemo ? account.openRequest : null
  const openLinkedRequest = useEffectEvent(target => account.openRequest(target))
  useEffect(() => {
    if (!canPost || isDemo) return
    const url = new URL(window.location.href)
    const id = url.searchParams.get('request')
    if (!/^[0-9a-f-]{36}$/.test(id ?? '')) return
    openLinkedRequest({ id, admin: url.searchParams.get('reviewRequest') === '1' })
    url.searchParams.delete('request')
    url.searchParams.delete('reviewRequest')
    window.history.replaceState(window.history.state, '', url)
  }, [canPost, isDemo])

  const [previousAuthState, setPreviousAuthState] = useState(authState)
  if (previousAuthState !== authState) {
    setPreviousAuthState(authState)
    const scopeChanged = previousAuthState.scope !== authState.scope
    if (scopeChanged) {
      reviews.reset()
      setActionError('')
    }
    if (scopeChanged || authState.event === 'SIGNED_OUT') posts.setIsOpen(false)
  }

  const resetAfterHistoryNavigation = useEffectEvent(() => {
    reviews.reset()
    posts.setMode('outlet')
    posts.setIsOpen(false)
    setPostingIntent(null)
    setActionError('')
    if (searching && !building) panel.expand()
    else panel.restoreHeight()
    panel.openDesktop()
  })

  useEffect(() => {
    const onPopState = () => resetAfterHistoryNavigation()
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function resumePosting(target, intent, fromRedirect) {
    posts.setMode(target.rooms.length ? 'outlet' : 'room')
    setActionError('')
    panel.openDesktop()

    const options = { replace: fromRedirect }
    if (intent.type === 'review' && target.rooms.some(record => record.id === intent.roomId)) {
      selectCampusLocation(target.id, intent.roomId, options)
      reviews.openEditor(intent.roomId)
      posts.setIsOpen(false)
      panel.expand()
    } else if (intent.type === 'room-access' && target.rooms.some(record => record.id === intent.roomId)) {
      selectCampusLocation(target.id, intent.roomId, options)
      reviews.closeEditor()
      posts.setMode('room-access')
      posts.setIsOpen(true)
      panel.expand()
    } else if (intent.type === 'add') {
      selectCampusLocation(target.id, null, options)
      reviews.closeEditor()
      posts.setIsOpen(true)
      panel.expand()
    }
  }

  function selectBuilding(target, roomId = null) {
    panel.rememberList()
    setDirectRoomId(roomId)
    selectCampusLocation(target.id, roomId)
    reviews.reset()
    posts.setMode(target.rooms.length ? 'outlet' : 'room')
    posts.setIsOpen(false)
    setActionError('')
    panel.restoreHeight()
    panel.openDesktop()
  }

  function selectRoom(roomId) {
    posts.setIsOpen(false)
    selectCampusLocation(building.id, roomId)
    reviews.reset()
  }

  function clearSelection() {
    selectCampusLocation(null)
    reviews.reset()
    posts.setIsOpen(false)
    setActionError('')
  }

  function deselectBuilding() {
    clearSelection()
    panel.restoreList()
  }

  function closeDetails() {
    clearSelection()
    if (searching) panel.expand()
    else panel.restoreHeight()
  }

  function openBuildingList() {
    closeDetails()
    panel.openDesktop()
  }

  function requestBuildingPostLogin() {
    account.openLogin({ type: 'add', buildingId: building.id })
  }

  function requestRoomLogin(type) {
    if (authState.user && !hasUniversityEmail) {
      setActionError('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
    } else if (building && room) {
      account.openLogin({ type, buildingId: building.id, roomId: room.id })
    }
  }

  function openReview(review = null) {
    setActionError('')
    reviews.openEditor(room.id, review)
    panel.expand()
  }

  function toggleBuildingPost() {
    setActionError('')
    if (!canPost) {
      if (hasUniversityEmail) requestBuildingPostLogin()
      else setActionError('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
      return
    }
    if (!posts.isOpen) {
      if (!building.rooms.length) posts.setMode('room')
      panel.expand()
    }
    posts.setIsOpen(open => !open)
  }

  const error = actionError || campus.error || photos.error || campus.selectionError
  const reviewOpen = canPost && reviews.editor != null && room?.id === reviews.editor.roomId
  const editing = Boolean(building && (reviewOpen || (posts.isOpen && canPost)))
  const { draftRef, navigate, confirmation } = usePostNavigation(editing)
  const editor = editing && (
    <CampusEditor draftRef={draftRef} navigate={navigate} building={building} room={room} posts={posts} reviews={reviews} reviewOpen={reviewOpen} />
  )
  const { isMobile, overviewRequest } = panel.layoutProps

  return (
    <div className="app">
      {editor && confirmation && <DiscardConfirmation {...confirmation} />}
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
            onSelect={selectBuilding} onExpand={panel.expand}
          />
        )}
        map={{
          split: panel.split, buildings: mapBuildings, selectedBuilding: building, isMobile, overviewRequest,
          onSelectBuilding: target => navigate(() => selectBuilding(target)),
          onDeselect: building ? () => navigate(deselectBuilding) : null,
        }}
        panel={{
          ...panel.layoutProps, openRequest, building, searching, roomId: room?.id,
          editor: panel.split && editor,
          onBack: () => navigate(() => {
            if (reviewOpen) reviews.closeEditor()
            else if (posts.isOpen) posts.setIsOpen(false)
            else if (room) selectRoom(null)
            else closeDetails()
          }),
          roomList: panel.split && building && (
            <RoomColumn building={building} currentRoomId={room?.id} onSelectRoom={id => navigate(() => selectRoom(id))}
              backToSearch={!room && searching} onBackToBuildings={!room ? () => navigate(closeDetails) : undefined}
              availabilityFilter={availabilityFilter} reviewOverview={reviews.overview} />
          ),
          onBackToDirectory: () => {
            if (searching && room?.id === directRoomId) closeDetails()
            else selectRoom(null)
          },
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
        {!panel.split && editor ? editor : building && (
          <CampusDetails
            split={panel.split} availabilityFilter={availabilityFilter}
            openRequest={openRequest} building={building} room={room} posts={posts} reviews={reviews} roomPhotoProps={photos.roomProps}
            onReview={openReview} onRoomLogin={requestRoomLogin}
            backToSearch={searching && (!room || room.id === directRoomId)}
            onSelectRoom={selectRoom} onClose={closeDetails} onExpand={panel.expand}
          />
        )}
      </CampusLayout>
    </div>
  )
}

export default function App() {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30000, refetchOnWindowFocus: false } },
  }))

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </QueryClientProvider>
  )
}
