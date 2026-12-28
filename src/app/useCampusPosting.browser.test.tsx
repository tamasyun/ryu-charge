import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { sessionFixture } from '../../tests/support/session'
import { useCampusBuildings } from '../features/campus/useCampusBuildings'
import { useCampusPanel } from '../features/campus/useCampusPanel'
import { useCampusReviews } from '../features/reviews'
import { useCampusNavigation } from './useCampusNavigation'
import { useCampusPosting } from './useCampusPosting'

const initialUrl = location.href
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  history.replaceState(null, '', initialUrl)
})

function mount(response: Response) {
  const ctx = sessionFixture()
  const original = window.fetch.bind(window)
  const reads: Request[] = []
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    if (url.origin === location.origin) return original(req)
    reads.push(req)
    if (req.method !== 'GET' || url.origin !== 'https://browser-test.invalid') throw new Error('Unexpected request')
    return response.clone()
  })
  const setActionError = vi.fn()
  const view = renderHook(() => {
    const campus = useCampusBuildings({ buildingId: 'b', roomId: null })
    const panel = useCampusPanel(Boolean(campus.building))
    const reviews = useCampusReviews(campus.building)
    const posting = useCampusPosting(campus, panel, reviews, setActionError)
    const navigation = useCampusNavigation({ panel, building: campus.building, posts: posting.posts, resetPosting: posting.resetPosting,
      searching: false, setPostingIntent: posting.setPostingIntent, setActionError })
    return { campus, panel, reviews, posting, navigation }
  }, { wrapper: ctx.wrapper })
  return { ...view, reads }
}

it.each(['接続できません', ''])('keeps navigation and posting inactive after a failed building lookup (%s)', async message => {
  const { result, reads } = mount(Response.json({ message }, { status: 403 }))
  await waitFor(() => expect(result.current.campus.error).toBe(message || '建物を取得できませんでした。'))
  act(() => {
    result.current.navigation.selectRoom('missing')
    result.current.posting.openReview()
    result.current.posting.requestRoomLogin('review')
    result.current.posting.toggleBuildingPost()
  })
  expect(location.href).toBe(initialUrl)
  expect(result.current.reviews.editor).toBeNull()
  expect(result.current.posting.posts.isOpen).toBe(false)
  expect(result.current.posting.account.dialogProps.login.open).toBe(false)
  expect(reads.map(req => req.method)).toEqual(['GET'])
})

it('chooses room creation for an empty building and safely drops an expired room link', async () => {
  const { result } = mount(Response.json([{ id: 'b', name: '新棟', latitude: 26, longitude: 127, rooms: [] }]))
  await waitFor(() => expect(result.current.campus.building?.name).toBe('新棟'))
  act(() => result.current.posting.toggleBuildingPost())
  expect(result.current.posting.posts.formProps.formMode).toBe('room')
  expect(result.current.posting.posts.isOpen).toBe(true)
  act(() => result.current.posting.toggleBuildingPost())
  expect(result.current.posting.posts.isOpen).toBe(false)
  act(() => result.current.posting.setPostingIntent({ type: 'review', buildingId: 'b', roomId: 'removed' }))
  await act(async () => { await new Promise(requestAnimationFrame) })
  expect(result.current.reviews.editor).toBeNull()
  expect(location.href).toBe(initialUrl)
  act(() => result.current.posting.setPostingIntent({ type: 'add', buildingId: 'b' }))
  await waitFor(() => expect(result.current.posting.posts.isOpen).toBe(true))
  expect(result.current.posting.posts.formProps.formMode).toBe('room')
  expect(new URL(location.href).searchParams.get('building')).toBe('b')
})
