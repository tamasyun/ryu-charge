// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import RoomAccessFields from '../RoomAccessFields'

afterEach(cleanup)
const units = [
  { id: 's', name: '理学部', parent_id: null },
  { id: 'a', name: '物理', parent_id: 's' },
  { id: 'b', name: '化学', parent_id: 's' },
  { id: 'e', name: '工学部', parent_id: null },
]
const data = () => new FormData(screen.getByRole<HTMLFormElement>('form'))
const toggle = (label: string) => fireEvent.click(screen.getByLabelText(label))

it('retains the initial partial selection after retry and distinguishes individual choices from selecting the entire parent', async () => {
  const load = vi.fn(async () => units).mockRejectedValueOnce(new Error('offline'))
  const record = { starts_at: '00:00', ends_at: '24:00', weekdays: [1, 7], academic_unit_ids: ['a'] }
  render(<form aria-label="利用条件"><RoomAccessFields loadAcademicUnits={load} record={record} /></form>)
  expect(screen.getByRole('status').textContent).toContain('読み込み中')
  fireEvent.click(await screen.findByText('再試行'))
  const parent = await screen.findByLabelText<HTMLInputElement>('理学部')
  expect(parent.indeterminate).toBe(true)
  expect(data().getAll('weekday')).toEqual(['1', '7'])
  expect(data().has('starts_at')).toBe(false)
  toggle('理学部を展開')
  toggle('化学')
  expect(data().getAll('academic_unit_id')).toEqual(['a', 'b'])
  toggle('理学部')
  expect(data().getAll('academic_unit_id')).toEqual(['s'])
  toggle('物理')
  toggle('理学部を閉じる')
  expect(data().getAll('academic_unit_id')).toEqual(['b'])
  toggle('全学部')
  expect(data().getAll('academic_unit_id')).toEqual(['s', 'e'])
  toggle('全学部')
  expect(data().has('academic_unit_id')).toBe(false)
  toggle('終日')
  expect(screen.getByLabelText<HTMLInputElement>('終了').required).toBe(true)
  expect(data().get('starts_at')).toBe('00:00')
})

it.each([true, false])('ignores a stale faculty catalog after switching sources (success=%s)', async success => {
  const pending = Promise.withResolvers<typeof units>()
  const view = render(<RoomAccessFields loadAcademicUnits={() => pending.promise} />)
  view.rerender(<RoomAccessFields loadAcademicUnits={async () => units} />)
  await screen.findByLabelText('理学部')
  await act(async () => {
    if (success) pending.resolve([{ id: 'old', name: '旧学部', parent_id: null }])
    else pending.reject(new Error('offline'))
  })
  expect(screen.getByLabelText('理学部')).toBeTruthy()
  expect(screen.queryByLabelText('旧学部')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
})
