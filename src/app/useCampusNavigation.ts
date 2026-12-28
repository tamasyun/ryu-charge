import type { useCampusPanel, Building } from '../features/campus'
import type { useCampusPosting } from './useCampusPosting'
import { useState } from 'react'
import { selectCampusLocation } from '../features/campus'

export function useCampusNavigation({ panel, building, posts, resetPosting, searching, setPostingIntent, setActionError }: {
  panel: ReturnType<typeof useCampusPanel>
  building: Building | null
  posts: ReturnType<typeof useCampusPosting>['posts']
  resetPosting: () => void
  searching: boolean
  setPostingIntent: (intent: null) => void
  setActionError: (message: string) => void
}) {
  const [directRoomId, setDirectRoomId] = useState<string | null>(null)
  function resetAfterHistoryNavigation(destinationId: string | null) {
    resetPosting()
    posts.setMode('outlet')
    setPostingIntent(null)
    setActionError('')
    if (searching && !destinationId) panel.expand()
    else panel.restoreHeight()
    panel.openDesktop()
  }

  function selectBuilding(target: { id: string; rooms: readonly unknown[] }, roomId: string | null = null) {
    panel.rememberList()
    setDirectRoomId(roomId)
    selectCampusLocation(target.id, roomId)
    resetPosting()
    posts.setMode(target.rooms.length ? 'outlet' : 'room')
    setActionError('')
    panel.restoreHeight()
    panel.openDesktop()
  }

  function selectRoom(roomId: string | null) {
    if (!building) return
    selectCampusLocation(building.id, roomId)
    resetPosting()
  }

  function clearSelection() {
    selectCampusLocation(null)
    resetPosting()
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

  return { resetAfterHistoryNavigation, directRoomId, selectBuilding, selectRoom, deselectBuilding, closeDetails, openBuildingList }
}
