import { userEvent } from 'vitest/browser'
import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import BuildingDataForm from '../BuildingDataForm'
import type { Mode } from '../useBuildingPosts'

afterEach(cleanup)
const building = {
  id: 'b', name: '本館', latitude: 26, longitude: 127,
  rooms: ['101', '102'].map(id => ({ id, name: id, floor: null, location_detail: '', user_id: null, created_at: '', outlets: [] })),
}
const fill = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByLabelText(name))
function setup(formMode: Mode) {
  const draftRef = createRef<{ saving: boolean; hasChanges: () => boolean }>()
  const props = { building, draftRef, formMode, onSubmit: vi.fn(async () => {}), onFormModeChange: vi.fn(), saving: false }
  const { rerender, container } = render(<BuildingDataForm {...props} defaultRoomId="102" />)
  const form = container.querySelector('form')
  if (!form) throw new Error('入力フォームがありません')
  return { ...props, props, rerender, submit: () => fireEvent.submit(form) }
}

it('validates trimmed room details and bounds even on direct form submission', () => {
  const { props, rerender, submit, draftRef, onSubmit, onFormModeChange } = setup('room')
  expect(draftRef.current?.hasChanges()).toBe(false)
  for (const [name, floor, description] of [
    ['  ', '1', ''], ['教'.repeat(81), '', ''], ['教室', '-11', ''], ['教室', '41', ''],
    ['教室', '1.5', ''], ['教室', '2', '字'.repeat(301)],
  ]) {
    fill('教室名 *', name)
    fill('階数', floor)
    fill('場所の説明', description)
    submit()
    expect(screen.getByRole('alert').textContent).toContain('教室の入力')
  }
  expect(onSubmit).not.toHaveBeenCalled()
  fill('教室名 *', '部'.repeat(80))
  expect(screen.queryByRole('alert')).toBeNull()
  fill('場所の説明', '字'.repeat(300))
  expect(draftRef.current?.hasChanges()).toBe(true)
  for (const floor of ['-10', '40', '']) {
    fill('階数', floor)
    submit()
    expect(onSubmit).toHaveBeenLastCalledWith({ name: '部'.repeat(80), floor: floor ? Number(floor) : null, location_detail: '字'.repeat(300) })
  }
  fill('追加するもの', 'outlet')
  expect(onFormModeChange).toHaveBeenCalledWith('outlet')
  fill('追加するもの', 'room-access')
  expect(onFormModeChange).toHaveBeenLastCalledWith('room-access')
  fill('追加するもの', 'room')
  expect(onFormModeChange).toHaveBeenLastCalledWith('room')
  fill('追加するもの', '')
  expect(onFormModeChange).toHaveBeenCalledTimes(3)
  rerender(<BuildingDataForm {...props} saving />)
  submit()
  expect(onSubmit).toHaveBeenCalledTimes(3)
  expect(draftRef.current?.saving).toBe(true)
})

it('keeps room choice in the draft and distinguishes zero AC ports from unknown', () => {
  const { submit, draftRef, onSubmit } = setup('outlet')
  expect(screen.getByLabelText<HTMLSelectElement>('教室 *').value).toBe('102')
  expect(draftRef.current?.hasChanges()).toBe(false)
  fill('教室 *', '101')
  expect(draftRef.current?.hasChanges()).toBe(true)
  submit()
  fill('コンセントの位置 *', ' 窓側 ')
  for (const ports of ['-1', '51', '2.5']) {
    fill('AC差込口数', ports)
    submit()
    expect(screen.getByRole('alert').textContent).toContain('コンセント')
  }
  expect(onSubmit).not.toHaveBeenCalled()
  for (const ports of ['0', '50', '']) {
    fill('AC差込口数', ports)
    submit()
    expect(onSubmit).toHaveBeenLastCalledWith({ room_id: '101', location_detail: '窓側', ac_ports: ports ? Number(ports) : null })
  }
  fill('教室 *', 'missing')
  submit()
  expect(onSubmit).toHaveBeenCalledTimes(3)
})

it('copies adjusted hours once per weekday and keeps an exception after removing an extra time slot', () => {
  const { submit, draftRef, onSubmit } = setup('room-access')
  submit()
  expect(onSubmit).not.toHaveBeenCalled()
  click('月曜日に利用可能の時間を追加')
  click('月曜日の利用可能時間帯を追加')
  for (const name of ['9:00–17:00', '0:00–0:15']) {
    const slot = screen.getByRole('button', { name })
    fireEvent.click(slot)
    expect(slot.getAttribute('aria-pressed')).toBe('true')
  }
  click('月曜日の選択中の利用可能時間帯を削除')
  click('月曜日の利用可能')
  fill('月曜日の開始時刻を指定', '480')
  fill('月曜日の終了時刻を指定', '1080')
  fireEvent.click(screen.getByText('月〜金にコピー'))
  click('月曜日の利用可能')
  fireEvent.click(screen.getByText('月〜金にコピー'))
  click('日曜日の利用不可')
  click('日曜日の利用不可')
  fireEvent.click(screen.getByText('終日'))
  expect(draftRef.current?.hasChanges()).toBe(true)
  submit()
  expect(onSubmit).toHaveBeenCalledWith({ room_id: '102', periods: [
    ...[1, 2, 3, 4, 5].map(day => expect.objectContaining({ day, available: true, start: 480, end: 1080 })),
    expect.objectContaining({ day: 7, available: false, start: 0, end: 1440 }),
  ] })
})

it('drags the entire time interval to midnight without changing its duration', async () => {
  const { submit, onSubmit } = setup('room-access')
  click('月曜日の利用可能')
  const move = document.querySelector('.hours-move')
  const track = move?.closest('.hours-interactive')
  if (!move || !track) throw new Error('時間帯の操作バーがありません')
  await userEvent.dragAndDrop(move, track, { targetPosition: { x: 2, y: 10 }, timeout: 3000 })
  submit()
  expect(onSubmit).toHaveBeenCalledWith({ room_id: '102', periods: [
    expect.objectContaining({ day: 1, start: 0, end: 480, available: true }),
  ] })
})

it('preserves a legacy weekly entry when an edit is submitted after non-primary pointer input', () => {
  const onSubmit = vi.fn(async () => {})
  const record = { id: 'old', room_id: '102', user_id: 'owner', weekdays: [1], starts_at: '08:00', ends_at: '10:00' }
  render(<BuildingDataForm building={building} formMode="room-access" record={record} saving={false} onSubmit={onSubmit} />)
  const bar = document.querySelector('.hours-move')
  if (!bar) throw new Error('時間帯の操作バーがありません')
  fireEvent.pointerDown(bar, { pointerId: 1, isPrimary: false, button: 0 })
  fireEvent.pointerDown(bar, { pointerId: 2, isPrimary: true, button: 2 })
  fireEvent.pointerMove(bar, { pointerId: 2, clientX: 200 })
  click('月曜日 8:00–10:00を調整')
  expect(screen.getByLabelText('月曜日の開始時刻を指定')).toBeTruthy()
  click('月曜日 8:00–10:00を調整')
  expect(screen.queryByLabelText('月曜日の開始時刻を指定')).toBeNull()
  fireEvent.click(screen.getByText('保存する'))
  expect(onSubmit).toHaveBeenCalledWith({ room_id: '102', periods: [
    expect.objectContaining({ day: 1, start: 480, end: 600, available: true }),
  ] })
})

it('does not report an abandoned room draft after its form is detached', () => {
  const draftRef = createRef<{ saving: boolean; hasChanges: () => boolean }>()
  const view = render(<BuildingDataForm draftRef={draftRef} building={building} formMode="room"
    saving={false} onSubmit={vi.fn()} onFormModeChange={vi.fn()} />)
  const draft = draftRef.current
  fill('教室名 *', '一時入力')
  expect(draft?.hasChanges()).toBe(true)
  view.unmount()
  expect(draftRef.current).toBeNull()
  expect(draft?.hasChanges()).toBe(false)
})

it('compares edited hours with their initial ranges even after changing and restoring a time', () => {
  const draftRef = createRef<{ saving: boolean; hasChanges: () => boolean }>()
  const record = { id: 'mine', room_id: '101', user_id: 'owner',
    periods: [{ day: 1, start: 480, end: 600, available: true, updatedAt: 100 }] }
  render(<BuildingDataForm building={building} draftRef={draftRef} formMode="room-access" record={record}
    saving={false} onSubmit={vi.fn()} />)
  expect(draftRef.current?.hasChanges()).toBe(false)
  click('月曜日 8:00–10:00を調整')
  fill('月曜日の開始時刻を指定', '465')
  expect(draftRef.current?.hasChanges()).toBe(true)
  fill('月曜日の開始時刻を指定', '480')
  expect(draftRef.current?.hasChanges()).toBe(false)
  click('月曜日の選択中の利用可能時間帯を削除')
  expect(draftRef.current?.hasChanges()).toBe(true)
})
