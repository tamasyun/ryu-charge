import { useEffect, useEffectEvent, useState } from 'react'
import type { DraftNavigation } from '../../shared/lib/draft'

const selectionChanged = 'campus-selection-change'

function position(): number {
  return window.history.state?.campusPosition ?? 0
}

export function selectCampusLocation(buildingId: string | null, roomId: string | null = null, { replace = false } = {}) {
  const url = new URL(window.location.href)
  const params = url.searchParams
  if (buildingId) params.set('building', buildingId)
  else params.delete('building')
  if (buildingId && roomId) params.set('room', roomId)
  else params.delete('room')
  if (url.href === window.location.href) return

  const { history } = window
  if (replace) history.replaceState(history.state, '', url)
  else history.pushState({ ...history.state, campusPosition: position() + 1 }, '', url)
  window.dispatchEvent(new Event(selectionChanged))
}

export function useCampusSelection() {
  const [search, setSearch] = useState(() => window.location.search)
  useEffect(() => {
    const select = () => setSearch(window.location.search)
    window.addEventListener(selectionChanged, select)
    return () => window.removeEventListener(selectionChanged, select)
  }, [])

  const params = new URLSearchParams(search)
  return {
    buildingId: params.get('building'),
    roomId: params.get('room'),
  }
}

// popstate はキャンセルできない。未保存時は元の履歴位置に戻してから確認し、
// 同意された移動だけを再実行する。復元中に画面やフォームは切り替えない。
export function useCampusHistory(drafts: DraftNavigation, onHistory: (buildingId: string | null) => void) {
  const blocked = useEffectEvent(() => {
    const draft = drafts.draftRef.current
    return draft && (draft.saving || draft.hasChanges())
  })
  const confirm = useEffectEvent((resume: () => void) => drafts.navigate(resume))
  const reset = useEffectEvent(() => {
    const destination = new URLSearchParams(window.location.search)
    onHistory(destination.get('building'))
  })

  useEffect(() => {
    let current = position()
    let restoring = 0
    let approved: number | null = null

    function select() {
      current = position()
    }

    function pop() {
      const target = position()
      const delta = target - current
      if (restoring && delta === 0) {
        const offset = restoring
        restoring = 0
        confirm(() => {
          approved = current + offset
          window.history.go(offset)
        })
        return
      }
      if (delta && approved !== target && blocked()) {
        restoring = delta
        window.history.go(-delta)
        return
      }
      approved = null
      window.dispatchEvent(new Event(selectionChanged))
      reset()
    }

    window.addEventListener('popstate', pop)
    window.addEventListener(selectionChanged, select)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener(selectionChanged, select)
    }
  }, [])
}
