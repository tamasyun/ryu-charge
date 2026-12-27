import { LatLngBounds, type LatLngTuple, type LatLng, type LatLngExpression, type Map as LeafletMap, type LeafletKeyboardEvent } from 'leaflet'
import type { Tables } from '../../shared/lib/database.types'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DomEvent, latLngBounds } from 'leaflet'
import { MapContainer, Marker, Pane, TileLayer, Tooltip, ZoomControl, useMap, useMapEvent, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import './CampusMap.css'
import { getBuildingMarkerIcon, locationMarkerIcon } from './buildingMarkers'
import { layoutBuildingMarkers } from './utils/layoutBuildingMarkers'

type Building = Tables<'buildings'> & { availableCount: number | null; rooms: readonly unknown[] }
type ViewProps = {
  selectedBuilding: Building | null
  isMobile: boolean
  overviewRequest: number
  split: boolean
  panelOpen: boolean
}
type MarkerProps = {
  buildings: Building[]
  selectedBuilding: Building | null
  onSelectBuilding: (building: Building) => void
  onDeselect: (() => void) | null
}

const CAMPUS_CENTER: LatLngTuple = [26.2508, 127.7662]
const CAMPUS_BOUNDS = latLngBounds([26.241, 127.756], [26.257, 127.776])
const OVERVIEW_ZOOM = 16
const BUILDING_ZOOM = 17
const MAX_ZOOM = 19

function panelInset(map: LeafletMap) {
  const container = map.getContainer()
  const panel = container.closest('.map-layout')?.querySelector<HTMLElement>('.desktop-detail-panel')
  if (!panel || panel.inert) return 0
  // 一覧のスライド中も、移動後の幅でピンの位置と地図の移動範囲を計算する。
  const visible = panel.querySelector<HTMLElement>(':scope[data-closing="true"] > .directory-column') ?? panel
  return panel.offsetLeft + visible.offsetWidth
}

function displayBounds(map: LeafletMap) {
  const inset = panelInset(map)
  if (!inset) return CAMPUS_BOUNDS

  // パネルに隠れる幅とピンの余白だけ、表示用の移動範囲を広げる。
  const edge = 36
  const west = map.project(CAMPUS_BOUNDS.getSouthWest()).subtract([inset + edge, 0])
  const east = map.project(CAMPUS_BOUNDS.getNorthEast()).add([edge, 0])
  return latLngBounds(map.unproject(west), map.unproject(east))
}

function updateMapBounds(map: LeafletMap, keepView = false) {
  let bounds = displayBounds(map)
  if (keepView) {
    // 一覧の開閉で移動制限が変わっても、現在見えている範囲までは許容する。
    bounds = latLngBounds(bounds.getSouthWest(), bounds.getNorthEast()).extend(map.getBounds())
  }
  if (map.options.maxBounds instanceof LatLngBounds && map.options.maxBounds.equals(bounds)) return
  // 以前の制限と新しい制限による自動パンが競合しないよう、先に位置を確定する。
  map.setMaxBounds([])
  map.panInsideBounds(bounds, { animate: false })
  map.setMaxBounds(bounds)
}

function focusMapAt(map: LeafletMap, position: LatLngExpression, isMobile: boolean, zoom: number, smooth = true) {
  const { y: height } = map.getSize()
  const offset: [number, number] = isMobile ? [0, Math.round(height * 0.22)] : [-Math.round(panelInset(map) / 2), -10]
  const center = map.unproject(map.project(position, zoom).add(offset), zoom)
  const animate = smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  map.setView(center, zoom, { animate, duration: 0.2 })
}

function MapView({ selectedBuilding, isMobile, overviewRequest, split, panelOpen }: ViewProps) {
  const map = useMap()
  const initialized = useRef(false)
  const previousPanelOpen = useRef(panelOpen)
  const lastOverviewRequest = useRef(overviewRequest)
  const zooming = useRef(false)
  const pendingView = useRef<(() => void) | null>(null)
  const hasSelection = Boolean(selectedBuilding)
  const latitude = selectedBuilding?.latitude
  const longitude = selectedBuilding?.longitude

  useLayoutEffect(() => {
    updateMapBounds(map, !isMobile && previousPanelOpen.current !== panelOpen)
    previousPanelOpen.current = panelOpen
  }, [map, panelOpen, split, isMobile, hasSelection])

  useLayoutEffect(() => {
    if (initialized.current) return
    initialized.current = true
    focusMapAt(map, CAMPUS_CENTER, isMobile, OVERVIEW_ZOOM, false)
  }, [map, isMobile])

  useMapEvents({
    resize() { updateMapBounds(map) },
    dragstart() { pendingView.current = null },
    zoomstart() { zooming.current = true },
    zoomend() {
      updateMapBounds(map)
      const move = pendingView.current
      zooming.current = false
      pendingView.current = null
      if (move) move()
      else if (!selectedBuilding && map.getZoom() === OVERVIEW_ZOOM) {
        focusMapAt(map, CAMPUS_CENTER, isMobile, OVERVIEW_ZOOM, false)
      }
    },
  })

  useEffect(() => {
    const reset = lastOverviewRequest.current !== overviewRequest
    lastOverviewRequest.current = overviewRequest
    pendingView.current = null
    let move: () => void
    if (reset) {
      move = () => focusMapAt(map, CAMPUS_CENTER, isMobile, OVERVIEW_ZOOM)
    } else if (latitude != null && longitude != null) {
      move = () => focusMapAt(map, [latitude, longitude], isMobile, Math.max(BUILDING_ZOOM, map.getZoom()))
    } else {
      if (!zooming.current) map.stop()
      return
    }

    // 拡大・縮小の途中で押された操作は、アニメーションの完了後に反映する。
    if (zooming.current) pendingView.current = move
    else move()
  }, [map, isMobile, latitude, longitude, overviewRequest, split])

  function focusLocation(position: LatLng) {
    const move = () => focusMapAt(map, position, isMobile, MAX_ZOOM)
    if (zooming.current) pendingView.current = move
    else move()
  }

  return <MapLocation onFocus={focusLocation} />
}

function preventMapDrag(node: HTMLDivElement) {
  DomEvent.disableClickPropagation(node)
  return () => { DomEvent.off(node) }
}

function markerEvents(activate: () => void) {
  return {
    click: activate,
    keydown({ originalEvent }: LeafletKeyboardEvent) {
      if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return
      DomEvent.stop(originalEvent)
      activate()
    },
  }
}

function MapBuildings({ buildings, selectedBuilding, onSelectBuilding, onDeselect }: MarkerProps) {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  const updateZoom = useCallback(() => setZoom(map.getZoom()), [map])
  useMapEvent('zoomend', updateZoom)
  useMapEvent('click', () => onDeselect?.())
  const markers = layoutBuildingMarkers(buildings)

  return (
    <>
      {markers.map(({ building, position: buildingPosition, offset }) => {
        const available = (building.availableCount ?? 0) > 0
        const selected = building.id === selectedBuilding?.id
        return (
          <Marker
            key={building.id}
            position={buildingPosition}
            icon={getBuildingMarkerIcon(selected, zoom, offset, available)}
            title={building.name}
            alt={building.name}
            zIndexOffset={selected ? 1000 : available ? 500 : 0}
            eventHandlers={markerEvents(() => selected ? onDeselect?.() : onSelectBuilding(building))}
          >
            {selected && (
              <Tooltip permanent direction="top" offset={[0, -22]} opacity={1} className="building-label">
                <strong>{building.name}</strong>
              </Tooltip>
            )}
          </Marker>
        )
      })}
    </>
  )
}

function MapLocation({ onFocus }: { onFocus: (position: LatLng) => void }) {
  const map = useMap()
  const [position, setPosition] = useState<LatLng | null>(null)
  const [locating, setLocating] = useState(false)
  const [message, setMessage] = useState('')
  const watching = useRef(false)
  const focusOnFix = useRef(false)

  const startWatching = useCallback(() => {
    if (watching.current) return
    watching.current = true
    setLocating(true)
    setMessage('現在地を取得しています…')
    map.locate({ watch: true, setView: false, enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 })
  }, [map])

  useMapEvents({
    locationfound({ latlng }) {
      if (!watching.current) return
      setLocating(false)
      setPosition(latlng)
      if (!CAMPUS_BOUNDS.contains(latlng)) {
        focusOnFix.current = false
        setMessage('現在地は表示範囲外です')
        return
      }
      setMessage('')
      if (focusOnFix.current) {
        focusOnFix.current = false
        onFocus(latlng)
      }
    },
    locationerror({ code }) {
      if (!watching.current) return
      focusOnFix.current = false
      setLocating(false)
      setMessage(code === 1 ? '位置情報の利用を許可してください' : '現在地を取得できませんでした')
      if (code === 1) {
        watching.current = false
        map.stopLocate()
        setPosition(null)
      }
    },
    movestart() { setMessage('') },
  })

  // 許可済みなら開始し、未許可の場合はボタンを押すまで権限を求めない。
  useEffect(() => {
    let active = true
    let permission: PermissionStatus | undefined
    function permissionChanged() {
      if (permission?.state === 'granted') startWatching()
      else {
        watching.current = false
        focusOnFix.current = false
        map.stopLocate()
        setPosition(null)
        setLocating(false)
        setMessage('')
      }
    }
    async function checkPermission() {
      try {
        const status = await navigator.permissions?.query({ name: 'geolocation' })
        if (!active || !status) return
        permission = status
        permission.addEventListener('change', permissionChanged)
        if (permission?.state === 'granted') startWatching()
      } catch {
        // 権限照会に未対応のブラウザーでは、ボタンから開始する。
      }
    }
    checkPermission()
    return () => {
      active = false
      permission?.removeEventListener('change', permissionChanged)
      watching.current = false
      focusOnFix.current = false
      map.stopLocate()
    }
  }, [map, startWatching])

  function locate() {
    if (position) {
      if (CAMPUS_BOUNDS.contains(position)) {
        setMessage('')
        onFocus(position)
      } else setMessage('現在地は表示範囲外です')
    } else {
      watching.current = false
      map.stopLocate()
      focusOnFix.current = true
      startWatching()
    }
  }

  return (
    <>
      <Pane name="current-location" style={{ zIndex: 640 }}>
        {position && CAMPUS_BOUNDS.contains(position) && (
          <Marker
            position={position}
            icon={locationMarkerIcon}
            title="現在地を拡大"
            alt="現在地を拡大"
            eventHandlers={markerEvents(() => onFocus(position))}
          >
            <Tooltip direction="bottom" offset={[0, 12]} opacity={1} className="building-label">
              現在地
            </Tooltip>
          </Marker>
        )}
      </Pane>
      <div className="map-location" ref={preventMapDrag}>
        <button type="button" aria-label="現在地を拡大して表示" title="現在地を拡大して表示" onClick={locate} disabled={locating} aria-busy={locating}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5 3.8 10.1l7.3 2.8 2.8 7.3 6.6-16.7Z" /></svg>
        </button>
        <p role="status" className="map-location-status">{message}</p>
      </div>
    </>
  )
}

export default function CampusMap({ panelOpen, split, buildings, selectedBuilding, isMobile, overviewRequest, onSelectBuilding, onDeselect }: ViewProps & MarkerProps) {
  return (
    <section className="map-area" aria-label="キャンパスの地図">
      <MapContainer
        className="campus-map"
        center={CAMPUS_CENTER}
        zoom={OVERVIEW_ZOOM}
        minZoom={OVERVIEW_ZOOM}
        maxZoom={MAX_ZOOM}
        maxBounds={CAMPUS_BOUNDS}
        maxBoundsViscosity={1}
        bounceAtZoomLimits={false}
        zoomControl={false}
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={MAX_ZOOM}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        />
        <ZoomControl position="bottomright" zoomInTitle="地図を拡大" zoomOutTitle="地図を縮小" />
        <MapView panelOpen={panelOpen} split={split} selectedBuilding={selectedBuilding} isMobile={isMobile} overviewRequest={overviewRequest} />
        <MapBuildings buildings={buildings} selectedBuilding={selectedBuilding} onDeselect={onDeselect} onSelectBuilding={onSelectBuilding} />
      </MapContainer>
    </section>
  )
}
