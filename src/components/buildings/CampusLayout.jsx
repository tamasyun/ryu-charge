import CampusMap from '../map/CampusMap'
import BuildingDetailsPanel from './BuildingDetailsPanel'

export default function CampusLayout({ map, panel, children }) {
  const { snapIndex, isMobile, isDesktopOpen, building, sheetHeight } = panel
  const className = [
    'map-layout',
    snapIndex === 2 && 'sheet-expanded',
    isMobile && !building && snapIndex === 0 && 'sheet-collapsed',
    !isMobile && !isDesktopOpen && 'desktop-panel-collapsed',
  ].filter(Boolean).join(' ')

  return (
    <main className={className} style={isMobile ? { '--sheet-height': sheetHeight } : undefined}>
      <CampusMap {...map} />
      <BuildingDetailsPanel {...panel}>{children}</BuildingDetailsPanel>
    </main>
  )
}
