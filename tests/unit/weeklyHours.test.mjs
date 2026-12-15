import assert from 'node:assert/strict'
import test from 'node:test'
import { editPeriod, mergeWeeklyHours } from '../../src/utils/weeklyHours.js'

test('a second interval on the same weekday does not replace the first', () => {
  const morning = { day: 1, available: true, start: 540, end: 720 }
  const afternoon = { day: 1, available: true, start: 780, end: 1020 }
  let periods = editPeriod([], -1, morning, 100)
  periods = editPeriod(periods, -1, afternoon, 200)
  assert.equal(periods.length, 2)
  assert.deepEqual(mergeWeeklyHours([{ periods }])[0], [
    { start: 540, end: 720, available: true },
    { start: 780, end: 1020, available: true },
  ])
  periods = editPeriod(periods, 0, { ...morning, end: 690 }, 300)
  assert.equal(periods[1].updatedAt, 200)
  assert.equal(editPeriod(periods, 0, periods[0], 400), periods)
  assert.deepEqual(editPeriod(periods, 0, null), [periods[1]])
})

test('newer reports override only their overlapping intervals', () => {
  const posts = [
    { periods: [{ day: 1, available: true, start: 540, end: 720, updatedAt: 100 }] },
    { periods: [{ day: 1, available: false, start: 600, end: 660, updatedAt: 200 }] },
    { periods: [{ day: 1, available: true, start: 630, end: 690, updatedAt: 300 }] },
  ]
  assert.deepEqual(mergeWeeklyHours(posts)[0], [
    { start: 540, end: 600, available: true },
    { start: 600, end: 630, available: false },
    { start: 630, end: 720, available: true },
  ])
})
