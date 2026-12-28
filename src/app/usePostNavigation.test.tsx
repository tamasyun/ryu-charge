// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { usePostNavigation } from './usePostNavigation'
import { selectCampusLocation, useCampusHistory, useCampusSelection } from '../features/campus/useCampusSelection'

it('guards unsaved drafts, blocks navigation during saving, and removes the browser guard on exit', () => {
  const { result, rerender, unmount } = renderHook(editing => usePostNavigation(editing), { initialProps: true })
  const leave = vi.fn()
  const attempt = () => act(() => result.current.navigate(leave))
  const unload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  attempt()
  expect(leave).toHaveBeenCalledTimes(1)
  expect(unload()).toBe(true)
  const draft = { saving: false, hasChanges: () => true }
  result.current.draftRef.current = draft
  expect(unload()).toBe(false)
  attempt()
  act(() => result.current.confirmation?.onCancel())
  expect(result.current.confirmation).toBeNull()
  attempt()
  draft.saving = true
  act(() => result.current.confirmation?.onConfirm())
  attempt()
  expect(leave).toHaveBeenCalledTimes(1)
  draft.saving = false
  attempt()
  act(() => result.current.confirmation?.onConfirm())
  expect(leave).toHaveBeenCalledTimes(2)
  attempt()
  rerender(false)
  expect(result.current.confirmation).toBeNull()
  expect(unload()).toBe(true)
  unmount()
})

it('restores the current position on cancel or save and replays only the approved back navigation', async () => {
  const reset = vi.fn()
  history.replaceState({ tab: 1 }, '', '/?building=b')
  const view = renderHook(() => {
    const drafts = usePostNavigation(true)
    const selection = useCampusSelection()
    useCampusHistory(drafts, reset)
    return { drafts, selection }
  })
  const draft = { saving: false, hasChanges: () => true }
  const pop = () => new Promise<void>(resolve => window.addEventListener('popstate', () => resolve(), { once: true }))
  async function backAndRestore() {
    await act(async () => {
      const first = pop()
      history.back()
      await first
      await pop()
    })
  }
  try {
    act(() => selectCampusLocation('b', 'r'))
    view.result.current.drafts.draftRef.current = draft
    await backAndRestore()
    expect(view.result.current.selection.roomId).toBe('r')
    expect(location.search).toBe('?building=b&room=r')
    expect(view.result.current.drafts.confirmation).toBeTruthy()
    act(() => view.result.current.drafts.confirmation?.onCancel())
    draft.saving = true
    await backAndRestore()
    expect(view.result.current.drafts.confirmation).toBeNull()
    expect(reset).not.toHaveBeenCalled()
    draft.saving = false
    await backAndRestore()
    await act(async () => {
      const approved = pop()
      view.result.current.drafts.confirmation?.onConfirm()
      await approved
    })
    expect(reset).toHaveBeenCalledExactlyOnceWith('b')
    expect(view.result.current.selection).toEqual({ buildingId: 'b', roomId: null })
    expect(history.state).toEqual({ tab: 1 })
    view.result.current.drafts.draftRef.current = null
    await act(async () => {
      const forward = pop()
      history.forward()
      await forward
    })
    expect(view.result.current.selection.roomId).toBe('r')
    expect(reset).toHaveBeenCalledTimes(2)
  } finally {
    view.unmount()
    history.replaceState(null, '', '/')
  }
})
