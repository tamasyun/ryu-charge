// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { reply } from '../../../../tests/support/rest'
import { sessionFixture } from '../../../../tests/support/session'
import { campusKey } from '../../../shared/lib/campusQueries'
import { useCampusReviews } from '../useCampusReviews'

afterEach(cleanup)

const original = { id: 'own', user_id: 'student', rating: 2, created_at: '2026-11-05', image_url: null, comment: '訂正前' }
const updated = { ...original, rating: 4, comment: '訂正後' }
const list = campusKey('student', 'reviews', 'list', 'r')

it('updates only the matching cached demo review and preserves a newly opened editor', () => {
  const { client, wrapper } = sessionFixture('student', 'ready', true, true)
  const other = { ...original, id: 'other', user_id: 'another' }
  client.setQueryData(list, [other, original])
  const { result } = renderHook(() => useCampusReviews(null), { wrapper })
  act(() => result.current.openEditor('r', original))
  const save = result.current.handleSubmitted
  act(() => result.current.openEditor('second'))
  act(() => save(updated))
  expect(result.current.editor?.roomId).toBe('second')
  expect(client.getQueryData(list)).toEqual([other, updated])
  expect(client.getQueryData(campusKey('student', 'reviews', 'posted', 'r'))).toBe(true)
  expect(client.getQueryData(campusKey('student', 'reviews', 'posted', 'second'))).toBeUndefined()
})

it('ignores a stale save and refresh after switching users', () => {
  const { client, wrapper, session } = sessionFixture('student', 'ready', true, true)
  client.setQueryData(list, [original])
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const { result } = renderHook(() => useCampusReviews(null), { wrapper })
  act(() => result.current.openEditor('r', original))
  session.isCurrentSession.mockReturnValue(false)
  act(() => {
    result.current.handleSubmitted(updated)
    result.current.refreshReviews()
  })
  expect(invalidate).not.toHaveBeenCalled()
  expect(client.getQueryData(list)).toEqual([original])
  expect(result.current.savedDemoRoom).toBeNull()
})

it('distinguishes an unavailable overview from a room that has no reviews', async () => {
  const { wrapper } = sessionFixture()
  reply({ message: 'forbidden' }, 403)
  const { result, rerender } = renderHook(id => useCampusReviews({ id, rooms: [{ id }] }), { wrapper, initialProps: 'a' })
  await waitFor(() => expect(result.current.overview.status).toBe('error'))
  reply([])
  rerender('b')
  await waitFor(() => expect(result.current.overview.status).toBe('ready'))
  expect(result.current.overview.byRoom).toEqual({})
})

it('invalidates a demo list without inserting an unscoped response after closing the editor', () => {
  const { client, wrapper } = sessionFixture('student', 'ready', true, true)
  client.setQueryData(list, [original])
  const { result } = renderHook(() => useCampusReviews(null), { wrapper })
  act(() => result.current.openEditor('r'))
  act(() => result.current.closeEditor())
  act(() => result.current.handleSubmitted(updated))
  expect(client.getQueryData(list)).toEqual([original])
  expect(client.getQueryState(list)?.isInvalidated).toBe(true)
  expect(result.current.savedDemoRoom).toBeNull()
})
