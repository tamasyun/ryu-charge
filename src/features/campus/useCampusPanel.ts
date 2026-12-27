import { useRef, useState } from 'react'
import { useMediaQuery } from '../../shared/hooks/useMediaQuery'

const SNAP_POINTS = {
  list: {
    portrait: ['56px', 0.3, 0.85],
    landscape: ['56px', 0.4, 0.8],
  },
  details: {
    portrait: ['56px', 0.4, 0.85],
    landscape: ['56px', 0.5, 0.8],
  },
}

export function useCampusPanel(hasDetails: boolean) {
  const isMobile = useMediaQuery('(max-width: 760px)')
  const isLandscape = useMediaQuery('(orientation: landscape)')
  const split = useMediaQuery('(min-width: 1100px)')
  const animate = useMediaQuery('(prefers-reduced-motion: no-preference)')
  const [snapIndex, setSnapIndex] = useState(1)
  const previousList = useRef<{ snapIndex: number; isDesktopOpen: boolean } | null>(null)
  const [overviewRequest, setOverviewRequest] = useState(0)
  const [isDesktopOpen, setIsDesktopOpen] = useState(true)
  const snapPoints = SNAP_POINTS[hasDetails ? 'details' : 'list'][isLandscape ? 'landscape' : 'portrait']
  const snap = snapPoints[snapIndex]

  return {
    split,
    rememberList() {
      if (!hasDetails) previousList.current = { snapIndex, isDesktopOpen }
    },
    restoreList() {
      setSnapIndex(previousList.current?.snapIndex ?? 1)
      setIsDesktopOpen(previousList.current?.isDesktopOpen ?? true)
    },
    restoreHeight: () => setSnapIndex(1),
    expand: () => setSnapIndex(2),
    openDesktop: () => setIsDesktopOpen(true),
    requestOverview: () => setOverviewRequest(request => request + 1),
    layoutProps: {
      split, animate,
      isMobile, overviewRequest, isDesktopOpen, snapIndex, snapPoints,
      sheetHeight: typeof snap === 'number' ? `${snap * 100}dvh` : snap,
      onSnapIndexChange: setSnapIndex,
      onCloseDesktop: () => setIsDesktopOpen(false),
    },
  }
}
