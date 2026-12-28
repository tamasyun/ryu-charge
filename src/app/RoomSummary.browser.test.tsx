import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import BuildingRooms from '../features/campus/BuildingRooms'
import { RoomReviewSummary } from '../features/reviews'

afterEach(cleanup)

it('filters by current availability, keeps the selected ID, and distinguishes unavailable review data', async () => {
  const room = { id: 'r', name: '101', floor: 1, outlets: [], created_at: new Date().toISOString(), user_id: null, location_detail: '入口' }
  const props = {
    split: false, onSelectRoom: vi.fn(),
    building: {
      id: 'b', name: '本館', latitude: 26.25, longitude: 127.76, equippedCount: 1,
      availableCount: 1, availableRoomIds: new Set(['r']),
      rooms: [room, { ...room, id: 's', name: '102', floor: null }],
    },
    availabilityFilter: { checked: false, message: '', onChange: vi.fn() },
  }
  const overview = { buildingId: 'b', status: 'ready', byRoom: { r: { count: 2, ratingTotal: 9 } } }
  const summary = (data: typeof overview) => (buildingId: string, id: string) => (
    <RoomReviewSummary overview={data} buildingId={buildingId} roomId={id} />
  )
  const list = { ...props, roomInfo: summary(overview), selectedRoom: null, currentRoomId: 'r', onBackToBuildings: vi.fn() }
  const view = render(<BuildingRooms {...list} />)
  const entry = screen.getByRole('button', { name: /101.*現在利用可能.*評価 4.5/ })
  expect(entry.getAttribute('aria-current')).toBe('true')
  fireEvent.click(entry)
  expect(props.onSelectRoom).toHaveBeenCalledWith('r')
  expect(screen.getByText('レビューなし')).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox'))
  expect(props.availabilityFilter.onChange).toHaveBeenCalledWith(true)
  const filtered = { ...list, availabilityFilter: { ...list.availabilityFilter, checked: true } }
  view.rerender(<BuildingRooms {...filtered} roomInfo={summary({ ...overview, buildingId: 'old' })} />)
  expect(screen.queryByText('102')).toBeNull()
  expect(screen.getByText('レビューを確認中…')).toBeTruthy()
  view.rerender(<BuildingRooms {...filtered} roomInfo={summary({ ...overview, status: 'error' })} />)
  expect(screen.getByText('レビュー取得失敗')).toBeTruthy()
  view.rerender(<BuildingRooms {...filtered} building={{ ...list.building, availableRoomIds: new Set() }} />)
  expect(screen.getByRole('status').textContent).toContain('該当する教室はありません')
  await page.getByRole('button', { name: '← 建物一覧に戻る' }).click()
  expect(list.onBackToBuildings).toHaveBeenCalledOnce()
})
