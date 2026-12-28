import assert from 'node:assert/strict'
import { test } from 'vitest'
import { boundaryLabels, editPeriod, mergeWeeklyHours } from '../utils/weeklyHours.ts'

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

test('legacy schedules and unknown gaps remain readable and equal-time changes follow the saved order', () => {
  const legacy = { id: 'old', weekdays: [1, 3], starts_at: '09:00:00', ends_at: '17:00:00', created_at: '2026-11-01T00:00:00Z' }
  const latest = { id: 'new', periods: [
    { day: 1, available: false, start: 600, end: 660, updatedAt: 1800000000000 },
    { day: 1, available: true, start: 630, end: 645, updatedAt: 1800000000000 },
  ] }
  const week = mergeWeeklyHours([latest, legacy])
  assert.deepEqual(week[0], [
    { start: 540, end: 600, available: true },
    { start: 600, end: 630, available: false },
    { start: 630, end: 645, available: true },
    { start: 645, end: 660, available: false },
    { start: 660, end: 1020, available: true },
  ])
  assert.deepEqual(week[1], [])
  assert.deepEqual(week[2], [{ start: 540, end: 1020, available: true }])
})

test('time boundaries are unique, including adjacent periods and both ends of the day', () => {
  const labels = boundaryLabels([
    { start: 0, end: 15 }, { start: 15, end: 30 }, { start: 1425, end: 1440 },
  ], 260)
  assert.deepEqual(labels.map(label => label.value), [0, 15, 30, 1425, 1440])
  assert.equal(new Set(labels.slice(0, 3).map(label => label.lane)).size, 3)
  assert.notEqual(labels[3].lane, labels[4].lane)
  assert.deepEqual(boundaryLabels([], 260).map(label => label.value), [0, 1440])
})

test('a legacy record with no selected weekdays never marks a room available', () => {
  const week = mergeWeeklyHours([{ weekdays: [], starts_at: '08:00', ends_at: '18:00' }])
  assert.equal(week.length, 7)
  assert.deepEqual(week.flat(), [])
})
