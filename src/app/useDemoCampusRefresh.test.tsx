// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { sessionFixture } from '../../tests/support/session'
import { campusKey } from '../shared/lib/campusQueries'
import { useDemoCampusRefresh } from './useDemoCampusRefresh'

it('skips refresh in hidden demo tabs and invalidates only the active demo scope on focus', () => {
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const { wrapper, client } = sessionFixture('demo', 'ready', true, true)
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const { unmount } = renderHook(useDemoCampusRefresh, { wrapper })
  try {
    act(() => { vi.advanceTimersByTime(60000) })
    expect(invalidate).not.toHaveBeenCalled()
    visibility.mockReturnValue('visible')
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: campusKey('demo') })
  } finally {
    unmount()
    visibility.mockRestore()
    vi.useRealTimers()
  }
  window.dispatchEvent(new Event('focus'))
  expect(invalidate).toHaveBeenCalledOnce()
})
