import { useEffect, useEffectEvent, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './App.css'
import AuthProvider from './auth/AuthProvider'
import { useAuth } from './auth/AuthContext'
import AccountDialogs from './components/auth/AccountDialogs'
import AppHeader from './components/auth/AppHeader'
import CampusDetails, { BuildingPostButton } from './components/buildings/CampusDetails'
import CampusLayout from './components/buildings/CampusLayout'
import { useAccountDialogs } from './hooks/useAccountDialogs'
import { useBuildingPosts } from './hooks/useBuildingPosts'
import { useCampusBuildings } from './hooks/useCampusBuildings'
import { useCampusPanel } from './hooks/useCampusPanel'
import { useCampusReviews } from './hooks/useCampusReviews'
import { useCampusSelection, selectCampusLocation } from './hooks/useCampusSelection'
import { useDemoCampusRefresh } from './hooks/useDemoCampusRefresh'
import { usePostingIntent } from './hooks/usePostingIntent'
import { useRoomPhotos } from './hooks/useRoomPhotos'

function AppContent() {
  const { authState, canPost, hasUniversityEmail } = useAuth()
  const [actionError, setActionError] = useState('')
  const campus = useCampusBuildings(useCampusSelection())
  const { buildings, building, room } = campus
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
    onNicknameChanged: updated => {
      campus.updateAuthorNickname(updated)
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
    panel.restoreHeight()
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
    } else if (intent.type === 'add') {
      selectCampusLocation(target.id, null, options)
      reviews.closeEditor()
      posts.setIsOpen(true)
      panel.expand()
    }
  }

  function selectBuilding(target) {
    selectCampusLocation(target.id)
    reviews.reset()
    posts.setMode(target.rooms.length ? 'outlet' : 'room')
    posts.setIsOpen(false)
    setActionError('')
    panel.restoreHeight()
    panel.openDesktop()
  }

  function selectRoom(roomId) {
    selectCampusLocation(building.id, roomId)
    reviews.reset()
  }

  function closeDetails() {
    selectCampusLocation(null)
    reviews.reset()
    posts.setIsOpen(false)
    panel.restoreHeight()
  }

  function openBuildingList() {
    closeDetails()
    setActionError('')
    panel.openDesktop()
  }

  function requestBuildingPostLogin() {
    account.openLogin({ type: 'add', buildingId: building.id })
  }

  function requestReviewLogin() {
    if (authState.user && !hasUniversityEmail) {
      setActionError('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
    } else if (building && room) {
      account.openLogin({ type: 'review', buildingId: building.id, roomId: room.id })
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
  const { isMobile, overviewRequest } = panel.layoutProps

  return (
    <div className="app">
      <AppHeader {...account.headerProps} onOverview={() => {
        openBuildingList()
        panel.requestOverview()
      }} />

      <div className="app-messages">
        <AccountDialogs {...account.dialogProps} />
        {error && <p role="alert" className="app-error">{error}</p>}
      </div>

      <CampusLayout
        map={{ buildings, selectedBuilding: building, isMobile, overviewRequest, onSelectBuilding: selectBuilding }}
        panel={{
          ...panel.layoutProps, building, roomId: room?.id,
          onClose: closeDetails, onOpenDesktop: openBuildingList,
          footer: building && !reviewOpen && (
            <BuildingPostButton open={posts.isOpen} saving={posts.saving} onToggle={toggleBuildingPost} />
          ),
        }}
      >
        {building ? (
          <CampusDetails
            building={building} room={room} posts={posts} reviews={reviews} roomPhotoProps={photos.roomProps}
            reviewOpen={reviewOpen} onReview={openReview} onReviewLogin={requestReviewLogin}
            onSelectRoom={selectRoom} onClose={closeDetails} onExpand={panel.expand}
          />
        ) : (
          <ul className="building-list">
            {buildings.map(record => (
              <li key={record.id}>
                <button type="button" onClick={() => selectBuilding(record)}>
                  {record.name}
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
                </button>
              </li>
            ))}
          </ul>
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
