// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { useRoomDependencies } from '../useRoomDependencies'

afterEach(cleanup)

it('skips the dependency check for visitors and ignores the previous room after a failed check', async () => {
  const first = { id: 'one', outlets: [] }
  const next = { id: 'two', outlets: [] }
  const { result, rerender } = renderHook(({ room, enabled }) => useRoomDependencies(room, enabled), {
    initialProps: { room: first, enabled: false },
  })
  expect(requests).toHaveLength(0)
  reply(true)
  rerender({ room: first, enabled: true })
  await waitFor(() => expect(result.current).toBe(true))
  expect(await requests[0].json()).toEqual({ p_room: 'one' })
  reply({ message: 'forbidden' }, 403)
  rerender({ room: next, enabled: true })
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(await requests[1].json()).toEqual({ p_room: 'two' })
  expect(result.current).toBe(false)
})

it('discards an older response even after reselecting the same room', async () => {
  const room = { id: 'one', outlets: [] }
  const pending = Promise.withResolvers<Response>()
  const fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(pending.promise).mockResolvedValue(Response.json(false))
  vi.stubGlobal('fetch', fetcher)
  const { result, rerender } = renderHook(enabled => useRoomDependencies(room, enabled), { initialProps: true })
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
  rerender(false)
  rerender(true)
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  await act(async () => pending.resolve(Response.json(true)))
  expect(result.current).toBe(false)
})
