import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { useCampusPanel } from '../useCampusPanel'

afterEach(cleanup)

it('restores defaults on a deep link and preserves the original list state across consecutive details', () => {
  const { result, rerender } = renderHook(hasDetails => useCampusPanel(hasDetails), { initialProps: true })
  act(() => {
    result.current.expand()
    result.current.layoutProps.onCloseDesktop()
  })
  act(() => result.current.restoreList())
  expect(result.current.layoutProps).toMatchObject({ snapIndex: 1, isDesktopOpen: true })
  rerender(false)
  act(() => {
    result.current.layoutProps.onSnapIndexChange(0)
    result.current.layoutProps.onCloseDesktop()
  })
  act(() => result.current.rememberList())
  rerender(true)
  act(() => {
    result.current.expand()
    result.current.openDesktop()
  })
  act(() => result.current.rememberList())
  act(() => result.current.restoreList())
  expect(result.current.layoutProps).toMatchObject({ snapIndex: 0, isDesktopOpen: false })
})
