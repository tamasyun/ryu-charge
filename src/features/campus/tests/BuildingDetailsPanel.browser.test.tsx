import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import '../../../App.css'
import BuildingDetailsPanel from '../BuildingDetailsPanel'

afterEach(cleanup)

const building = {
  id: 'b', name: '本館', latitude: 26, longitude: 127, rooms: [],
  equippedCount: 0, availableCount: 0, availableRoomIds: new Set<string>(),
}
function fixture() {
  return {
    building, split: true, animate: true, isMobile: false, isDesktopOpen: true,
    directory: <button aria-current="true">本館を選択</button>, roomList: '教室の一覧',
    editor: null, footer: '投稿する', searching: false,
    overviewRequest: 0, snapIndex: 1, snapPoints: ['56px', 0.4, 0.85], sheetHeight: '40dvh',
    openRequest: vi.fn(), onBack: vi.fn(), onClose: vi.fn(), onBackToDirectory: vi.fn(),
    onOpenDesktop: vi.fn(), onCloseDesktop: vi.fn(), onSnapIndexChange: vi.fn(),
  }
}
const click = (name: string) => fireEvent.click(screen.getByLabelText(name))

it('keeps the previous column until the closing animation ends and cancels it on reselection', () => {
  const props = fixture()
  function Directory() {
    const [selected, select] = useState(true)
    return <BuildingDetailsPanel {...props} building={selected ? building : null} roomList={selected ? props.roomList : null}
      directory={<button onClick={() => select(true)}>本館を選択</button>}
      onBack={() => { props.onBack(); select(false) }} />
  }
  const { rerender } = render(<Directory />)
  const panel = screen.getByRole('complementary')
  expect(document.activeElement).toBe(screen.getByText('本館'))
  for (const reopen of [true, false]) {
    click('詳細を閉じる')
    expect(screen.getByText('教室の一覧').closest('[inert]')).not.toBeNull()
    fireEvent.animationEnd(panel, { animationName: 'other' })
    expect(panel.dataset.closing).toBe('true')
    if (reopen) fireEvent.click(screen.getByText('本館を選択'))
    else fireEvent.animationEnd(panel, { animationName: 'columns-close' })
    expect(panel.dataset.closing).toBe('false')
  }
  expect(props.onBack).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('教室の一覧')).toBeNull()
  click('一覧を閉じる')
  expect(props.onCloseDesktop).toHaveBeenCalledOnce()
  rerender(<BuildingDetailsPanel {...props} building={null} isDesktopOpen={false} />)
  click('一覧を開く')
  expect(props.onOpenDesktop).toHaveBeenCalledOnce()
})

it('respects IME, repeated and consumed Escape events and leaves search and modal controls alone', () => {
  const props = fixture()
  const { rerender } = render(<BuildingDetailsPanel {...props} split={false} roomList={null}>
    <input aria-label="建物名" />
    <div role="dialog">確認</div>
  </BuildingDetailsPanel>)
  fireEvent.keyDown(document.body, { key: 'Escape' })
  rerender(<BuildingDetailsPanel {...props} split={false} roomList={null}><input aria-label="建物名" /></BuildingDetailsPanel>)
  fireEvent.keyDown(screen.getByLabelText('建物名'), { key: 'Escape' })
  fireEvent.keyDown(document.body, { key: 'Enter' })
  fireEvent.keyDown(document.body, { key: 'Escape', repeat: true })
  fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true })
  const consumed = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  consumed.preventDefault()
  fireEvent(document.body, consumed)
  expect(props.onBack).not.toHaveBeenCalled()
  rerender(<BuildingDetailsPanel {...props} roomId="r" searching editor={<form className="post-editor"><textarea /></form>} />)
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
  expect(props.onBack).toHaveBeenCalledOnce()
  click('投稿を閉じる')
  expect(props.onBack).toHaveBeenCalledTimes(2)
  rerender(<BuildingDetailsPanel {...props} roomId="r" searching>講義室</BuildingDetailsPanel>)
  click('検索結果に戻る')
  expect(props.onBackToDirectory).toHaveBeenCalledOnce()
  click('教室詳細を閉じる')
  expect(props.onBack).toHaveBeenCalledTimes(3)
})

it('scrolls the selected row into view in both directions when the room changes', () => {
  const props = fixture()
  const list = (last: boolean) => <>
    <button aria-current={!last}>101</button>
    <div style={{ height: 500 }} />
    <button aria-current={last}>110</button>
  </>
  const { rerender } = render(<BuildingDetailsPanel {...props} roomList={list(false)} />)
  const viewport = screen.getByText('101').parentElement
  if (!viewport) throw new Error('教室一覧がありません')
  viewport.style.cssText = 'height:100px;overflow:auto;padding:0'
  rerender(<BuildingDetailsPanel {...props} roomList={list(true)} roomId="110" />)
  expect(viewport.scrollTop).toBeGreaterThan(300)
  rerender(<BuildingDetailsPanel {...props} roomList={list(false)} roomId="101" />)
  expect(viewport.scrollTop).toBe(0)
})

it.each([['変更', 'name'], ['削除', 'delete']])('opens the correct %s request for this building', async (label, action) => {
  const props = fixture()
  render(<BuildingDetailsPanel {...props} />)
  await page.getByRole('button', { name: '建物の操作' }).click()
  await page.getByRole('menuitem', { name: label + 'をリクエスト' }).click()
  expect(props.openRequest).toHaveBeenCalledWith({ kind: 'building', buildingId: 'b', action })
})

it('expands search results, resizes and collapses the mobile sheet and restores map space on unmount', async () => {
  const props = { ...fixture(), isMobile: true, split: false }
  const sheet = (snapIndex: number, selected = false, searching = false) =>
    <div className="map-layout"><BuildingDetailsPanel {...props} building={selected ? building : null}
      snapIndex={snapIndex} searching={searching} /></div>
  const { container, rerender } = render(sheet(0))
  click('建物一覧を開く')
  expect(props.onSnapIndexChange).toHaveBeenLastCalledWith(1)
  rerender(sheet(0, false, true))
  click('検索結果を開く')
  expect(props.onSnapIndexChange).toHaveBeenLastCalledWith(2)
  rerender(sheet(2))
  const height = () => container.querySelector<HTMLElement>('.map-layout')?.style.getPropertyValue('--map-sheet-height')
  await waitFor(() => expect(height()).toMatch(/px$/))
  click('建物一覧を縮める')
  expect(props.onSnapIndexChange).toHaveBeenLastCalledWith(1)
  rerender(sheet(1))
  click('建物一覧を広げる')
  expect(props.onSnapIndexChange).toHaveBeenLastCalledWith(2)
  click('一覧を閉じる')
  expect(props.onSnapIndexChange).toHaveBeenLastCalledWith(0)
  rerender(sheet(1, true))
  click('詳細を閉じる')
  expect(props.onClose).toHaveBeenCalledWith({ collapse: true })
  rerender(sheet(0))
  await waitFor(() => expect(height()).toBe(''))
})

it.each([true, false])('handles mobile Escape without dismissing the entire map (selected %s)', async selected => {
  const props = fixture()
  render(<BuildingDetailsPanel {...props} isMobile split={false} building={selected ? building : null} />)
  const dialog = await screen.findByRole('dialog')
  fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' })
  if (selected) await waitFor(() => expect(props.onClose).toHaveBeenCalledWith())
  else await waitFor(() => expect(props.onSnapIndexChange).toHaveBeenCalledWith(0))
  expect(props.onCloseDesktop).not.toHaveBeenCalled()
})

it.each([true, false])('collapses a mobile sheet by dragging the handle down (selected %s)', async selected => {
  await page.viewport(390, 844)
  try {
    const props = fixture()
    render(<div className="map-layout"><BuildingDetailsPanel {...props} isMobile split={false}
      building={selected ? building : null} /></div>)
    const handle = await screen.findByRole('button', { name: selected ? '建物詳細を広げる' : '建物一覧を広げる' })
    await waitFor(() => expect(handle.getBoundingClientRect().top).toBeLessThan(600))
    const start = handle.getBoundingClientRect().top + 10
    function touch(type: string, y: number) {
      const point = new Touch({ identifier: 1, target: handle, clientX: 195, clientY: y, pageX: 195, pageY: y })
      const touches = type === 'touchend' ? [] : [point]
      fireEvent(handle, new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: [point], touches, targetTouches: touches }))
    }
    touch('touchstart', start)
    for (const offset of [10, 40, 80, 140, 200, 265]) {
      await new Promise(requestAnimationFrame)
      touch('touchmove', start + offset)
    }
    touch('touchend', start + 265)
    if (selected) await waitFor(() => expect(props.onClose).toHaveBeenCalled())
    else await waitFor(() => expect(props.onSnapIndexChange).toHaveBeenCalledWith(0))
  } finally {
    cleanup()
    await page.viewport(1280, 850)
  }
})
