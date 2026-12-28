import type { useCampusBuildings, useCampusPanel, Building } from '../features/campus'
import type { Review, useCampusReviews } from '../features/reviews'
import type { Intent } from './usePostingIntent'
import { useState } from 'react'
import { useAuth } from '../features/auth'
import { useAccountDialogs } from '../features/account'
import { useBuildingPosts, selectCampusLocation } from '../features/campus'
import { usePostingIntent } from './usePostingIntent'

export function useCampusPosting(
  campus: ReturnType<typeof useCampusBuildings>, panel: ReturnType<typeof useCampusPanel>,
  reviews: ReturnType<typeof useCampusReviews>, setActionError: (message: string) => void,
) {
  const { authState, canPost, hasUniversityEmail } = useAuth()
  const { building, room, buildings } = campus
  const posts = useBuildingPosts({
    building, room, refreshBuildings: campus.refresh,
    onSelectRoom: selectCampusLocation,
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

  function resetPosting() {
    reviews.reset()
    posts.setIsOpen(false)
  }

  function resumePosting(target: Building, intent: Intent, fromRedirect: boolean) {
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

  function requestBuildingPostLogin(buildingId: string) {
    account.openLogin({ type: 'add', buildingId })
  }

  function requestRoomLogin(type: 'review' | 'room-access') {
    if (authState.user && !hasUniversityEmail) {
      setActionError('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
    } else if (building && room) {
      account.openLogin({ type, buildingId: building.id, roomId: room.id })
    }
  }

  function openReview(review: Review | null = null) {
    if (!room) return
    setActionError('')
    reviews.openEditor(room.id, review)
    panel.expand()
  }

  function toggleBuildingPost() {
    if (!building) return
    setActionError('')
    if (!canPost) {
      if (hasUniversityEmail) requestBuildingPostLogin(building.id)
      else setActionError('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
      return
    }
    if (!posts.isOpen) {
      if (!building.rooms.length) posts.setMode('room')
      panel.expand()
    }
    posts.setIsOpen(open => !open)
  }

  return { posts, account, resetPosting, setPostingIntent, openReview, requestRoomLogin, toggleBuildingPost }
}
