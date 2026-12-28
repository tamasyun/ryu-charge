// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { sessionFixture } from '../../../../tests/support/session'
import { CampusEditor } from '../CampusDetails'
import { useBuildingPosts } from '../useBuildingPosts'
import { campusKey } from '../../../shared/lib/campusQueries'

afterEach(cleanup)

const building = { id: 'b', name: '理学部', latitude: 26, longitude: 127, rooms: [] }
const room = { name: '101', floor: 1, location_detail: '入口' }
const outlet = { room_id: 'r', ac_ports: 2, location_detail: '窓側' }
const hours = { room_id: 'r', periods: [{ day: 1, start: 0, end: 60, available: true, updatedAt: 1 }] }

function setup(userId: string | null = 'student') {
  const context = sessionFixture(userId)
  const actions = { requestLogin: vi.fn(), onError: vi.fn(), onSelectRoom: vi.fn(), refreshBuildings: vi.fn().mockResolvedValue(undefined) }
  const { result, rerender } = renderHook<ReturnType<typeof useBuildingPosts>, typeof building | null>(selected => useBuildingPosts({
    ...actions, room: null, building: selected,
  }), { wrapper: context.wrapper, initialProps: building })
  return { ...actions, ...context, result, rerender }
}

it('does not write without a selected building or a posting session', async () => {
  const f = setup(null)
  act(() => f.result.current.setIsOpen(true))
  await act(async () => { await f.result.current.formProps.onSubmit(outlet) })
  expect(f.requestLogin).toHaveBeenCalledExactlyOnceWith('b')
  expect(f.result.current.isOpen).toBe(false)
  f.rerender(null)
  await act(async () => { await f.result.current.formProps.onSubmit(outlet) })
  expect(f.requestLogin).toHaveBeenCalledExactlyOnceWith('b')
  expect(requests).toHaveLength(0)
})

it('locks repeated submissions and distinguishes a saved post from a failed refresh', async () => {
  const f = setup()
  f.refreshBuildings.mockRejectedValueOnce(new Error('offline'))
  act(() => {
    f.result.current.setIsOpen(true)
    f.result.current.setMode('room')
  })
  reply([])
  await act(async () => {
    const submit = f.result.current.formProps.onSubmit
    await Promise.all([submit(room), submit(room)])
  })
  expect(requests).toHaveLength(1)
  expect(await requests[0].json()).toMatchObject({ ...room, building_id: 'b', id: expect.stringMatching(/^room-/) })
  expect(f.onError).toHaveBeenLastCalledWith(expect.stringContaining('変更を保存しました'))
  expect(f.result.current.isOpen).toBe(false)
  expect(f.result.current.saving).toBe(false)
})

it('keeps the form open on rejection and skips refresh if the user changed during retry', async () => {
  const f = setup()
  act(() => f.result.current.setIsOpen(true))
  reply({ code: '42501' }, 403)
  await act(async () => { expect(await f.result.current.formProps.onSubmit(outlet)).toBe(false) })
  expect(f.result.current.isOpen).toBe(true)
  expect(f.onError).toHaveBeenLastCalledWith('追加できませんでした。')
  f.session.isCurrentSession.mockReturnValue(false)
  reply([])
  await act(async () => { await f.result.current.formProps.onSubmit(outlet) })
  expect(await requests[1].json()).toMatchObject(outlet)
  expect(f.refreshBuildings).not.toHaveBeenCalled()
})

it('invalidates only the posting session’s room access cache and selects the submitted room', async () => {
  const f = setup()
  const current = campusKey('student', 'room-access', 'r')
  const other = campusKey('other', 'room-access', 'r')
  for (const key of [current, other]) f.client.setQueryData(key, { posts: [] })
  act(() => f.result.current.setMode('room-access'))
  await act(async () => { expect(await f.result.current.formProps.onSubmit(room)).toBe(false) })
  expect(f.onError).toHaveBeenLastCalledWith('利用時間を確認してください。')
  expect(requests).toHaveLength(0)
  reply([{ id: 'p' }])
  await act(async () => { await f.result.current.formProps.onSubmit(hours) })
  expect(f.onSelectRoom).toHaveBeenCalledExactlyOnceWith('b', 'r')
  expect(f.client.getQueryState(current)?.isInvalidated).toBe(true)
  expect(f.client.getQueryState(other)?.isInvalidated).toBe(false)
  f.session.isCurrentSession.mockReturnValue(false)
  reply([{ id: 'p' }])
  await act(async () => { await f.result.current.formProps.onSubmit(hours) })
  expect(f.onSelectRoom).toHaveBeenCalledOnce()
})

it('validates record type before mutation and routes edits and deletes to the correct table', async () => {
  const f = setup()
  const change = f.result.current.roomProps.onChangeRecord
  await expect(change('rooms', 'r', hours)).rejects.toThrow('編集内容')
  await expect(change('room_access_posts', 'p', room)).rejects.toThrow('利用時間')
  expect(requests).toHaveLength(0)
  reply([{ id: 'p' }])
  await change('room_access_posts', 'p', hours)
  reply([{ id: 'p' }])
  await change('room_access_posts', 'p', null)
  reply([{ id: 'r' }])
  await change('rooms', 'r', room)
  expect(f.refreshBuildings).toHaveBeenCalledOnce()
  expect(requests.map(req => [req.method, new URL(req.url).pathname])).toEqual([
    ['PATCH', '/rest/v1/room_access_posts'], ['DELETE', '/rest/v1/room_access_posts'], ['PATCH', '/rest/v1/rooms'],
  ])
})

it('rejects a stale outlet submission after switching to the room form', async () => {
  const f = setup()
  act(() => f.result.current.setMode('room'))
  await act(async () => { expect(await f.result.current.formProps.onSubmit(outlet)).toBe(false) })
  expect(f.onError).toHaveBeenLastCalledWith('投稿内容を確認してください。')
  expect(requests).toHaveLength(0)
  expect(f.result.current.saving).toBe(false)
})

it('hides an already open building editor if posting permission is lost', async () => {
  const f = setup()
  const Guest = sessionFixture(null).wrapper
  const Student = f.wrapper
  act(() => {
    f.result.current.setMode('room')
    f.result.current.setIsOpen(true)
  })
  const campus = { ...building, equippedCount: 0, availableCount: 0, availableRoomIds: new Set<string>() }
  const editor = <CampusEditor building={campus} posts={f.result.current}
    draftRef={null} navigate={action => action()} />
  const view = render(<Student>{editor}</Student>)
  await screen.findByLabelText('教室名 *', {}, { timeout: 4000 })
  view.rerender(<Guest>{editor}</Guest>)
  expect(screen.queryByLabelText('教室名 *')).toBeNull()
  expect(screen.queryByRole('button', { name: '追加する' })).toBeNull()
  expect(requests).toHaveLength(0)
})

it('refreshes the cache without replacing a new building after a delayed submission', async () => {
  const f = setup()
  const key = campusKey('student', 'room-access', 'r')
  f.client.setQueryData(key, { posts: [] })
  const pending = Promise.withResolvers<Response>()
  vi.stubGlobal('fetch', () => pending.promise)
  act(() => {
    f.result.current.setMode('room-access')
    f.result.current.setIsOpen(true)
  })
  let saved: Promise<unknown> | undefined
  act(() => { saved = f.result.current.formProps.onSubmit(hours) })
  f.rerender({ ...building, id: 'other' })
  await act(async () => {
    pending.resolve(Response.json([{ id: 'post' }]))
    await saved
  })
  expect(f.client.getQueryState(key)?.isInvalidated).toBe(true)
  expect(f.onSelectRoom).not.toHaveBeenCalled()
  expect(f.result.current.isOpen).toBe(true)
})

it('keeps a reopened form open and ignores late refresh errors', async () => {
  const f = setup()
  const pending = Promise.withResolvers<void>()
  f.refreshBuildings.mockReturnValueOnce(pending.promise)
  act(() => f.result.current.setIsOpen(true))
  reply([])
  let saved: Promise<unknown> | undefined
  act(() => { saved = f.result.current.formProps.onSubmit(outlet) })
  await vi.waitFor(() => expect(f.refreshBuildings).toHaveBeenCalledOnce())
  act(() => f.result.current.setIsOpen(false))
  act(() => f.result.current.setIsOpen(true))
  await act(async () => {
    pending.reject(new Error('古い更新'))
    await saved
  })
  expect(f.result.current.isOpen).toBe(true)
  expect(f.onError).toHaveBeenCalledExactlyOnceWith('')
})

it('does not surface rejected writes after a session change', async () => {
  const f = setup()
  const pending = Promise.withResolvers<Response>()
  vi.stubGlobal('fetch', () => pending.promise)
  let saved: Promise<unknown> | undefined
  act(() => { saved = f.result.current.formProps.onSubmit(outlet) })
  f.session.isCurrentSession.mockReturnValue(false)
  await act(async () => {
    pending.resolve(Response.json({ code: '42501' }, { status: 403 }))
    await saved
  })
  expect(f.onError).toHaveBeenCalledExactlyOnceWith('')
})
