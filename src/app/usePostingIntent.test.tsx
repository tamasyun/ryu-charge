// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { readRedirectIntent } from './authRedirect'
import { usePostingIntent } from './usePostingIntent'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  history.replaceState(null, '', '/')
})

it.each([
  ['rc_intent=add&rc_building=b', { type: 'add', buildingId: 'b' }],
  ['rc_intent=room-access&rc_building=b&rc_room=r', { type: 'room-access', buildingId: 'b', roomId: 'r' }],
  ['rc_intent=review&rc_building=b', null],
  ['rc_intent=unknown&rc_building=b&rc_room=r', null],
  ['rc_intent=add', null],
] as const)('validates the post-login destination %s', (query, expected) => {
  history.replaceState(null, '', '/?' + query)
  expect(readRedirectIntent()).toEqual(expected)
})

it('waits for posting rights and buildings, consumes the redirect only once and preserves unrelated URL state', () => {
  vi.useFakeTimers()
  history.replaceState({ n: 1 }, '', '/?building=b&rc_intent=review&rc_building=b&rc_room=r#info')
  const resume = vi.fn()
  const buildings = [{ id: 'b' }]
  const { rerender } = renderHook(({ allowed, ready }) => usePostingIntent(allowed, ready ? buildings : [], resume),
    { initialProps: { allowed: false, ready: true } })
  act(() => { vi.advanceTimersToNextFrame() })
  rerender({ allowed: true, ready: false })
  act(() => { vi.advanceTimersToNextFrame() })
  expect(resume).not.toHaveBeenCalled()
  rerender({ allowed: true, ready: true })
  act(() => { vi.advanceTimersToNextFrame() })
  expect(resume).toHaveBeenCalledWith(buildings[0], { type: 'review', buildingId: 'b', roomId: 'r' }, true)
  expect(location.search + location.hash).toBe('?building=b#info')
  expect(history.state).toEqual({ n: 1 })
  rerender({ allowed: true, ready: true })
  act(() => { vi.advanceTimersToNextFrame() })
  expect(resume).toHaveBeenCalledTimes(1)
})

it('cancels a pending resume on logout and ignores a removed building', () => {
  vi.useFakeTimers()
  const resume = vi.fn()
  const buildings = [{ id: 'b' }]
  const { result, rerender } = renderHook(allowed => usePostingIntent(allowed, buildings, resume), { initialProps: true })
  act(() => result.current({ type: 'add', buildingId: 'b' }))
  rerender(false)
  act(() => { vi.advanceTimersToNextFrame() })
  expect(resume).not.toHaveBeenCalled()
  act(() => result.current({ type: 'add', buildingId: 'missing' }))
  rerender(true)
  act(() => { vi.advanceTimersToNextFrame() })
  expect(resume).not.toHaveBeenCalled()
  act(() => result.current({ type: 'add', buildingId: 'b' }))
  act(() => { vi.advanceTimersToNextFrame() })
  expect(resume).toHaveBeenCalledWith(buildings[0], { type: 'add', buildingId: 'b' }, false)
})
