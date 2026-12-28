import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import BuildingRooms from '../BuildingRooms'
import type { Room } from '../buildings'

afterEach(cleanup)

function fixture() {
  const room: Room = {
    id: 'r', name: '101', floor: 1, location_detail: '東側', created_at: new Date().toISOString(), user_id: 'owner',
    outlets: [
      { id: 'o', user_id: 'owner', ac_ports: 1, location_detail: '入口' },
      { id: 'x', user_id: 'other', ac_ports: null, location_detail: '窓側' },
    ],
  }
  const building = {
    id: 'b', name: '本館', latitude: 26.25, longitude: 127.76, equippedCount: 1,
    availableCount: 1, availableRoomIds: new Set(['r']),
    rooms: [room, { ...room, id: 's', name: '102', floor: null, outlets: [] }],
  }
  return {
    building, selectedRoom: room, onSelectRoom: vi.fn(), split: false,
    availabilityFilter: { checked: false, message: '', onChange: vi.fn() },
    canPost: true, userId: 'owner', openRequest: null, roomAccess: null,
    onChangeRecord: vi.fn().mockResolvedValue(undefined), onStartEdit: vi.fn(), onAddRoomAccess: vi.fn(),
    roomContent: <p>教室の補足</p>, onAddPhotos: vi.fn(), roomPhotos: {}, photoProgress: null, uploadingRoomId: null,
  }
}

const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
const action = (name: string) => page.getByRole('menuitem', { name, exact: true }).click()

it('offers requests instead of direct edits at the seven-day deadline, including for other users’ outlets', async () => {
  const props = fixture()
  const openRequest = vi.fn()
  const expired = { ...props.selectedRoom, created_at: new Date(Date.now() - 7 * 86400000).toISOString() }
  render(<BuildingRooms {...props} selectedRoom={expired} openRequest={openRequest} />)
  expect(screen.getByText(/期限は終了/)).toBeTruthy()
  await click('教室の操作')
  expect(screen.queryByRole('menuitem', { name: '編集' })).toBeNull()
  await action('変更をリクエスト')
  expect(openRequest).toHaveBeenCalledWith({ kind: 'room', action: 'name', buildingId: 'b', roomId: 'r' })
  await click('コンセント「窓側」の操作')
  await action('削除をリクエスト')
  expect(openRequest).toHaveBeenLastCalledWith({ kind: 'outlet', action: 'delete', buildingId: 'b', roomId: 'r', outletId: 'x' })
  expect(props.onChangeRecord).not.toHaveBeenCalled()
})

it('retains an edited room after a failed save, then commits the trimmed name on retry', async () => {
  const props = fixture()
  props.onChangeRecord.mockRejectedValueOnce(new Error('通信失敗'))
  render(<BuildingRooms {...props} />)
  await click('教室の操作')
  await action('編集')
  const name = await screen.findByLabelText<HTMLInputElement>(/教室名/)
  expect(props.onStartEdit).toHaveBeenCalledOnce()
  fireEvent.change(name, { target: { value: '  演習室  ' } })
  await click('保存する')
  expect((await screen.findByRole('alert')).textContent).toBe('通信失敗')
  expect(name.value).toBe('  演習室  ')
  await click('保存する')
  expect(props.onChangeRecord).toHaveBeenLastCalledWith('rooms', 'r', { name: '演習室', floor: 1, location_detail: '東側' })
  await screen.findByText('教室の補足')
  await click('← 教室一覧に戻る')
  expect(props.onSelectRoom).toHaveBeenCalledWith(null)
})

it('allows cancellation before deletion and reports an unstructured server rejection', async () => {
  const props = fixture()
  props.onChangeRecord.mockRejectedValueOnce({ code: '42501' })
  render(<BuildingRooms {...props} />)
  await click('コンセント「入口」の操作')
  await action('削除')
  await click('キャンセル')
  expect(props.onChangeRecord).not.toHaveBeenCalled()
  await click('コンセント「入口」の操作')
  await action('削除')
  await click('削除する')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('コンセントを削除できませんでした'))
  expect(props.onChangeRecord).toHaveBeenCalledWith('outlets', 'o', null)
})

it('associates photos with the active room and blocks further selection while saving', () => {
  const props = fixture()
  const view = render(<BuildingRooms {...props} />)
  const input = screen.getByLabelText<HTMLInputElement>('101に写真を追加')
  fireEvent.change(input, { target: { files: null } })
  fireEvent.change(input, { target: { files: [] } })
  expect(props.onAddPhotos).not.toHaveBeenCalled()
  const files = [new File(['image'], 'photo.png')]
  fireEvent.change(input, { target: { files } })
  expect(props.onAddPhotos).toHaveBeenCalledWith('r', files)
  for (const [phase, text] of [['processing', '変換中'], ['uploading', 'アップロード中'], ['saving', '保存中']] as const) {
    view.rerender(<BuildingRooms {...props} uploadingRoomId="r" photoProgress={{ phase, current: 1, total: 1 }} />)
    expect(input.disabled).toBe(true)
    expect(screen.getByRole('status').textContent).toContain(text)
  }
})

it('distinguishes missing schedules from a failed read and limits changes to the current author', async () => {
  const props = fixture()
  const mine = {
    id: 'p', user_id: 'owner', room_id: 'r',
    periods: [{ day: 1, start: 0, end: 1440, updatedAt: 1, available: true }],
  }
  const other = {
    ...mine, id: 'q', user_id: 'other',
    periods: [{ day: 1, start: 720, end: 780, updatedAt: 2, available: false }],
  }
  const roomAccess = { data: { posts: [mine, other] }, failed: false }
  const { rerender } = render(<BuildingRooms {...props} roomAccess={{ data: undefined, failed: false }} />)
  expect(screen.getByText('利用時間を読み込み中…')).toBeTruthy()
  rerender(<BuildingRooms {...props} roomAccess={{ data: undefined, failed: true }} />)
  expect(screen.getByRole('alert').textContent).toContain('利用時間を取得')
  expect(screen.queryByText('利用時間を投稿')).toBeNull()
  rerender(<BuildingRooms {...props} roomAccess={roomAccess} />)
  async function expand() {
    await click('曜日別の利用状況')
    fireEvent.click(screen.getByText('投稿一覧（2件）'))
  }
  await expand()
  expect(screen.getByText('月曜 利用不可 12:00–13:00')).toBeTruthy()
  expect(screen.queryByLabelText('利用時間（2件目）の操作')).toBeNull()
  await click('利用時間（1件目）の操作')
  await action('編集')
  await screen.findByText('利用時間を編集')
  await click('キャンセル')
  expect(props.onChangeRecord).not.toHaveBeenCalled()
  await expand()
  await click('利用時間（1件目）の操作')
  await action('削除')
  await click('削除する')
  expect(props.onChangeRecord).toHaveBeenCalledWith('room_access_posts', 'p', null)
})

it('edits the outlet without moving it to a different room', async () => {
  const props = fixture()
  render(<BuildingRooms {...props} />)
  await click('コンセント「入口」の操作')
  await action('編集')
  const input = await screen.findByLabelText<HTMLInputElement>('AC差込口数')
  expect(input.value).toBe('1')
  fireEvent.change(input, { target: { value: '5' } })
  await click('保存する')
  expect(props.onChangeRecord).toHaveBeenCalledWith('outlets', 'o', { room_id: 'r', ac_ports: 5, location_detail: '入口' })
})

it('shows a linked room photo and routes deletion and outlet corrections to their respective requests', async () => {
  const props = fixture()
  const openRequest = vi.fn()
  render(<BuildingRooms {...props} userId="viewer" openRequest={openRequest}
    roomPhotos={{ r: [{ id: 'p', image_url: '/tests/fixtures/metadata.png' }] }} />)
  expect(screen.getByAltText('101のコンセント・教室の写真').getAttribute('src')).toBe('/tests/fixtures/metadata.png')
  await click('教室の操作')
  await action('削除をリクエスト')
  expect(openRequest).toHaveBeenLastCalledWith({ kind: 'room', action: 'delete', buildingId: 'b', roomId: 'r' })
  await click('コンセント「窓側」の操作')
  await action('変更をリクエスト')
  expect(openRequest).toHaveBeenLastCalledWith({ kind: 'outlet', action: 'ports', buildingId: 'b', roomId: 'r', outletId: 'x' })
  expect(props.onChangeRecord).not.toHaveBeenCalled()
})

it('deletes an unlinked room only after the owner confirms', async () => {
  const props = fixture()
  render(<BuildingRooms {...props} selectedRoom={{ ...props.selectedRoom, outlets: [] }} />)
  await click('教室の操作')
  await action('削除')
  expect(props.onChangeRecord).not.toHaveBeenCalled()
  await click('削除する')
  expect(props.onChangeRecord).toHaveBeenCalledWith('rooms', 'r', null)
})

it('expires room editing while the detail panel stays open across the seven-day boundary', () => {
  vi.useFakeTimers()
  try {
    const props = fixture()
    const created_at = new Date(Date.now() - 7 * 86400000 + 1000).toISOString()
    render(<BuildingRooms {...props} selectedRoom={{ ...props.selectedRoom, created_at }} />)
    act(() => { vi.advanceTimersByTime(999) })
    expect(screen.queryByText(/期限は終了/)).toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(screen.getByText(/期限は終了/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '教室の操作' })).toBeNull()
  } finally {
    cleanup()
    vi.useRealTimers()
  }
})

it('distinguishes an empty building from a filtered list and a failure to load hours', () => {
  const props = fixture()
  const list = { ...props, selectedRoom: null, split: true, building: { ...props.building, rooms: [] } }
  const view = render(<BuildingRooms {...list} />)
  expect(screen.getByText('教室はまだ登録されていません。')).toBeTruthy()
  view.rerender(<BuildingRooms {...list} split={false} />)
  expect(screen.queryByRole('checkbox')).toBeNull()
  const filter = { checked: true, onChange: vi.fn(), message: '' }
  view.rerender(<BuildingRooms {...list} split={false} availabilityFilter={filter} />)
  expect(screen.getByRole('status').textContent).toBe('該当する教室はありません')
  view.rerender(<BuildingRooms {...list} availabilityFilter={filter} />)
  expect(screen.getByRole('status').textContent).toBe('この建物には該当する教室がありません')
  view.rerender(<BuildingRooms {...list} availabilityFilter={{ ...filter, message: '利用時間を取得できませんでした。' }} />)
  expect(screen.getByRole('status').textContent).toBe('利用時間を取得できませんでした。')
})

it('restores search results from a room without a floor number', async () => {
  const props = fixture()
  const back = vi.fn()
  render(<BuildingRooms {...props} selectedRoom={props.building.rooms[1]} backToSearch onBackToBuildings={back} />)
  expect(screen.getByRole('heading', { name: /102/ }).textContent).not.toContain('階')
  await click('← 検索結果に戻る')
  expect(back).toHaveBeenCalledOnce()
  expect(props.onSelectRoom).not.toHaveBeenCalled()
})

it('retains a room edit after an unstructured failure and withdraws it when ownership changes', async () => {
  const props = fixture()
  props.onChangeRecord.mockRejectedValueOnce({ code: '42501' })
  const view = render(<BuildingRooms {...props} />)
  await click('教室の操作')
  await action('編集')
  const name = await screen.findByLabelText<HTMLInputElement>(/教室名/)
  fireEvent.change(name, { target: { value: '演習室' } })
  await click('保存する')
  expect((await screen.findByRole('alert')).textContent).toContain('教室を保存できませんでした')
  expect(name.value).toBe('演習室')
  view.rerender(<BuildingRooms {...props} userId="another" />)
  expect(screen.queryByLabelText(/教室名/)).toBeNull()
  expect(screen.queryByRole('button', { name: '教室の操作' })).toBeNull()
  expect(props.onChangeRecord).toHaveBeenCalledOnce()
})

it.each(['outlet', 'hours', 'photo', 'none'])('checks local %s dependencies even for a recent room owner', async dependency => {
  const props = fixture()
  const openRequest = vi.fn()
  const room = dependency === 'outlet' ? props.selectedRoom : { ...props.selectedRoom, outlets: [] }
  const posts = dependency === 'hours' ? [{ id: 'p', user_id: 'owner', room_id: 'r', periods: [] }] : []
  const photos = dependency === 'photo' ? [{ id: 'p', image_url: '/tests/fixtures/metadata.png' }] : []
  const original = window.fetch.bind(window)
  const rpc = vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    if (url.origin === location.origin) return original(req)
    if (url.pathname !== '/rest/v1/rpc/room_has_dependencies') throw new Error('Unexpected request')
    return Response.json(false)
  })
  try {
    render(<BuildingRooms {...props} openRequest={openRequest} selectedRoom={room}
      roomAccess={{ data: { posts }, failed: false }} roomPhotos={{ r: photos }} />)
    await waitFor(() => expect(rpc.mock.calls.some(([input, init]) =>
      new URL(new Request(input, init).url).pathname === '/rest/v1/rpc/room_has_dependencies')).toBe(true))
    await click('教室の操作')
    if (dependency === 'none') {
      await action('削除')
      expect(screen.getByRole('alertdialog')).toBeTruthy()
      expect(openRequest).not.toHaveBeenCalled()
    } else {
      expect(screen.queryByRole('menuitem', { name: '削除' })).toBeNull()
      await action('削除をリクエスト')
      expect(openRequest).toHaveBeenCalledWith({ kind: 'room', action: 'delete', buildingId: 'b', roomId: 'r' })
    }
    expect(props.onChangeRecord).not.toHaveBeenCalled()
  } finally {
    rpc.mockRestore()
  }
})

it('does not send a second outlet edit while the same edit is saving', async () => {
  const props = fixture()
  const pending = Promise.withResolvers<void>()
  props.onChangeRecord.mockReturnValueOnce(pending.promise)
  render(<BuildingRooms {...props} />)
  await click('コンセント「入口」の操作')
  await action('編集')
  const input = await screen.findByLabelText<HTMLInputElement>('AC差込口数')
  fireEvent.change(input, { target: { value: '2' } })
  const form = input.form
  if (!form) throw new Error('編集フォームがありません')
  act(() => {
    form.requestSubmit()
    form.requestSubmit()
  })
  expect(props.onChangeRecord).toHaveBeenCalledExactlyOnceWith('outlets', 'o', { room_id: 'r', ac_ports: 2, location_detail: '入口' })
  await act(async () => pending.resolve())
  expect(screen.queryByLabelText('AC差込口数')).toBeNull()
})

it('guards inline cancellation and withdraws an edit after a permission change on refresh', async () => {
  const props = fixture()
  const drafts = { draftRef: { current: null }, navigate: vi.fn() }
  const view = render(<BuildingRooms {...props} drafts={drafts} />)
  await click('教室の操作')
  await action('編集')
  const name = await screen.findByLabelText<HTMLInputElement>(/教室名/)
  fireEvent.change(name, { target: { value: '未保存の編集' } })
  await click('キャンセル')
  expect(drafts.navigate).toHaveBeenCalledOnce()
  expect(name.value).toBe('未保存の編集')
  view.rerender(<BuildingRooms {...props} drafts={drafts} selectedRoom={{ ...props.selectedRoom, user_id: null }} />)
  expect(screen.queryByLabelText(/教室名/)).toBeNull()
  expect(screen.queryByRole('button', { name: '教室の操作' })).toBeNull()
  expect(props.onChangeRecord).not.toHaveBeenCalled()
})
