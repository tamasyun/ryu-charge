// @vitest-environment jsdom
import { renderHook, cleanup } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { useLinkedRequest } from '../useLinkedRequest'

afterEach(cleanup)

test('許可後だけ申請リンクを開き、他の検索条件と履歴を保持する', () => {
  const id = '12345678-1234-1234-1234-123456789abc'
  history.replaceState({ page: 1 }, '', '/?building=b&request=' + id + '&reviewRequest=1#map')
  const open = vi.fn()
  const { rerender } = renderHook(enabled => useLinkedRequest(enabled, open), { initialProps: false })
  expect(open).not.toHaveBeenCalled()
  rerender(true)
  expect(open).toHaveBeenCalledWith({ id, admin: true })
  expect(location.search + location.hash).toBe('?building=b#map')
  expect(history.state).toEqual({ page: 1 })
  rerender(false)
  rerender(true)
  expect(open).toHaveBeenCalledTimes(1)
})

test('不正な申請IDでは開かない', () => {
  history.replaceState(null, '', '/?request=invalid')
  const open = vi.fn()
  renderHook(() => useLinkedRequest(true, open))
  expect(open).not.toHaveBeenCalled()
  expect(location.search).toBe('?request=invalid')
})
