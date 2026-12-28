import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { demoAccount } from '../../../data/demo/account'
import { sessionFixture } from '../../../../tests/support/session'
import { useRoomPhotos } from '../useRoomPhotos'

afterEach(() => {
  cleanup()
  demoAccount.signOut()
  vi.restoreAllMocks()
})

function mount(id: string | null, failed: boolean | string = false) {
  const ctx = sessionFixture(id)
  const error = vi.fn()
  const original = window.fetch.bind(window)
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    if (new URL(req.url).origin === location.origin) return original(req)
    if (req.method !== 'GET') throw new Error('外部への書き込みは禁止')
    if (failed === false) return Response.json([])
    return Response.json({ message: failed === true ? '権限がありません' : failed }, { status: 403 })
  })
  const { result } = renderHook(() => useRoomPhotos({ rooms: [{ id: 'r' }] }, error), { wrapper: ctx.wrapper })
  return { result, error, client: ctx.client, session: ctx.session, add: result.current.roomProps.onAddPhotos }
}

it('reports a read failure and refuses an anonymous upload', async () => {
  const { result, error, add } = mount(null, true)
  await waitFor(() => expect(result.current.error).toBe('権限がありません'))
  await add('r', [])
  expect(error).toHaveBeenCalledWith(expect.stringContaining('大学メール'))
})

it.each([true, false])('unlocks after an invalid batch and updates only the current session (%s)', async current => {
  demoAccount.signIn()
  const file = new File([await (await fetch('/tests/fixtures/metadata.png')).blob()], 'image.png', { type: 'image/png' })
  const { result, error, session, add } = mount('student')
  await waitFor(() => expect(result.current.roomProps.roomPhotos).toEqual({}))
  await add('unknown', [file])
  expect(error).toHaveBeenCalledWith(expect.stringContaining('教室を確認'))
  await act(async () => { await add('r', Array(6).fill(file)) })
  expect(error).toHaveBeenLastCalledWith(expect.stringContaining('5枚'))
  session.isCurrentSession.mockReturnValue(current)
  await act(async () => { await Promise.all([add('r', [file]), add('r', [file])]) })
  expect(demoAccount.rows('photos')).toHaveLength(1)
  expect(result.current.roomProps.uploadingRoomId).toBeNull()
  expect(result.current.roomProps.photoProgress).toBeNull()
  if (current) {
    await waitFor(() => expect(result.current.roomProps.roomPhotos?.r).toMatchObject([{ image_url: expect.stringMatching(/^data:image\//) }]))
  } else {
    expect(result.current.roomProps.roomPhotos).toEqual({})
  }
})

it('does not populate the previous cache if the session switches during cancellation', async () => {
  demoAccount.signIn()
  const file = new File([await (await fetch('/tests/fixtures/metadata.png')).blob()], 'image.png', { type: 'image/png' })
  const { client, result, session, add } = mount('student')
  await waitFor(() => expect(client.isFetching()).toBe(0))
  const cancel = client.cancelQueries.bind(client)
  const cancellation = vi.spyOn(client, 'cancelQueries').mockImplementation(async (...args) => {
    await cancel(...args)
    session.isCurrentSession.mockReturnValue(false)
  })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  await act(async () => { await add('r', [file]) })
  expect(cancellation).toHaveBeenCalledOnce()
  expect(invalidate).not.toHaveBeenCalled()
  expect(result.current.roomProps.roomPhotos).toEqual({})
  expect(result.current.roomProps.uploadingRoomId).toBeNull()
})

it('does not show a previous user’s failed upload to the next session', async () => {
  demoAccount.signIn()
  const file = new File(['bad'], 'invalid.png', { type: 'image/png' })
  const { result, session, error, add } = mount('student')
  await act(async () => {
    const uploading = add('r', [file])
    session.isCurrentSession.mockReturnValue(false)
    await uploading
  })
  expect(error.mock.calls).toEqual([['']])
  expect(result.current.roomProps.uploadingRoomId).toBeNull()
  expect(result.current.roomProps.photoProgress).toBeNull()
  expect(demoAccount.rows('photos')).toEqual([])
})

it('reports an explicit read failure even when the response contains no explanation', async () => {
  const { result } = mount('student', '')
  await waitFor(() => expect(result.current.error).toBe('教室の写真を取得できませんでした。'))
  expect(result.current.roomProps.roomPhotos).toBeUndefined()
})

it('recovers the uploaded object after a database denial and unlocks the photo picker', async () => {
  const ctx = sessionFixture()
  const error = vi.fn()
  const original = window.fetch.bind(window)
  const file = new File([await (await original('/tests/fixtures/metadata.png')).blob()], 'test.png', { type: 'image/png' })
  const methods: string[] = []
  let uploaded = ''
  const journal = 'ryu-charge:photo-recovery'
  const previous = localStorage.getItem(journal)
  try {
    vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
      const req = new Request(input, init)
      const url = new URL(req.url)
      if (url.origin === location.origin) return original(req)
      if (url.origin !== 'https://browser-test.invalid') throw new Error('Unexpected origin')
      methods.push(req.method)
      if (url.pathname.includes('/object/public/')) {
        expect(url.pathname.endsWith(uploaded)).toBe(true)
        return new Response(null, { status: 404 })
      }
      if (req.method === 'GET') return Response.json([])
      if (url.pathname.endsWith('/room_photos')) {
        return Response.json({ code: '42501', message: 'denied' }, { status: 403 })
      }
      if (req.method === 'DELETE') {
        expect(await req.json()).toEqual({ prefixes: [uploaded] })
        return Response.json([{ name: uploaded }])
      }
      uploaded = url.pathname.split('room-photos/')[1]
      return Response.json({ Key: uploaded, Id: '1' })
    })
    const { result } = renderHook(() => useRoomPhotos({ rooms: [{ id: 'r' }] }, error), { wrapper: ctx.wrapper })
    await waitFor(() => expect(result.current.roomProps.roomPhotos).toEqual({}))
    await act(async () => result.current.roomProps.onAddPhotos('r', [file]))
    expect(methods).toEqual(['GET', 'POST', 'POST', 'DELETE', 'GET'])
    expect(error).toHaveBeenLastCalledWith('写真を追加できませんでした。')
    expect(result.current.roomProps.uploadingRoomId).toBeNull()
    expect(result.current.roomProps.roomPhotos).toEqual({})
    expect(localStorage.getItem(journal)).not.toContain(uploaded)
  } finally {
    if (previous === null) localStorage.removeItem(journal)
    else localStorage.setItem(journal, previous)
  }
})
