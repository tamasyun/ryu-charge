// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useMediaQuery } from '../../src/hooks/useMediaQuery.js'

function createMatchMediaMock(initialMatchesByQuery) {
  const states = new Map(Object.entries(initialMatchesByQuery))
  const listenersByQuery = new Map()
  const removeSpy = vi.fn()

  const matchMedia = vi.fn(query => {
    if (!listenersByQuery.has(query)) listenersByQuery.set(query, new Set())
    const listeners = listenersByQuery.get(query)
    return {
      get matches() {
        return states.get(query) ?? false
      },
      media: query,
      addEventListener(type, listener) {
        if (type === 'change') listeners.add(listener)
      },
      removeEventListener(type, listener) {
        if (type === 'change') {
          listeners.delete(listener)
          removeSpy(query, listener)
        }
      },
    }
  })

  function trigger(query, nextMatches) {
    states.set(query, nextMatches)
    for (const listener of [...(listenersByQuery.get(query) ?? [])]) {
      listener({ matches: nextMatches, media: query })
    }
  }

  return { matchMedia, trigger, listenersByQuery, removeSpy }
}

function Probe({ query }) {
  const matches = useMediaQuery(query)
  return <output data-testid="matches">{String(matches)}</output>
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('updates when the media query match state changes', () => {
  const mock = createMatchMediaMock({ '(max-width: 760px)': false })
  vi.stubGlobal('matchMedia', mock.matchMedia)

  const { getByTestId } = render(<Probe query="(max-width: 760px)" />)
  expect(getByTestId('matches').textContent).toBe('false')

  act(() => mock.trigger('(max-width: 760px)', true))
  expect(getByTestId('matches').textContent).toBe('true')
})

it('updates immediately and resubscribes when the query changes', () => {
  const mock = createMatchMediaMock({
    '(max-width: 760px)': false,
    '(orientation: landscape)': true,
  })
  vi.stubGlobal('matchMedia', mock.matchMedia)

  const { getByTestId, rerender } = render(<Probe query="(max-width: 760px)" />)
  expect(getByTestId('matches').textContent).toBe('false')
  expect(mock.listenersByQuery.get('(max-width: 760px)').size).toBe(1)

  rerender(<Probe query="(orientation: landscape)" />)
  expect(getByTestId('matches').textContent).toBe('true')
  expect(mock.listenersByQuery.get('(max-width: 760px)').size).toBe(0)
  expect(mock.listenersByQuery.get('(orientation: landscape)').size).toBe(1)
})

it('unsubscribes from matchMedia on unmount', () => {
  const mock = createMatchMediaMock({ '(max-width: 760px)': false })
  vi.stubGlobal('matchMedia', mock.matchMedia)

  const { unmount } = render(<Probe query="(max-width: 760px)" />)
  expect(mock.listenersByQuery.get('(max-width: 760px)').size).toBe(1)

  unmount()
  expect(mock.listenersByQuery.get('(max-width: 760px)').size).toBe(0)
  expect(mock.removeSpy).toHaveBeenCalledTimes(1)
})