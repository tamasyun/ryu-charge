// @vitest-environment jsdom
import { required } from '../../../../tests/support/required.mts'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import BuildingDetailsPanel from '../BuildingDetailsPanel.tsx'

// The Drawer portal deliberately mounts after its parent's first effect.
// This reproduces the lifecycle that previously prevented control tracking.
type DrawerEvents = {
  onSnapPointChange: (value: number | string | null) => void
  onOpenChange: (open: boolean, details: { cancel: () => void }) => void
}
const drawer = vi.hoisted(() => ({ current: emptyDrawer() }))
function emptyDrawer(): DrawerEvents | null { return null }

const geometry = vi.hoisted(() => ({ sheetTop: 300, resize: (): void => { throw new Error('No observer') }, disconnected: false }))

vi.mock('@base-ui/react/drawer', async () => {
  const React = await import('react')
  const Div = React.forwardRef<HTMLDivElement, React.PropsWithChildren<{ initialFocus?: boolean }>>(({ children, ...props }, ref) =>
    React.createElement('div', { ...props, ref }, children))
  const Title = React.forwardRef<HTMLHeadingElement, React.PropsWithChildren<{ initialFocus?: boolean }>>(({ children, ...props }, ref) =>
    React.createElement('h2', { ...props, ref }, children))

  function DelayedPortal({ children }: React.PropsWithChildren) {
    const [mounted, setMounted] = React.useState(false)
    React.useEffect(() => {
      const id = setTimeout(() => setMounted(true), 0)
      return () => clearTimeout(id)
    }, [])
    return mounted ? children : null
  }

  return {
    Drawer: {
      Root: ({ children, ...events }: React.PropsWithChildren<DrawerEvents>) => {
        React.useLayoutEffect(() => {
          drawer.current = events
          return () => { drawer.current = null }
        })
        return children
      },
      VirtualKeyboardProvider: ({ children }: React.PropsWithChildren) => children,
      Portal: DelayedPortal,
      Viewport: Div,
      Popup: React.forwardRef<HTMLDivElement, React.PropsWithChildren<{ initialFocus?: boolean }>>(({ children, initialFocus, ...props }, ref) =>
        React.createElement('div', { ...props, ref, 'data-focus-title': Boolean(initialFocus) }, children)),
      Title,
      Content: Div,
    },
  }
})

const rect = (top: number, bottom: number, width: number) => ({
  x: 0, y: top, top, bottom, left: 0, right: width,
  width, height: bottom - top,
  toJSON() { return this },
})

beforeEach(() => {
  geometry.sheetTop = 300
  geometry.disconnected = false
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { geometry.resize = callback }
    observe() {}
    disconnect() { geometry.disconnected = true }
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('map-layout')) return rect(0, 800, 390)
    if (this.classList.contains('mobile-detail-panel')) return rect(geometry.sheetTop, 784, 360)
    if (this.classList.contains('sheet-visible-area')) {
      return rect(geometry.sheetTop, 784, 360)
    }
    return rect(0, 0, 0)
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function Panel({ snapIndex, onSnapIndexChange = () => {} }: {
  snapIndex: number
  onSnapIndexChange?: React.Dispatch<React.SetStateAction<number>>
}) {
  return (
    <main className="map-layout">
      <BuildingDetailsPanel
        split={false} animate={false} isDesktopOpen={false} onCloseDesktop={() => {}}
        directory={null} roomList={null} footer={null} editor={null} openRequest={null}
        onBack={() => {}} onBackToDirectory={() => {}} onOpenDesktop={() => {}} searching={false}
        building={null}
        isMobile
        snapPoints={['56px', 0.5, 0.85]}
        snapIndex={snapIndex}
        sheetHeight="50dvh"
        onSnapIndexChange={onSnapIndexChange}
        onClose={() => {}}
        overviewRequest={0}
      >
        <ul><li>工学部1号館</li></ul>
      </BuildingDetailsPanel>
    </main>
  )
}

it('observes sheet height after a delayed portal mount and stops when the list is closed', async () => {
  const { rerender } = render(<Panel snapIndex={1} />)
  const mapLayout = required(document.querySelector<HTMLElement>('.map-layout'))

  await waitFor(() => {
    expect(mapLayout.style.getPropertyValue('--map-sheet-height')).toBe('484px')
  })

  // ResizeObserver also handles changes caused by dragging and viewport resizing.
  geometry.sheetTop = 400
  act(() => geometry.resize())
  expect(mapLayout.style.getPropertyValue('--map-sheet-height')).toBe('384px')

  // The collapsed list is a separate button, so there is no hidden Drawer to measure.
  await act(async () => rerender(<Panel snapIndex={0} />))
  await waitFor(() => {
    expect(mapLayout.style.getPropertyValue('--map-sheet-height')).toBe('')
    expect(document.querySelector('.mobile-detail-panel')).toBeNull()
    expect(document.querySelector('.map-list-button')).toBeTruthy()
    expect(geometry.disconnected).toBe(true)
  })
})

it('keeps the list height during a portal remount until a valid snap point arrives', () => {
  const change = vi.fn()
  render(<Panel snapIndex={1} onSnapIndexChange={change} />)
  const events = required(drawer.current)
  const cancel = vi.fn()
  events.onOpenChange(true, { cancel })
  events.onSnapPointChange(null)
  // 縦画面のドラッグ終了が画面回転後に届いても、古い高さは採用しない。
  events.onSnapPointChange(0.3)
  expect(cancel).not.toHaveBeenCalled()
  expect(change).not.toHaveBeenCalled()
  events.onSnapPointChange(0.85)
  expect(change).toHaveBeenCalledExactlyOnceWith(2)
  events.onOpenChange(false, { cancel })
  expect(cancel).toHaveBeenCalledOnce()
  expect(change).toHaveBeenLastCalledWith(0)
})
