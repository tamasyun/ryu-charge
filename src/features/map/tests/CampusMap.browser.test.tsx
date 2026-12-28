import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Map as LeafletMap, TileLayer } from 'leaflet'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CampusMap from '../CampusMap'

const hall = { id: 'a', name: '研究棟', latitude: 26.2508, longitude: 127.7662, availableCount: 1, rooms: [] }
const annex = { ...hall, id: 'b', name: '別館', availableCount: null }

function props() {
  return {
    buildings: [hall, annex], selectedBuilding: null, panelOpen: false, split: false,
    isMobile: false, overviewRequest: 0, onSelectBuilding: vi.fn(), onDeselect: vi.fn(),
  }
}

function watchLocation(state: PermissionState) {
  const status = Object.assign(new EventTarget(), { state, name: 'geolocation', onchange: null })
  const permission = vi.spyOn(navigator.permissions, 'query').mockResolvedValue(status)
  const start = vi.spyOn(navigator.geolocation, 'watchPosition').mockReturnValue(73)
  const clear = vi.spyOn(navigator.geolocation, 'clearWatch').mockImplementation(() => {})
  return {
    start, clear, permission,
    change(value: PermissionState) {
      act(() => {
        status.state = value
        status.dispatchEvent(new Event('change'))
      })
    },
    fix(latitude = hall.latitude) {
      const [success] = start.mock.calls[0]
      act(() => success({
        coords: { latitude, longitude: hall.longitude, accuracy: 8, altitude: null, altitudeAccuracy: null,
          heading: null, speed: null, toJSON() { return this } },
        timestamp: Date.now(), toJSON() { return this },
      }))
    },
    fail(code: 1 | 3) {
      const error = start.mock.calls[0][1]
      if (!error) throw new Error('Missing geolocation error handler')
      act(() => error({ code, message: 'unavailable', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }))
    },
  }
}

beforeEach(() => {
  // Keep Leaflet's real marker, zoom, event and projection logic without downloading tiles.
  vi.spyOn(TileLayer.prototype, 'getTileUrl').mockReturnValue('data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const locate = () => screen.getByRole<HTMLButtonElement>('button', { name: '現在地を拡大して表示' })

it('waits for user intent, handles timeout and permission denial, then unsubscribes on revocation', async () => {
  const geo = watchLocation('prompt')
  const view = render(<CampusMap {...props()} />)
  await waitFor(() => expect(geo.permission).toHaveBeenCalledWith({ name: 'geolocation' }))
  expect(geo.start).not.toHaveBeenCalled()
  fireEvent.click(locate())
  expect(locate().disabled).toBe(true)
  expect(geo.start).toHaveBeenCalledTimes(1)
  geo.fail(3)
  expect(screen.getByText('現在地を取得できませんでした')).toBeTruthy()
  expect(locate().disabled).toBe(false)
  geo.fix(35)
  fireEvent.click(locate())
  expect(screen.getByText('現在地は表示範囲外です')).toBeTruthy()
  expect(screen.queryByTitle('現在地を拡大')).toBeNull()
  geo.fix()
  fireEvent.click(locate())
  fireEvent.click(screen.getByTitle('現在地を拡大'))
  geo.fail(1)
  expect(screen.getByText('位置情報の利用を許可してください')).toBeTruthy()
  expect(geo.clear).toHaveBeenCalledWith(73)
  geo.fix()
  expect(screen.queryByTitle('現在地を拡大')).toBeNull()
  geo.fail(3)
  expect(screen.queryByText('現在地を取得できませんでした')).toBeNull()
  geo.change('granted')
  geo.change('granted')
  expect(geo.start).toHaveBeenCalledTimes(2)
  geo.change('denied')
  expect(locate().disabled).toBe(false)
  view.unmount()
  geo.change('granted')
  expect(geo.start).toHaveBeenCalledTimes(2)
})

it('starts a granted watch immediately and releases it on unmount', async () => {
  const geo = watchLocation('granted')
  const view = render(<CampusMap {...props()} isMobile />)
  await waitFor(() => expect(geo.start).toHaveBeenCalledTimes(1))
  geo.fix()
  expect(screen.getByTitle('現在地を拡大')).toBeTruthy()
  view.unmount()
  expect(geo.clear).toHaveBeenCalledWith(73)
})

it('supports manual positioning without the permission API and keyboard selection of overlapping pins', async () => {
  const geo = watchLocation('prompt')
  geo.permission.mockRejectedValue(new Error('unsupported'))
  const options = props()
  const map = (selectedBuilding: typeof hall | null, overviewRequest: number) => (
    <div className="map-layout">
      <div className="desktop-detail-panel" style={{ width: 200 }} />
      <CampusMap {...options} selectedBuilding={selectedBuilding} panelOpen={!!selectedBuilding} overviewRequest={overviewRequest} />
    </div>
  )
  const view = render(map(null, 0))
  const pin = () => screen.getByTitle(hall.name)
  expect(pin().classList.contains('building-marker-available')).toBe(true)
  expect(screen.getByTitle(annex.name).classList.contains('building-marker-available')).toBe(false)
  fireEvent.keyDown(pin(), { key: 'Escape' })
  expect(options.onSelectBuilding).not.toHaveBeenCalled()
  fireEvent.keyDown(pin(), { key: 'Enter' })
  expect(options.onSelectBuilding).toHaveBeenCalledWith(hall)
  view.rerender(map(hall, 0))
  expect(pin().classList.contains('building-marker-selected')).toBe(true)
  fireEvent.keyDown(pin(), { key: ' ' })
  expect(options.onDeselect).toHaveBeenCalledTimes(1)
  view.rerender(map(null, 1))
  fireEvent.click(locate())
  geo.fix()
  await waitFor(() => expect(screen.getByTitle('地図を拡大').classList.contains('leaflet-disabled')).toBe(true))
  expect(screen.getByTitle('現在地を拡大')).toBeTruthy()
})

it('keeps the map draggable after resizing and cancels a queued focus when the user pans', async () => {
  watchLocation('denied')
  const views = vi.spyOn(LeafletMap.prototype, 'setView')
  const options = props()
  const view = render(<CampusMap {...options} />)
  await screen.findByTitle('研究棟')
  const map = views.mock.contexts[0]
  if (!(map instanceof LeafletMap)) throw new Error('Leaflet map was not initialized')
  map.fire('click')
  expect(options.onDeselect).toHaveBeenCalledOnce()
  const element = map.getContainer()
  element.style.width = '390px'
  element.style.height = '450px'
  map.invalidateSize({ animate: false })
  expect(map.getSize().x).toBe(390)
  expect(map.getSize().y).toBe(450)
  expect(map.dragging.enabled()).toBe(true)
  views.mockClear()
  map.fire('zoomstart')
  view.rerender(<CampusMap {...options} selectedBuilding={hall} />)
  expect(views).not.toHaveBeenCalled()
  map.fire('dragstart')
  map.fire('zoomend')
  expect(views).not.toHaveBeenCalled()
  map.fire('zoomstart')
  view.rerender(<CampusMap {...options} selectedBuilding={{ ...annex, latitude: hall.latitude + 0.001 }} />)
  expect(views).not.toHaveBeenCalled()
  map.fire('zoomend')
  expect(views).toHaveBeenCalledWith(expect.anything(), 17, expect.anything())
})

it('does not start a location watch when permission resolves after unmount', async () => {
  const pending = Promise.withResolvers<PermissionStatus>()
  const query = vi.spyOn(navigator.permissions, 'query').mockReturnValue(pending.promise)
  const watch = vi.spyOn(navigator.geolocation, 'watchPosition').mockReturnValue(1)
  const view = render(<CampusMap {...props()} />)
  await waitFor(() => expect(query).toHaveBeenCalledOnce())
  view.unmount()
  const permission: PermissionStatus = Object.assign(new EventTarget(), {
    state: 'granted' as const, name: 'geolocation', onchange: null,
  })
  const subscribe = vi.spyOn(permission, 'addEventListener')
  await act(async () => pending.resolve(permission))
  expect(subscribe).not.toHaveBeenCalled()
  expect(watch).not.toHaveBeenCalled()
})

it('queues a fresh location until the active zoom finishes', async () => {
  const geo = watchLocation('prompt')
  const views = vi.spyOn(LeafletMap.prototype, 'setView')
  render(<CampusMap {...props()} />)
  await screen.findByTitle('研究棟')
  const map = views.mock.contexts[0]
  if (!(map instanceof LeafletMap)) throw new Error('Missing map')
  fireEvent.click(locate())
  views.mockClear()
  map.fire('zoomstart')
  geo.fix()
  expect(views).not.toHaveBeenCalled()
  map.fire('zoomend')
  expect(views).toHaveBeenCalledWith(expect.anything(), 19, expect.anything())
})

it('cancels pending building focus on deselection without interrupting a zoom across a layout change', async () => {
  watchLocation('denied')
  const views = vi.spyOn(LeafletMap.prototype, 'setView')
  const options = props()
  const view = render(<CampusMap {...options} />)
  await screen.findByTitle('研究棟')
  const map = views.mock.contexts[0]
  if (!(map instanceof LeafletMap)) throw new Error('Leaflet map was not initialized')
  map.setZoom(18, { animate: false })
  const stop = vi.spyOn(map, 'stop')
  views.mockClear()
  map.fire('zoomstart')
  view.rerender(<CampusMap {...options} selectedBuilding={hall} />)
  view.rerender(<CampusMap {...options} isMobile />)
  expect(stop).not.toHaveBeenCalled()
  map.fire('zoomend')
  expect(views).not.toHaveBeenCalled()
  expect(map.getZoom()).toBe(18)
})
