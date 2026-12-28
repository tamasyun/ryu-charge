import type { Schedule } from './weeklyHours'
import { campusTime, mergeWeeklyHours } from './weeklyHours.ts'

// 詳細のタイムラインと同じ優先順位で統合する。時刻が変わるたびに再統合しない。
export function indexRoomHours(posts: (Schedule & { room_id: string })[]) {
  const grouped = new Map<string, Schedule[]>()
  for (const post of posts) {
    const records = grouped.get(post.room_id) ?? []
    records.push(post)
    grouped.set(post.room_id, records)
  }
  const hours = new Map<string, ReturnType<typeof mergeWeeklyHours>>()
  for (const [id, records] of grouped) hours.set(id, mergeWeeklyHours(records))
  return hours
}

export function summarizeBuildings<T extends { rooms: { id: string; outlets: unknown[] }[] }>(
  buildings: T[], hours: ReturnType<typeof indexRoomHours> | null, timestamp: number,
) {
  const { day, minute } = campusTime(timestamp)

  return buildings.map(building => {
    const equipped = building.rooms.filter(room => room.outlets.length > 0)
    const availableRoomIds = new Set(equipped.filter(room => hours?.get(room.id)?.[day].some(
      period => period.available && period.start <= minute && minute < period.end
    )).map(room => room.id))
    return {
      ...building,
      equippedCount: equipped.length,
      availableRoomIds,
      availableCount: hours || !equipped.length ? availableRoomIds.size : null,
    }
  })
}
