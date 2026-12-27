// @vitest-environment jsdom
import App from '../../src/App'
import { required } from '../support/required.mts'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({
  buildings: [{ id: 'eng-1', name: '工学部1号館', rooms: [] }],
}))

vi.mock('../../src/data/supabase', () => ({
  appAuth: {
    onAuthStateChange(callback: (event: string, session: { user: { id: string } | null } | null) => void) {
      callback('INITIAL_SESSION', null)
      return { data: { subscription: { unsubscribe() {} } } }
    },
  },
}))
vi.mock('../../src/features/campus/buildings', () => ({
  fetchBuildings: async () => fixture.buildings,
  createRoom: vi.fn(),
  createOutlet: vi.fn(),
}))
vi.mock('../../src/features/photos/RoomPhotos.ts', () => ({
  fetchRoomPhotos: async () => ({}),
  uploadRoomPhotos: vi.fn(),
}))
vi.mock('../../src/shared/hooks/useMediaQuery', () => ({
  useMediaQuery: (query: string) => query.includes('max-width'),
}))
vi.mock('../../src/features/reviews/useReviewOverview', () => ({
  useReviewOverview: () => ({}),
}))
vi.mock('../../src/features/account/useAccount', () => ({
  useAccount: () => ({ profile: null, status: 'ready', reloadProfile: vi.fn(), updateProfile: vi.fn() }),
}))
vi.mock('../../src/features/map/CampusMap', () => ({
  default: ({ buildings, onSelectBuilding }: MapProps) => (
    buildings.length > 0 && <button type="button" onClick={() => onSelectBuilding(buildings[0])}>地図上のピン</button>
  ),
}))
vi.mock('../../src/features/campus/BuildingDetailsPanel', () => ({
  default: ({ building, snapIndex, onSnapIndexChange, onClose, children }: React.ComponentProps<typeof import('../../src/features/campus/BuildingDetailsPanel').default>) => (
    <section data-testid="panel" data-peeking={!building && snapIndex === 0}>
      {!building && snapIndex === 0 ? (
        <button type="button" aria-label="建物一覧を開く" onClick={() => onSnapIndexChange(1)}>
          建物一覧
        </button>
      ) : (
        <>
          <button
            type="button"
            aria-label={building ? '詳細を閉じる' : '建物一覧を閉じる'}
            onClick={building ? () => onClose() : () => onSnapIndexChange(0)}
          >
            閉じる
          </button>
          {children}
        </>
      )}
    </section>
  ),
}))
vi.mock('../../src/features/campus/BuildingRooms', () => ({
  default: ({ building }: {building: {name: string}}) => <div>{building.name}の詳細</div>,
}))
vi.mock('../../src/features/account/LoginDialog', () => ({ default: () => null }))
vi.mock('../../src/features/account/ProfileDialog', () => ({ default: () => null }))
vi.mock('../../src/features/account/AccountSettingsDialog', () => ({ default: () => null }))

afterEach(cleanup)

it('mobile begins with a compact building list and restores it after details', async () => {
  await act(async () => render(<App />))

  expect(screen.getByTestId('panel').getAttribute('data-peeking')).toBe('false')
  expect(required(document.querySelector<HTMLElement>('.map-layout')).classList.contains('sheet-collapsed')).toBe(false)
  expect(await screen.findByRole<HTMLButtonElement>('button', { name: '工学部1号館' })).toBeTruthy()
  expect(required(document.querySelector<HTMLElement>('.map-layout')).style.getPropertyValue('--sheet-height')).toBe('30dvh')

  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '建物一覧を閉じる' }))
  expect(screen.getByTestId('panel').getAttribute('data-peeking')).toBe('true')

  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '建物一覧を開く' }))
  expect(required(document.querySelector<HTMLElement>('.map-layout')).style.getPropertyValue('--sheet-height')).toBe('30dvh')
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '工学部1号館' }))
  expect(await screen.findByText('工学部1号館の詳細')).toBeTruthy()
  expect(required(document.querySelector<HTMLElement>('.map-layout')).style.getPropertyValue('--sheet-height')).toBe('40dvh')
  expect(screen.queryByRole<HTMLButtonElement>('button', { name: '建物一覧を開く' })).toBeNull()
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '詳細を閉じる' }))
  expect(screen.getByTestId('panel').getAttribute('data-peeking')).toBe('false')
  expect(required(document.querySelector<HTMLElement>('.map-layout')).style.getPropertyValue('--sheet-height')).toBe('30dvh')
})

it('tapping a map marker opens building details from the compact list', async () => {
  await act(async () => render(<App />))
  fireEvent.click(await screen.findByRole<HTMLButtonElement>('button', { name: '地図上のピン' }))
  expect(await screen.findByText('工学部1号館の詳細')).toBeTruthy()
  expect(required(document.querySelector<HTMLElement>('.map-layout')).style.getPropertyValue('--sheet-height')).toBe('40dvh')
  fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: '詳細を閉じる' }))
  expect(await screen.findByRole<HTMLButtonElement>('button', { name: '工学部1号館' })).toBeTruthy()
})

type MapProps = { buildings: typeof fixture.buildings; onSelectBuilding(building: typeof fixture.buildings[number]): void }
