// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useMinuteClock } from './useMinuteClock'

it('stops ticking in a hidden tab and realigns to the next exact minute on return', () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  try {
    vi.setSystemTime(59999)
    const { result, unmount } = renderHook(() => useMinuteClock())
    expect(result.current).toBe(59999)
    act(() => { vi.advanceTimersByTime(1) })
    expect(result.current).toBe(60000)
    hidden.mockReturnValue(true)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      vi.advanceTimersByTime(125000)
    })
    expect(result.current).toBe(60000)
    hidden.mockReturnValue(false)
    act(() => { window.dispatchEvent(new Event('pageshow')) })
    expect(result.current).toBe(185000)
    act(() => { vi.advanceTimersByTime(55000) })
    expect(result.current).toBe(240000)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    hidden.mockRestore()
    vi.useRealTimers()
  }
})
