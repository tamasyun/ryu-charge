import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { campusKey } from './lib/campusQueries'
import './App.css'
import AuthProvider from './auth/AuthProvider'
import { useAuth } from './auth/AuthContext'
import { changeBuildingRecord, createRoom, createOutlet, fetchBuildings } from './services/buildings'
import { deleteRoomAccess, fetchAcademicUnits, fetchRegisteredRoomIds, fetchRoomAccess, saveRoomAccess } from './services/roomAccess'
import { fetchRoomPhotos, uploadRoomPhotos } from './services/RoomPhotos.js'
import { readRedirectIntent, clearRedirectIntent } from './utils/authRedirect'
import { useMediaQuery } from './hooks/useMediaQuery'
import { useReviewOverview } from './hooks/useReviewOverview'
import CampusLayout from './components/buildings/CampusLayout'
import AppHeader from './components/auth/AppHeader'
import { useCampusSelection, selectCampusLocation } from './hooks/useCampusSelection'
import DeferredDialog from './components/auth/DeferredDialog'
import { lazyFeature } from './utils/lazyFeature'

const BuildingRooms = lazyFeature(() => import('./components/buildings/BuildingRooms'))
const RoomReviews = lazyFeature(() => import('./components/reviews/RoomReviews'))
const BuildingDataForm = lazyFeature(() => import('./components/buildings/BuildingDataForm'))
const ReviewForm = lazyFeature(() => import('./components/reviews/ReviewForm'))
const LoginDialog = lazyFeature(() => import('./components/auth/LoginDialog'))
const ProfileDialog = lazyFeature(() => import('./components/auth/ProfileDialog'))
const AccountSettingsDialog = lazyFeature(() => import('./components/auth/AccountSettingsDialog'))

const SHEET_SNAP_POINTS = {
  list: {
    portrait: ['56px', 0.3, 0.85],
    landscape: ['56px', 0.4, 0.8],
  },
  details: {
    portrait: ['56px', 0.4, 0.85],
    landscape: ['56px', 0.5, 0.8],
  },
}

const EMPTY_BUILDINGS = []

function AppContent() {
  const isMobile = useMediaQuery('(max-width: 760px)')
  const isLandscape = useMediaQuery('(orientation: landscape)')
  const [sheetSnapIndex, setSheetSnapIndex] = useState(1)
  const [overviewRequest, setOverviewRequest] = useState(0)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [formMode, setFormMode] = useState('outlet')
  const [reviewEditor, setReviewEditor] = useState(null)
  const [savedDemoReviewRoom, setSavedDemoReviewRoom] = useState(null)
  const [saving, setSaving] = useState(false)
  const [actionError, setErrorMessage] = useState('')

  // PC版パネルの開閉状態
  const [isDesktopOpen, setIsDesktopOpen] = useState(true)

  const [isLoginOpen, setIsLoginOpen] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [dismissedProfileUserId, setDismissedProfileUserId] = useState(null)
  const loginReturnFocusRef = useRef(null)
  const [signingOut, setSigningOut] = useState(false)
  const [loginIntent, setLoginIntent] = useState(null)
  const [redirectIntent, setRedirectIntent] = useState(readRedirectIntent)
  const [isAccountOpen, setIsAccountOpen] = useState(false)
  const [accountNotice, setAccountNotice] = useState('')
  const accountReturnFocusRef = useRef(null)
  const [uploadingRoomId, setUploadingRoomId] = useState(null)
  const [photoProgress, setPhotoProgress] = useState(null)
  const photoUploadLock = useRef(false)
  const addDataLock = useRef(false)

  const {
    authState, profile, status: profileStatus, reloadProfile, updateProfile,
    isDemo, hasUniversityEmail, canPost, clearAccount, isCurrentSession, signOut,
  } = useAuth()
  const { user, scope: { userId }, ready: authReady } = authState
  const [previousAuthState, setPreviousAuthState] = useState(authState)
  if (previousAuthState !== authState) {
    setPreviousAuthState(authState)
    if (previousAuthState.scope !== authState.scope) {
      setSavedDemoReviewRoom(null)
      setErrorMessage('')
      setReviewEditor(null)
      setIsFormOpen(false)
      setIsAccountOpen(false)
    }
    if (authState.event === 'SIGNED_IN') setIsLoginOpen(false)
    if (authState.event === 'SIGNED_OUT') {
      setIsFormOpen(false)
      setIsAccountOpen(false)
    }
  }
  const queryClient = useQueryClient()
  const buildingsKey = campusKey(userId, 'buildings')
  const buildingQuery = useQuery({ queryKey: buildingsKey, queryFn: fetchBuildings, enabled: authReady })
  const buildings = buildingQuery.data ?? EMPTY_BUILDINGS
  const needsNickname = hasUniversityEmail && profileStatus === 'missing'
  const resetDetailState = useCallback(() => {
    setSavedDemoReviewRoom(null)
    setFormMode('outlet')
    setReviewEditor(null)
    setIsFormOpen(false)
    setLoginIntent(null)
    setErrorMessage('')
    setSheetSnapIndex(1)
    setIsDesktopOpen(true)
  }, [])
  const { buildingId: selectedBuildingId, roomId: selectedRoomId } = useCampusSelection(resetDetailState)
  const selectedBuilding =
    buildings.find(building => building.id === selectedBuildingId) ?? null
  const selectedRoom =
    selectedBuilding?.rooms.find(room => room.id === selectedRoomId) ?? null
  const selectionError = buildingQuery.isSuccess && (
    (selectedBuildingId && !selectedBuilding && '指定された建物が見つかりません。')
    || (selectedBuilding && selectedRoomId && !selectedRoom && '指定された教室が見つかりません。')
  )
  const isReviewFormOpen = canPost && reviewEditor != null && selectedRoom?.id === reviewEditor.roomId
  const roomIds = selectedBuilding?.rooms.map(room => room.id).sort() ?? []
  const photosKey = campusKey(userId, 'photos', roomIds)
  const photosQuery = useQuery({
    queryKey: photosKey,
    queryFn: () => fetchRoomPhotos(roomIds),
    enabled: roomIds.length > 0,
  })
  const roomAccessQuery = useQuery({
    queryKey: campusKey(userId, 'room-access', selectedRoom?.id),
    queryFn: () => fetchRoomAccess(selectedRoom.id),
    enabled: selectedRoom != null,
  })
  const errorMessage = actionError
    || (buildingQuery.isError && (buildingQuery.error?.message || '建物を取得できませんでした。'))
    || (photosQuery.isError && (photosQuery.error?.message || '教室の写真を取得できませんでした。'))
  const reviewOverview = useReviewOverview(selectedBuilding, userId)
  const sheetSnapPoints = SHEET_SNAP_POINTS[selectedBuilding ? 'details' : 'list'][isLandscape ? 'landscape' : 'portrait']
  const sheetSnap = sheetSnapPoints[sheetSnapIndex]
  const sheetHeight = typeof sheetSnap === 'number' ? `${sheetSnap * 100}dvh` : sheetSnap

  function openLogin(intent = null, mode = 'login') {
    setAccountNotice('')
    loginReturnFocusRef.current = document.activeElement
    setLoginIntent(intent)
    if (user) {
      setDismissedProfileUserId(null)
      if (profileStatus === 'error') reloadProfile()
      return
    }
    setAuthMode(mode)
    setIsLoginOpen(true)
  }

  function closeLogin() {
    setIsLoginOpen(false)
  }

  function restoreLoginFocus() {
    const target = loginReturnFocusRef.current?.isConnected
      ? loginReturnFocusRef.current
      : document.querySelector('.auth-button')
    target?.focus()
  }

  function handleNicknameSaved(updated) {
    if (!isCurrentSession()) return
    updateProfile(updated)
    queryClient.setQueryData(buildingsKey, items => items?.map(building => ({
      ...building,
      rooms: building.rooms.map(room => ({
        ...room,
        author_nickname: room.user_id === updated.id ? updated.nickname : room.author_nickname,
        outlets: room.outlets.map(outlet => ({
          ...outlet, author_nickname: outlet.user_id === updated.id ? updated.nickname : outlet.author_nickname,
        })),
      })),
    })))
    handleReviewsChanged()
    void queryClient.invalidateQueries({ queryKey: campusKey(userId, 'room-access') })
  }

  function handleAccountDeleted(confirmed = true) {
    clearAccount()
    setIsAccountOpen(false)
    setIsFormOpen(false)
    setLoginIntent(null)
    setReviewEditor(null)
    setAccountNotice(confirmed ? 'アカウントを削除しました。' : 'セッションが無効になりました。再ログインして削除状態を確認してください。')
  }

  async function handleSignOut() {
    if (signingOut) return
    setSigningOut(true)
    setErrorMessage('')
    try {
      const { error } = await signOut()
      if (error) throw error
      setIsLoginOpen(false)
      setLoginIntent(null)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'ログアウトに失敗しました。')
    } finally {
      setSigningOut(false)
    }
  }

  useEffect(() => {
    if (!isDemo) return undefined

    function refresh() {
      if (document.visibilityState !== 'hidden') {
        void queryClient.invalidateQueries({ queryKey: campusKey(userId) })
      }
    }
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [userId, isDemo, queryClient])

  useEffect(() => {
    const intent = redirectIntent ?? loginIntent
    if (!canPost || !intent || buildings.length === 0) return

    const frame = requestAnimationFrame(() => {
      const building = buildings.find(b => b.id === intent.buildingId)
      if (building) {
        setFormMode(building.rooms.length ? 'outlet' : 'room')
        setErrorMessage('')
        setIsDesktopOpen(true)
        if (intent.type === 'review' && building.rooms.some(r => r.id === intent.roomId)) {
          selectCampusLocation(building.id, intent.roomId, { replace: Boolean(redirectIntent) })
          setReviewEditor({ roomId: intent.roomId, review: null })
          setIsFormOpen(false)
          setSheetSnapIndex(2)
        } else if (intent.type === 'add') {
          selectCampusLocation(building.id, null, { replace: Boolean(redirectIntent) })
          setReviewEditor(null)
          setIsFormOpen(true)
          setSheetSnapIndex(2)
        }
      }

      if (redirectIntent) clearRedirectIntent()
      setRedirectIntent(null)
      setLoginIntent(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [canPost, buildings, redirectIntent, loginIntent])

  // ★ マップ上のピンを押したときの処理：直接その建物の教室情報を開く
  function selectBuilding(building) {
    selectCampusLocation(building.id)
    setSavedDemoReviewRoom(null)
    setReviewEditor(null)
    setFormMode(building.rooms.length ? 'outlet' : 'room')
    setIsFormOpen(false)
    setErrorMessage('')
    setSheetSnapIndex(1)
    setIsDesktopOpen(true) // パネルを確実に開いて表示
  }

  function closeDetails() {
    selectCampusLocation(null)
    setSavedDemoReviewRoom(null)
    setIsFormOpen(false)
    setReviewEditor(null)
    setSheetSnapIndex(1)
  }

  function showOverview() {
    closeDetails()
    setErrorMessage('')
    setOverviewRequest(request => request + 1)
    setIsDesktopOpen(true)
  }

  function handleOpenBuildingList() {
    closeDetails()
    setErrorMessage('')
    setIsDesktopOpen(true)
  }

  async function refreshBuildingData() {
    try {
      if (!isCurrentSession()) return
      await queryClient.invalidateQueries({ queryKey: buildingsKey }, { throwOnError: true })
    } catch {
      setErrorMessage('変更を保存しました。最新の情報を表示するにはページを再読み込みしてください。')
    }
  }

  async function handleChangeBuildingRecord(table, id, changes) {
    if (table === 'room_access_posts') {
      if (changes) await saveRoomAccess(changes, id)
      else await deleteRoomAccess(id)
      await refreshRoomAccess()
      return
    }
    await changeBuildingRecord(table, id, changes)
    await refreshBuildingData()
  }

  async function handleAdd(fields) {
    if (!selectedBuilding || addDataLock.current) return
    if (!canPost) {
      setIsFormOpen(false)
      openLogin({ type: 'add', buildingId: selectedBuilding.id })
      return
    }

    addDataLock.current = true
    setSaving(true)
    setErrorMessage('')
    try {
      if (formMode === 'room-access') {
        await saveRoomAccess(fields)
        await refreshRoomAccess()
        if (isCurrentSession()) selectCampusLocation(selectedBuilding.id, fields.room_id)
      } else {
        const record = { id: `${formMode}-${crypto.randomUUID()}`, ...fields }
        if (formMode === 'room') await createRoom({ ...record, building_id: selectedBuilding.id })
        else await createOutlet(record)
        await refreshBuildingData()
      }
      setIsFormOpen(false)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '追加できませんでした。')
      return false
    } finally {
      addDataLock.current = false
      setSaving(false)
    }
  }

  async function handleAddRoomPhotos(roomId, files) {
    if (!canPost) {
      setErrorMessage('写真を追加するには琉球大学の大学メールでログインしてください。')
      return
    }
    if (!selectedBuilding?.rooms.some(room => room.id === roomId)) {
      setErrorMessage('教室を確認できませんでした。画面を再読み込みしてください。')
      return
    }
    if (photoUploadLock.current) return
    photoUploadLock.current = true

    setUploadingRoomId(roomId)
    setErrorMessage('')
    try {
      const uploadedPhotos = await uploadRoomPhotos(roomId, files, setPhotoProgress)
      if (!isCurrentSession()) return
      await queryClient.cancelQueries({ queryKey: photosKey, exact: true })
      if (!isCurrentSession()) return
      queryClient.setQueryData(photosKey, current => ({
        ...current,
        [roomId]: [...(current?.[roomId] ?? []), ...uploadedPhotos],
      }))
      void queryClient.invalidateQueries({ queryKey: campusKey(userId, 'photos') })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '写真を追加できませんでした。')
    } finally {
      photoUploadLock.current = false
      setPhotoProgress(null)
      setUploadingRoomId(null)
    }
  }

  function handleReviewLogin() {
    if (user && !hasUniversityEmail) {
      setErrorMessage('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
    } else if (selectedBuilding && selectedRoom) {
      openLogin({ type: 'review', buildingId: selectedBuilding.id, roomId: selectedRoom.id })
    }
  }

  function handleReviewsChanged() {
    if (isCurrentSession()) {
      void queryClient.invalidateQueries({ queryKey: campusKey(userId, 'reviews') })
    }
  }

  async function refreshRoomAccess() {
    if (isCurrentSession()) {
      await queryClient.invalidateQueries({ queryKey: campusKey(userId, 'room-access') })
    }
  }

  function openReviewEditor(review = null) {
    setErrorMessage('')
    setSavedDemoReviewRoom(null)
    setReviewEditor({ roomId: selectedRoom.id, review })
    setSheetSnapIndex(2)
  }

  function renderDetailBody() {
    if (isReviewFormOpen) {
      return (
        <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
          <ReviewForm
            key={reviewEditor.review?.id ?? selectedRoom.id}
            roomId={selectedRoom.id}
            roomName={selectedRoom.name}
            review={reviewEditor.review}
            canPost={canPost}
            onCancel={() => setReviewEditor(null)}
            onSubmitted={saved => {
              if (!isCurrentSession()) return
              if (isDemo && saved) {
                const roomId = selectedRoom.id
                queryClient.setQueryData(campusKey(userId, 'reviews', 'list', roomId), reviews => {
                  if (!reviews) return reviews
                  return reviewEditor.review
                    ? reviews.map(review => review.id === saved.id ? saved : review)
                    : [saved, ...reviews.filter(review => review.id !== saved.id)]
                })
                queryClient.setQueryData(campusKey(userId, 'reviews', 'posted', roomId), true)
                setSavedDemoReviewRoom(roomId)
              }
              handleReviewsChanged()
              setReviewEditor(current => current === reviewEditor ? null : current)
            }}
          />
        </Suspense>
      )
    }

    if (isFormOpen && canPost) {
      return (
        <Suspense fallback={<p role="status">フォームを読み込み中…</p>}>
          <BuildingDataForm
            building={selectedBuilding}
            formMode={formMode}
            onFormModeChange={setFormMode}
            onSubmit={handleAdd}
            saving={saving}
            defaultRoomId={selectedRoom?.id}
            loadAcademicUnits={fetchAcademicUnits}
            loadRegisteredRoomIds={fetchRegisteredRoomIds}
          />
        </Suspense>
      )
    }

    return (
      <Suspense fallback={<p role="status">教室を読み込み中…</p>}>
        <BuildingRooms
          building={selectedBuilding}
          selectedRoom={selectedRoom}
          onSelectRoom={roomId => {
            selectCampusLocation(selectedBuilding.id, roomId)
            setSavedDemoReviewRoom(null)
            setReviewEditor(null)
          }}
          reviewOverview={reviewOverview}
          roomPhotos={photosQuery.data}
          canPost={canPost}
          userId={user?.id}
          onChangeRecord={handleChangeBuildingRecord}
          loadAcademicUnits={fetchAcademicUnits}
          roomAccess={selectedRoom && { data: roomAccessQuery.data, failed: roomAccessQuery.isError }}
          onStartEdit={() => setSheetSnapIndex(2)}
          uploadingRoomId={uploadingRoomId}
          photoProgress={photoProgress}
          onAddPhotos={handleAddRoomPhotos}
          onBackToBuildings={closeDetails}
          reviews={selectedRoom && (
            <Suspense fallback={<p role="status">レビューを読み込み中…</p>}>
              <RoomReviews
                roomId={selectedRoom.id}
                savedInDemo={savedDemoReviewRoom === selectedRoom.id}
                onWrite={() => openReviewEditor()}
                onEdit={openReviewEditor}
                onLogin={handleReviewLogin}
                onDeleted={() => {
                  setSavedDemoReviewRoom(null)
                  handleReviewsChanged()
                }}
              />
            </Suspense>
          )}
        />
      </Suspense>
    )
  }

  function handleToggleAdd() {
    setErrorMessage('')
    if (!canPost) {
      if (!hasUniversityEmail) {
        setErrorMessage('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
      } else {
        openLogin({ type: 'add', buildingId: selectedBuilding.id })
      }
      return
    }
    if (!isFormOpen) {
      if (!selectedBuilding.rooms.length) setFormMode('room')
      setSheetSnapIndex(2)
    }
    setIsFormOpen(open => !open)
  }

  function renderDetailFooter() {
    return !isReviewFormOpen && authReady && user && (
      <div className="detail-footer">
        <button
          type="button"
          className="add-button"
          disabled={saving || profileStatus === 'loading'}
          onClick={handleToggleAdd}
        >
          {!hasUniversityEmail ? '追加できません' : profileStatus === 'loading' ? '確認中...' : needsNickname ? 'ニックネームを設定' : isFormOpen ? 'キャンセル' : '＋ 追加'}
        </button>
      </div>
    )
  }

  return (
    <div className="app">
      <AppHeader
        onOverview={showOverview}
        openLogin={openLogin}
        onAccountSettings={event => {
          accountReturnFocusRef.current = event.currentTarget
          setIsAccountOpen(true)
        }}
        onProfileSetup={() => setDismissedProfileUserId(null)}
        signingOut={signingOut}
        onSignOut={handleSignOut}
      />

      <div className="app-messages">
        <DeferredDialog
          component={LoginDialog}
          key={authMode}
          open={isLoginOpen && !user}
          initialMode={authMode}
          onClose={closeLogin}
          onAfterClose={restoreLoginFocus}
          returnFocusRef={loginReturnFocusRef}
          onPasskeyNotice={setAccountNotice}
        />

        {user && profile && <DeferredDialog component={AccountSettingsDialog} key={`settings-${user.id}`} open={isAccountOpen}
          user={user} profile={profile} returnFocusRef={accountReturnFocusRef}
          onClose={() => setIsAccountOpen(false)} onSaved={handleNicknameSaved} onDeleted={handleAccountDeleted} />}

        {user && (
          <DeferredDialog
            component={ProfileDialog}
            key={user.id}
            open={needsNickname && dismissedProfileUserId !== user.id}
            user={user}
            onClose={() => setDismissedProfileUserId(user.id)}
            onSaved={reloadProfile}
          />
        )}
        {accountNotice && <p role="status" className="app-account-notice">{accountNotice}</p>}
        {user && profileStatus === 'error' && (
          <p role="alert" className="app-error">プロフィールを取得・保存できませんでした。「再試行」を押してください。</p>
        )}
        {(errorMessage || selectionError) && <p role="alert" className="app-error">{errorMessage || selectionError}</p>}
      </div>

      <CampusLayout
        map={{ buildings, selectedBuilding, isMobile, overviewRequest, onSelectBuilding: selectBuilding }}
        panel={{
          building: selectedBuilding,
          roomId: selectedRoom?.id,
          isMobile,
          snapPoints: sheetSnapPoints,
          snapIndex: sheetSnapIndex,
          sheetHeight,
          onSnapIndexChange: setSheetSnapIndex,
          onClose: closeDetails,
          overviewRequest,
          footer: selectedBuilding && renderDetailFooter(),
          isDesktopOpen,
          onOpenDesktop: handleOpenBuildingList,
          onCloseDesktop: () => setIsDesktopOpen(false),
        }}
      >
        {selectedBuilding ? renderDetailBody() : (
          <ul className="building-list">
            {buildings.map(building => (
              <li key={building.id}>
                <button type="button" onClick={() => selectBuilding(building)}>
                  {building.name}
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
