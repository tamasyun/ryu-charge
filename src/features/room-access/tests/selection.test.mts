import { expect, test } from 'vitest'
import { academicUnitNames, academicUnitTree, hasAcademicSelection, readRoomAccessFields, selectedAcademicUnits, toggleAcademicSelection } from '../utils/academicUnits'
import { changePeriods, hoursLabel } from '../utils/weeklyHours'

test('学部を選択中に1学科だけ除外し、学部を選び直すと子の重複を消す', () => {
  const rows = [
    { id: 'f', name: '学部', parent_id: null },
    { id: 'a', name: 'A', parent_id: 'f' },
    { id: 'b', name: 'B', parent_id: 'f' },
  ]
  const [faculty] = academicUnitTree(rows)
  expect(academicUnitNames(rows).get('a')).toBe('学部 / A')
  const all = selectedAcademicUnits([faculty], ['f', 'a'])
  expect([...all]).toEqual(['f'])
  const partial = toggleAcademicSelection(all, [faculty, faculty.children[0]])
  expect([...partial]).toEqual(['b'])
  expect(hasAcademicSelection(faculty, partial)).toBe(true)
  expect(selectedAcademicUnits([faculty], ['b'])).toEqual(partial)
  expect(toggleAcademicSelection(partial, [faculty])).toEqual(all)
  expect(toggleAcademicSelection(partial, [])).toEqual(partial)
})

test('曜日、所属、開始終了の境界を検証し、終日は24時までとする', () => {
  const form = new FormData()
  const read = () => readRoomAccessFields(form, 'r')
  expect(read()).toBeNull()
  form.set('starts_at', '08:00')
  form.set('ends_at', '08:00')
  expect(read()).toBeNull()
  form.set('weekday', '8')
  expect(read()).toBeNull()
  form.set('weekday', '7')
  expect(read()).toBeNull()
  form.set('academic_unit_id', 'f')
  for (const end of ['08:00', '07:59', '24:00', '09:60']) {
    form.set('ends_at', end)
    expect(read()).toBeNull()
  }
  form.set('ends_at', '08:01')
  expect(read()).toMatchObject({ weekdays: [7], starts_at: '08:00', ends_at: '08:01' })
  form.set('all_day', 'on')
  expect(read()).toMatchObject({ starts_at: '00:00', ends_at: '24:00' })
})

test('時計が戻っても変更した曜日の更新順を維持する', () => {
  const before = changePeriods([], [1, 2], true, [0, 1440], 100)
  const after = changePeriods(before, [2], true, [540, 600], 90)
  expect(after[0]).toBe(before[0])
  expect(after[1].updatedAt).toBe(101)
  expect(changePeriods(after, [2], true, null)).toEqual([before[0]])
  expect(hoursLabel(0, 1440)).toBe('終日')
  expect(hoursLabel(540, 600)).toBe('9:00–10:00')
})
