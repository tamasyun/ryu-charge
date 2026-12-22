import { useEffect, useRef } from 'react'
import { Tooltip, useMap } from 'react-leaflet'
import BuildingCounts from '../buildings/BuildingCounts'

function positionLabel(map, tooltip, isMobile) {
  const container = map.getContainer()
  const selected = container.querySelector('.building-marker-selected')
  const label = tooltip.getElement()
  if (!selected || !label) return

  const bounds = container.getBoundingClientRect()
  const pin = selected.getBoundingClientRect()
  const x = pin.left + pin.width / 2
  const y = pin.top + pin.height / 2
  const width = label.offsetWidth
  const height = label.offsetHeight
  const dx = (pin.width + width) / 2 + 10
  const dy = (pin.height + height) / 2 + 10
  const obstacles = Array.from(container.querySelectorAll('.building-marker, .location-dot, .leaflet-control-zoom, .map-location button'),
    node => node.getBoundingClientRect())
  const sides = isMobile ? [[0, -dy], [0, dy], [dx, 0], [-dx, 0]] : [[dx, 0], [0, -dy], [0, dy], [-dx, 0]]
  const positions = [...sides, [dx, -dy], [-dx, -dy], [dx, dy], [-dx, dy]]

  // Leaflet の中心アンカーからの相対位置を選び、混雑時にも隠れるピンを最小限にする。
  let offset = sides[0]
  let fewest = Infinity
  for (const [left, top] of positions) {
    const box = new DOMRect(x + left - width / 2, y + top - height / 2, width, height)
    if (box.left < bounds.left || box.right > bounds.right || box.top < bounds.top || box.bottom > bounds.bottom) continue
    const overlaps = obstacles.filter(rect => rect.right + 4 > box.left && rect.left - 4 < box.right &&
      rect.bottom + 4 > box.top && rect.top - 4 < box.bottom).length
    if (overlaps < fewest) {
      offset = [left, top]
      fewest = overlaps
    }
    if (!overlaps) break
  }
  tooltip.options.offset = offset
  tooltip.update()
}

export default function BuildingTooltip({ building, isMobile }) {
  const map = useMap()
  const ref = useRef(null)
  useEffect(() => {
    const tooltip = ref.current
    const place = () => positionLabel(map, tooltip, isMobile)
    const observer = new ResizeObserver(place)
    // URL から直接開いた場合、親のマーカーが後から地図に追加される。
    function observeLabel() {
      observer.observe(tooltip.getElement())
      place()
    }
    tooltip.on('add', observeLabel)
    if (tooltip.isOpen()) observeLabel()
    map.on('moveend resize', place)
    return () => {
      tooltip.off('add', observeLabel)
      observer.disconnect()
      map.off('moveend resize', place)
    }
  }, [map, isMobile, building])

  return (
    <Tooltip ref={ref} permanent direction="center" opacity={1} className="building-label">
      <strong>{building.name}</strong>
      <BuildingCounts building={building} />
      <div>コンセント設備：合計 {building.rooms.reduce((total, room) => total + room.outlets.length, 0)} 件</div>
    </Tooltip>
  )
}
