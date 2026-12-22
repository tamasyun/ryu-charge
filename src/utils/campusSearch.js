function normalizeName(value) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

export function searchCampus(buildings, query, availableOnly = false) {
  const keyword = normalizeName(query)
  if (!keyword && !availableOnly) return { buildings, rooms: [] }

  const matches = { buildings: [], rooms: [] }
  for (const building of buildings) {
    const buildingMatches = normalizeName(building.name).includes(keyword)
    if (buildingMatches && !availableOnly) matches.buildings.push(building)
    for (const room of building.rooms) {
      if (availableOnly && !building.availableRoomIds.has(room.id)) continue
      if ((availableOnly && buildingMatches) || normalizeName(room.name).includes(keyword)) {
        matches.rooms.push({ building, room })
      }
    }
  }
  return matches
}
