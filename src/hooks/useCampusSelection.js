import { useEffect, useSyncExternalStore } from 'react'

const selectionChanged = 'campus-selection-change'

function subscribe(listener) {
  window.addEventListener('popstate', listener)
  window.addEventListener(selectionChanged, listener)
  return () => {
    window.removeEventListener('popstate', listener)
    window.removeEventListener(selectionChanged, listener)
  }
}

function getSearch() {
  return window.location.search
}

export function selectCampusLocation(buildingId, roomId = null, { replace = false } = {}) {
  const url = new URL(window.location.href)
  const params = url.searchParams
  if (buildingId) params.set('building', buildingId)
  else params.delete('building')
  if (buildingId && roomId) params.set('room', roomId)
  else params.delete('room')
  if (url.href === window.location.href) return

  const method = replace ? 'replaceState' : 'pushState'
  window.history[method](window.history.state, '', url)
  window.dispatchEvent(new Event(selectionChanged))
}

export function useCampusSelection(onHistoryNavigation) {
  const search = useSyncExternalStore(subscribe, getSearch)
  useEffect(() => {
    window.addEventListener('popstate', onHistoryNavigation)
    return () => window.removeEventListener('popstate', onHistoryNavigation)
  }, [onHistoryNavigation])

  const params = new URLSearchParams(search)
  return {
    buildingId: params.get('building'),
    roomId: params.get('room'),
  }
}
