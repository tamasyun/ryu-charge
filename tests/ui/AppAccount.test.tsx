// @vitest-environment jsdom
import App from '../../src/App'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({
  user: initialUser(),
  photos: {},
  reviewAuthor: '旧名',
  buildings: [{ id: 'building', name: '建物', rooms: [{ id: 'room', name: '教室', user_id: 'user-1', author_nickname: '旧名',
    outlets: [{ id: 'outlet', user_id: 'other', author_nickname: '他の投稿者' }] }] }],
}))
vi.mock('../../src/data/supabase', () => ({ appAuth: {
  onAuthStateChange(callback: (event: string, session: { user: { id: string } | null } | null) => void) { callback('INITIAL_SESSION', { user: fixture.user }); return { data: { subscription: { unsubscribe() {} } } } },
} }))
vi.mock('../../src/features/campus/buildings', () => ({ fetchBuildings: async () => fixture.buildings, createRoom: vi.fn(), createOutlet: vi.fn() }))
vi.mock('../../src/features/photos/RoomPhotos.ts', () => ({ fetchRoomPhotos: async () => fixture.photos, uploadRoomPhotos: vi.fn() }))
vi.mock('../../src/shared/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }))
vi.mock('../../src/features/reviews/useReviewOverview', () => ({ useReviewOverview: () => ({}) }))
vi.mock('../../src/features/account/useAccount', () => ({ useAccount: function useAccount() {
  const [profile, updateProfile] = useState({ id: 'user-1', nickname: '旧名' })
  return { profile, updateProfile, status: 'ready', reloadProfile() {} }
} }))
vi.mock('../../src/features/map/CampusMap', () => ({ default: ({ onSelectBuilding, buildings }: MapProps) => buildings.length > 0 && <button onClick={() => onSelectBuilding(buildings[0])}>建物を開く</button> }))
vi.mock('../../src/features/campus/BuildingDetailsPanel', () => ({ default: ({ children, footer }: React.PropsWithChildren<{footer: React.ReactNode}>) => <div>{children}{footer}</div> }))
vi.mock('../../src/features/campus/BuildingRooms', () => ({ default: ({ building, roomPhotos = {}, onSelectRoom, roomContent }: { building: typeof fixture.buildings[number]; roomPhotos?: import('../../src/features/photos/RoomPhotos').PhotoMap; onSelectRoom(id: string): void; roomContent: React.ReactNode }) => <div>
  <span>{building.rooms[0].author_nickname}</span><span>{building.rooms[0].outlets[0].author_nickname}</span>
  {(roomPhotos.room ?? []).map(photo => <img key={photo.id} src={photo.image_url} alt="教室の写真" />)}
  <button onClick={() => onSelectRoom('room')}>教室を開く</button>
  {roomContent}
</div> }))
vi.mock('../../src/features/reviews/reviews', () => ({
  checkUserHasReviewed: async () => true,
  fetchReviews: async () => [{
    id: 'review', rating: 5, author_nickname: fixture.reviewAuthor, user_id: 'user-1', created_at: '2026-11-07T00:00:00Z',
  }],
  deleteReview: vi.fn(),
}))
vi.mock('../../src/features/reviews/ReviewForm', () => ({ default: ({ roomName }: {roomName: string}) => <p>{roomName}のレビューを投稿</p> }))
vi.mock('../../src/features/account/LoginDialog', () => ({ default: () => null }))
vi.mock('../../src/features/account/ProfileDialog', () => ({ default: () => null }))
vi.mock('../../src/features/account/AccountSettingsDialog', () => ({ default: ({ open, onSaved, onClose, onDeleted }: {open: boolean; onSaved(profile: {id: string; nickname: string}): void; onClose(): void; onDeleted(): void}) => open && <div role="dialog" aria-label="アカウント設定">
  <button onClick={() => { fixture.reviewAuthor = '更新名'; onSaved({ id: 'user-1', nickname: '更新名' }); onClose() }}>テスト用に名前を保存</button>
  <button onClick={() => { fixture.photos = {}; onDeleted() }}>テスト用にアカウントを削除</button>
</div> }))

beforeEach(() => {
  fixture.user = { id: 'user-1', email: 'student@ie.u-ryukyu.ac.jp' }
  fixture.photos = { room: [{ id: 'photo', image_url: '/own.webp' }] }
  fixture.reviewAuthor = '旧名'
})
afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

it('username opens settings; saving updates header and equipment authors and refreshes reviews', async () => {
  await act(async () => render(<App />))
  fireEvent.click(await screen.findByRole<HTMLButtonElement>('button', { name: '建物を開く' }))
  fireEvent.click(await screen.findByRole<HTMLButtonElement>('button', { name: '教室を開く' }))
  expect(await screen.findByText('旧名', { selector: '.review-item .contributor-name' }, { timeout: 5000 })).toBeTruthy()
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '旧名のアカウント設定' }))
  expect(await screen.findByRole('dialog', { name: 'アカウント設定' })).toBeTruthy()
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'テスト用に名前を保存' }))
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '更新名のアカウント設定' })).toBeTruthy()
  expect(screen.getByText('更新名', { selector: 'span' })).toBeTruthy()
  expect(screen.getByText('他の投稿者')).toBeTruthy()
  expect(await screen.findByText('更新名', { selector: '.review-item .contributor-name' })).toBeTruthy()
})

it('account deletion refreshes room photos even when the retained room IDs do not change', async () => {
  await act(async () => render(<App />))
  fireEvent.click(await screen.findByRole<HTMLButtonElement>('button', { name: '建物を開く' }))
  expect(await screen.findByAltText('教室の写真')).toBeTruthy()
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '旧名のアカウント設定' }))
  const remove = await screen.findByRole<HTMLButtonElement>('button', { name: 'テスト用にアカウントを削除' })
  await act(async () => fireEvent.click(remove))
  expect(screen.queryByAltText('教室の写真')).toBeNull()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'ログイン' })).toBeTruthy()
  expect(await screen.findByText('他の投稿者')).toBeTruthy()
})

it('restores the review destination after an authentication redirect', async () => {
  window.history.replaceState(null, '', '/?rc_intent=review&rc_building=building&rc_room=room&source=test')
  try {
    render(<App />)
    expect(await screen.findByText('教室のレビューを投稿')).toBeTruthy()
    const params = new URLSearchParams(window.location.search)
    expect(params.get('building')).toBe('building')
    expect(params.get('room')).toBe('room')
    expect(params.get('source')).toBe('test')
    expect(params.has('rc_intent')).toBe(false)
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

it('opens the building post after authentication and closes it when the account is deleted', async () => {
  window.history.replaceState(null, '', '/?rc_intent=add&rc_building=building')
  render(<App />)

  expect(await screen.findByRole('heading', { name: 'データを追加' }, { timeout: 4000 })).toBeTruthy()
  expect(new URLSearchParams(window.location.search).get('building')).toBe('building')
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '旧名のアカウント設定' }))
  fireEvent.click(await screen.findByRole<HTMLButtonElement>('button', { name: 'テスト用にアカウントを削除' }))

  expect(await screen.findByRole<HTMLButtonElement>('button', { name: 'ログイン' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'データを追加' })).toBeNull()
})

it('does not open a redirected building post for an account without a university email', async () => {
  fixture.user = { id: 'other-user', email: 'student@example.com' }
  window.history.replaceState(null, '', '/?building=building&rc_intent=add&rc_building=building')
  render(<App />)

  fireEvent.click(await screen.findByRole<HTMLButtonElement>('button', { name: '追加できません' }))
  expect((await screen.findByRole('alert')).textContent).toContain('大学メール以外のアカウントでは投稿できません。')
  expect(screen.queryByRole('heading', { name: 'データを追加' })).toBeNull()
})

function initialUser(): { id: string; email: string } | null { return null }

type MapProps = { buildings: typeof fixture.buildings; onSelectBuilding(building: typeof fixture.buildings[number]): void }
