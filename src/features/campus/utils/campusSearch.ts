type SearchBuilding = {
  name: string
  rooms: { id?: string; name: string }[]
  availableRoomIds?: ReadonlySet<string>
}

function normalizeName(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

export function searchCampus<T extends SearchBuilding>(buildings: T[], query: string, availableOnly = false) {
  const keyword = normalizeName(query)
  if (!keyword && !availableOnly) return { buildings, rooms: [] }

  const matches: { buildings: T[]; rooms: { building: T; room: T['rooms'][number] }[] } = { buildings: [], rooms: [] }
  for (const building of buildings) {
    const buildingMatches = normalizeName(building.name).includes(keyword)
    if (buildingMatches && !availableOnly) matches.buildings.push(building)
    for (const room of building.rooms) {
      if (availableOnly && (!room.id || !building.availableRoomIds?.has(room.id))) continue
      if ((availableOnly && buildingMatches) || normalizeName(room.name).includes(keyword)) {
        matches.rooms.push({ building, room })
      }
    }
  }
  return matches
}
