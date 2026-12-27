import { test } from 'vitest'
import assert from 'node:assert/strict'
import { indexRoomHours, summarizeBuildings } from '../utils/buildingAvailability.ts'

const buildings = [{ rooms: [
  { id: 'a', outlets: [{ ac_ports: null }, { ac_ports: 2 }] },
  { id: 'b', outlets: [{ ac_ports: null }] },
  { id: 'c', outlets: [] },
  { id: 'd', outlets: [{}] },
] }, { rooms: [] }]
const posts = [
  { room_id: 'a', periods: [{ day: 1, start: 0, end: 600, available: true, updatedAt: 1 }] },
  { room_id: 'a', periods: [{ day: 1, start: 60, end: 120, available: false, updatedAt: 2 }] },
  { room_id: 'b', weekdays: [1], starts_at: '09:00:00', ends_at: '17:00:00' },
  { room_id: 'c', periods: [{ day: 1, start: 0, end: 1440, available: true, updatedAt: 1 }] },
]
const hours = indexRoomHours(posts)
const at = (time: string) => summarizeBuildings(buildings, hours, Date.parse(time))[0].availableCount

test('counts rooms once, includes unconfirmed ports and excludes missing hours and unequipped rooms', () => {
  const [building, empty] = summarizeBuildings(buildings, hours, Date.parse('2026-12-21T09:00:00+09:00'))
  assert.equal(building.equippedCount, 3)
  assert.equal(building.availableCount, 2)
  assert.equal(empty.equippedCount, 0)
  assert.equal(empty.availableCount, 0)
  assert.equal(summarizeBuildings(buildings, null, 0)[0].availableCount, null)
})

test('uses Japan weekday and half-open hours with the newest overlapping post taking precedence', () => {
  assert.equal(at('2026-12-20T14:59:59Z'), 0)
  assert.equal(at('2026-12-20T15:00:00Z'), 1)
  assert.equal(at('2026-12-20T16:00:00Z'), 0)
  assert.equal(at('2026-12-20T17:00:00Z'), 1)
  assert.equal(at('2026-12-21T01:00:00Z'), 1)
  assert.equal(at('2026-12-21T08:00:00Z'), 0)
})
