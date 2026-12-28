// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { selectCampusLocation, useCampusHistory, useCampusSelection } from '../useCampusSelection'

it('preserves unrelated state, avoids duplicate history and clears rooms when changing buildings', () => {
  history.replaceState({ tab: 3 }, '', '/?request=42#detail')
  const push = vi.spyOn(history, 'pushState')
  const onHistory = vi.fn()
  const { result, unmount } = renderHook(() => {
    const selection = useCampusSelection()
    useCampusHistory({ draftRef: { current: null }, navigate: vi.fn() }, onHistory)
    return selection
  })
  act(() => selectCampusLocation('b', 'r'))
  act(() => selectCampusLocation('b', 'r'))
  expect(push).toHaveBeenCalledTimes(1)
  expect(result.current).toEqual({ buildingId: 'b', roomId: 'r' })
  act(() => selectCampusLocation('next', null, { replace: true }))
  expect(result.current).toEqual({ buildingId: 'next', roomId: null })
  expect(push).toHaveBeenCalledTimes(1)
  act(() => selectCampusLocation(null, 'stale'))
  expect(location.search + location.hash).toBe('?request=42#detail')
  expect(history.state).toEqual({ tab: 3, campusPosition: 2 })
  act(() => {
    history.replaceState(null, '', '/?building=b')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  expect(result.current).toEqual({ buildingId: 'b', roomId: null })
  expect(onHistory).toHaveBeenCalledExactlyOnceWith('b')
  unmount()
  push.mockRestore()
})
