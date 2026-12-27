// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WeeklyHours, WeeklyHoursFields } from '../WeeklyHours'
import type { Period } from '../utils/weeklyHours'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
    unobserve() {}
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Editor() {
  const [periods, setPeriods] = useState<Period[]>([])
  return <WeeklyHoursFields periods={periods} onChange={setPeriods} />
}

it('edits a time range, copies weekdays once and keeps weekends separate', () => {
  render(<Editor />)
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
  fireEvent.click(button('月曜日に利用可能の時間を追加'))
  fireEvent.click(button('月曜日 9:00–17:00を調整'))
  fireEvent.change(screen.getByLabelText('月曜日の開始時刻を指定'), { target: { value: '480' } })
  fireEvent.change(screen.getByLabelText('月曜日の終了時刻を指定'), { target: { value: '1110' } })
  fireEvent.click(button('月〜金にコピー'))
  expect(screen.getAllByRole('button', { name: /8:00–18:30を調整/ })).toHaveLength(5)
  fireEvent.click(button('月曜日の利用可能'))
  fireEvent.click(button('月〜金にコピー'))
  expect(screen.queryByRole('button', { name: '8:00–18:30' })).toBeNull()
  fireEvent.click(button('日曜日の利用不可'))
  fireEvent.click(button('日曜日 12:00–13:00を調整'))
  fireEvent.click(button('終日'))
  expect(button('日曜日の利用不可時間帯を追加').disabled).toBe(true)
  fireEvent.click(button('日曜日の選択中の利用不可時間帯を削除'))
  expect(button('日曜日の利用不可').getAttribute('aria-pressed')).toBe('false')
})

it('shows Japan time and switches from today to the full week, distinguishing closed from unknown', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-27T15:00:00Z'))
  const posts = [{ periods: [{ day: 1, start: 0, end: 1440, available: false, updatedAt: 1 }] }]
  const view = render(<WeeklyHours posts={posts} expanded={false} />)
  expect(screen.getByText('月曜日').dataset.state).toBe('closed')
  expect(screen.getByText('終日 利用不可')).toBeTruthy()
  expect(screen.queryByText('日曜日')).toBeNull()
  view.rerender(<WeeklyHours posts={posts} expanded />)
  expect(screen.getByText('日曜日').dataset.state).toBe('unknown')
  expect(screen.getByText('月曜日').getAttribute('aria-current')).toBe('date')
})

it('switches from available to unknown at the exclusive end of a short window in Japan', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-28T00:14:00Z'))
  const posts = [{ periods: [{ day: 1, start: 540, end: 555, available: true, updatedAt: 1 }] }]
  const view = render(<WeeklyHours posts={posts} expanded={false} />)
  expect(screen.getByText('月曜日').dataset.state).toBe('open')
  vi.setSystemTime(new Date('2026-12-28T00:15:00Z'))
  view.unmount()
  render(<WeeklyHours posts={posts} expanded={false} />)
  expect(screen.getByText('月曜日').dataset.state).toBe('unknown')
})

it('offers only the final free quarter hour and prevents an extra slot once the day is full', () => {
  const periods = Array.from({ length: 96 }, (_, i) => ({
    day: 1, available: true, start: i * 15, end: (i + 1) * 15, updatedAt: i,
  }))
  const onChange = vi.fn()
  const view = render(<WeeklyHoursFields periods={periods.slice(0, -1)} onChange={onChange} />)
  const add = screen.getByLabelText<HTMLButtonElement>('月曜日の利用可能時間帯を追加')
  fireEvent.click(add)
  expect(onChange.mock.calls[0][0]).toHaveLength(96)
  expect(onChange.mock.calls[0][0].at(-1)).toMatchObject({ day: 1, start: 1425, end: 1440 })
  view.rerender(<WeeklyHoursFields periods={periods} onChange={onChange} />)
  expect(add.disabled).toBe(true)
  fireEvent.click(add)
  expect(onChange).toHaveBeenCalledOnce()
})

it('collapses the selected day from its weekday toggle without dropping the range', () => {
  render(<Editor />)
  const day = screen.getByLabelText('火曜日の利用可能')
  fireEvent.click(day)
  fireEvent.click(day)
  expect(screen.getByLabelText('火曜日の開始時刻を指定')).toBeTruthy()
  fireEvent.click(day)
  expect(screen.queryByLabelText('火曜日の開始時刻を指定')).toBeNull()
  expect(day.getAttribute('aria-pressed')).toBe('true')
})
