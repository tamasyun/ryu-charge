import { useState } from 'react'
import { createPortal } from 'react-dom'
import BuildingDetailsPanel from './BuildingDetailsPanel'

// レイアウトが切り替わっても同じポータルと DOM を使う。
// 写真の変換中や入力途中のフォームもマウントされたまま移動する。
function createPanelSlot() {
  const host = document.createElement('div')
  host.className = 'campus-slot'
  function attach(parent: HTMLDivElement) {
    parent.append(host)
    return () => host.remove()
  }
  return { host, outlet: <div className="campus-slot" ref={attach} /> }
}

export default function CampusLayout({ map, panel, directory, children }: React.PropsWithChildren<{
  map: React.ReactNode; panel: Omit<React.ComponentProps<typeof BuildingDetailsPanel>, 'directory' | 'children'>
  directory: React.ReactNode
}>) {
  const { snapIndex, isMobile, isDesktopOpen, building, sheetHeight, split, editor } = panel
  const [detailSlot] = useState(createPanelSlot)
  const [editorSlot] = useState(createPanelSlot)
  const sheetStyle: React.CSSProperties & { '--sheet-height': string } = { '--sheet-height': sheetHeight }
  const className = [
    'map-layout',
    snapIndex === 2 && 'sheet-expanded',
    isMobile && !building && snapIndex === 0 && 'sheet-collapsed',
    !isMobile && !isDesktopOpen && 'desktop-panel-collapsed',
  ].filter(Boolean).join(' ')

  return (
    <main className={className} style={isMobile ? sheetStyle : undefined}>
      {map}
      <BuildingDetailsPanel {...panel} editor={split && editor && editorSlot.outlet} directory={directory}>
        {!building ? directory : !split && editor ? editorSlot.outlet : detailSlot.outlet}
      </BuildingDetailsPanel>
      {createPortal(children, detailSlot.host)}
      {createPortal(editor, editorSlot.host)}
    </main>
  )
}
