import type { CampusBuilding as Building } from './useCampusBuildings'
import type { useCampusPanel } from './useCampusPanel'
import type { RequestTarget } from '../requests'
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { Drawer } from '@base-ui/react/drawer'
import PostActionsMenu from '../../shared/components/PostActionsMenu'
import BuildingCounts from './BuildingCounts'
import CloseIcon from '../../shared/components/CloseIcon'

type Column = { building: Building; roomList: React.ReactNode; footer: React.ReactNode }
type PanelProps = ReturnType<typeof useCampusPanel>['layoutProps'] & Omit<Column, 'building'> & {
  building: Building | null
  directory: React.ReactNode
  children?: React.ReactNode
  editor: React.ReactNode
  onBack: () => void
  onBackToDirectory: () => void
  openRequest: ((target: RequestTarget) => void) | null
  searching: boolean
  roomId?: string
  onClose: (options?: { collapse?: boolean }) => void
  onOpenDesktop: () => void
}

export default function BuildingDetailsPanel({
  building,
  directory,
  roomList,
  editor,
  onBack,
  onBackToDirectory,
  split,
  animate,
  openRequest,
  searching,
  roomId,
  isMobile,
  snapPoints,
  snapIndex,
  sheetHeight,
  onSnapIndexChange,
  onClose,
  overviewRequest,
  children,
  footer,
  // PC版の開閉状態と操作関数を受け取る
  isDesktopOpen = true,
  onOpenDesktop,
  onCloseDesktop,
}: PanelProps) {
  const singleColumnRoom = split ? null : roomId
  const showRoom = Boolean(split && roomId)
  const depth = Number(showRoom) + Number(Boolean(editor))
  const shifted = depth > 0
  const roomContentRef = useRef<HTMLDivElement>(null)
  const directoryId = useId()
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const directoryRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [popupNode, setPopupNode] = useState<HTMLDivElement | null>(null)
  const previousBuildingId = useRef<string | null>(null)
  const buildingId = building?.id ?? null
  const directoryTitle = searching ? '検索結果' : '建物一覧'
  // 選択は即座に解除し、閉じるアニメーションの間だけ教室一覧を残す。
  const [closingColumn, setClosingColumn] = useState<Column | null>(null)
  if (closingColumn && (building || !isDesktopOpen || !split || !animate)) setClosingColumn(null)
  const displayedBuilding = building ?? closingColumn?.building
  const title = displayedBuilding?.name ?? directoryTitle
  const Title = isMobile ? Drawer.Title : 'h2'
  const Content = isMobile ? Drawer.Content : 'div'
  const collapsed = isMobile ? !building && snapIndex === 0 : !isDesktopOpen

  useEffect(() => {
    if (!closingColumn && contentRef.current) contentRef.current.scrollTop = 0
  }, [buildingId, overviewRequest, singleColumnRoom, closingColumn])

  useEffect(() => {
    const roomContent = roomContentRef.current
    if (!roomContent) return
    roomContent.scrollTop = 0
    const list = contentRef.current
    const active = list?.querySelector('[aria-current="true"]')
    if (!active || !list) return
    const row = active.getBoundingClientRect()
    const viewport = list.getBoundingClientRect()
    if (row.top < viewport.top) list.scrollTop += row.top - viewport.top
    if (row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom
  }, [showRoom, roomId])

  useEffect(() => {
    if (directoryRef.current) directoryRef.current.scrollTop = 0
  }, [overviewRequest])

  useEffect(() => {
    if (buildingId && split) {
      directoryRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
    }
  }, [buildingId, split])

  useEffect(() => {
    const previous = previousBuildingId.current
    previousBuildingId.current = buildingId
    if (previous === buildingId) return
    if (buildingId || document.activeElement === document.body) {
      titleRef.current?.focus({ preventScroll: true })
    }
  }, [buildingId])

  useEffect(() => {
    const visibleArea = popupNode?.querySelector('.sheet-visible-area')
    const layout = document.querySelector<HTMLElement>('.map-layout')
    if (!isMobile || !visibleArea || !layout) return

    const updateHeight = () => {
      layout.style.setProperty('--map-sheet-height', `${visibleArea.getBoundingClientRect().height}px`)
    }
    const observer = new ResizeObserver(updateHeight)
    observer.observe(visibleArea)
    updateHeight()
    return () => {
      observer.disconnect()
      layout.style.removeProperty('--map-sheet-height')
    }
  }, [isMobile, popupNode])

  function handleCloseButtonClick() {
    if (!isMobile && building) {
      if (split && !shifted && animate) {
        setClosingColumn({ building, roomList, footer })
      }
      onBack()
      return
    }
    if (building) return onClose({ collapse: true })
    if (isMobile) onSnapIndexChange(0)
    else onCloseDesktop?.()
  }

  const onEscape = useEffectEvent(handleCloseButtonClick)
  useEffect(() => {
    if (collapsed || isMobile) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || event.isComposing) return
      if (event.target instanceof Element && event.target.closest?.('input, textarea, select, [contenteditable]') &&
        !event.target.closest('.add-form, .post-editor')) return
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]')) return
      onEscape()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [collapsed, isMobile])

  const closeLabel = editor ? '投稿を閉じる' : showRoom ? '教室詳細を閉じる' : building ? '詳細を閉じる' : '一覧を閉じる'
  const closeButton = (
    <button type="button" className="close-button" aria-label={closeLabel}
      onClick={handleCloseButtonClick}>
      <CloseIcon />
    </button>
  )

  const header = (
    <div className="detail-header">
      <div>
        {showRoom && (
          <button className="column-back" type="button" onClick={onBackToDirectory} aria-label={directoryTitle + 'に戻る'}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m10 3-5 5 5 5" /></svg>
            {directoryTitle}
          </button>
        )}
        <Title id={titleId} ref={closingColumn ? null : titleRef} tabIndex={-1}>{title}</Title>
        {displayedBuilding && !showRoom && <BuildingCounts building={displayedBuilding} />}
      </div>
      {building && openRequest && <PostActionsMenu label="建物"
        onRequest={() => openRequest({ kind: 'building', buildingId, action: 'name' })}
        onRequestDelete={() => openRequest({ kind: 'building', buildingId, action: 'delete' })} />}
      {!shifted && !closingColumn && closeButton}
    </div>
  )

  const content = (
    <Content
      ref={contentRef}
      className="detail-content"
      data-base-ui-swipe-ignore="y"
    >
      {closingColumn?.roomList || roomList || children}
    </Content>
  )

  const buildingColumn = (
    <div className="campus-column building-column" inert={depth === 2 || Boolean(closingColumn)}>
      {header}
      {content}
      {!shifted && (closingColumn?.footer ?? footer)}
    </div>
  )

  const label = isMobile ? title + 'を開く' : '一覧を開く'
  const openButton = collapsed && (
    <button
      type="button"
      className="map-list-button"
      aria-label={label}
      title={label}
      aria-expanded={false}
      onClick={isMobile ? () => onSnapIndexChange(searching ? snapPoints.length - 1 : 1) : onOpenDesktop}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 7h14M5 12h14M5 17h14" />
      </svg>
    </button>
  )

  if (isMobile && collapsed) return openButton
  if (!isMobile) {
    return <>
      {openButton}
      <aside className="detail-panel desktop-detail-panel" inert={collapsed} data-split={split && Boolean(building || closingColumn)}
        data-closing={Boolean(closingColumn)}
        onAnimationEnd={event => {
          if (event.animationName === 'columns-close') setClosingColumn(null)
        }}
        data-depth={depth} aria-label={editor ? '投稿' : undefined}
        aria-labelledby={editor ? undefined : split && !shifted ? directoryId : titleId}>
        {split && (
          <div className="campus-column directory-column" inert={shifted}>
            <div className="detail-header">
              <h2 id={directoryId} tabIndex={-1} ref={building ? null : titleRef}>
                {directoryTitle}
              </h2>
              {!building && closeButton}
            </div>
            <div ref={directoryRef} className="detail-content">{directory}</div>
          </div>
        )}
        {(!split || building || closingColumn) && buildingColumn}
        {showRoom && (
          <div className="campus-column room-column" data-reading={Boolean(editor)}>
            <div className="detail-header">
              <h2>教室詳細</h2>
              {!editor && closeButton}
            </div>
            <div className="detail-content" ref={roomContentRef}>{children}</div>
            {!editor && footer}
          </div>
        )}
        {editor && (
          <div className="campus-column editor-column">
            <div className="detail-header">
              <h2>投稿</h2>
              {closeButton}
            </div>
            <div className="detail-content">{editor}</div>
            {footer}
          </div>
        )}
      </aside>
    </>
  }

  const sheetStyle: React.CSSProperties & { '--sheet-height': string } = { '--sheet-height': sheetHeight }
  const expanded = snapIndex === snapPoints.length - 1
  const panelLabel = building ? '建物詳細' : title
  return (
    <Drawer.Root
      open
      onOpenChange={(open, eventDetails) => {
        if (open) return
        eventDetails.cancel()
        if (building) onClose()
        else onSnapIndexChange(0)
      }}
      modal={false}
      disablePointerDismissal
      snapPoints={snapPoints}
      snapToSequentialPoints
      snapPoint={snapPoints[snapIndex]}
      onSnapPointChange={point => {
        const index = point == null ? -1 : snapPoints.indexOf(point)
        if (building && index === 0) onClose()
        else if (index >= 0) onSnapIndexChange(index)
      }}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Viewport className="mobile-drawer-viewport" style={sheetStyle}>
            <Drawer.Popup ref={setPopupNode} className="detail-panel mobile-detail-panel" initialFocus={titleRef}>
              <div className="sheet-visible-area">
                <div className="sheet-drag-area">
                  <button
                    type="button"
                    className="sheet-handle"
                    aria-label={panelLabel + (expanded ? 'を縮める' : 'を広げる')}
                    aria-expanded={expanded}
                    onClick={() => onSnapIndexChange(expanded ? 1 : snapPoints.length - 1)}
                  />
                  {header}
                </div>
                {content}
                {footer}
              </div>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  )
}
