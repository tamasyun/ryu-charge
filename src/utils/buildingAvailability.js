import { campusTime, mergeWeeklyHours } from './weeklyHours.js'

// 詳細のタイムラインと同じ優先順位で統合する。時刻が変わるたびに再統合しない。
export function indexRoomHours(posts) {
  const grouped = new Map()
  for (const post of posts) {
    if (!grouped.has(post.room_id)) grouped.set(post.room_id, [])
    grouped.get(post.room_id).push(post)
  }
  const hours = new Map()
  for (const [id, records] of grouped) hours.set(id, mergeWeeklyHours(records))
  return hours
}

export function summarizeBuildings(buildings, hours, timestamp) {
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
