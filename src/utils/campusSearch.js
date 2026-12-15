function normalizeName(value) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

export function searchCampus(buildings, query) {
  const keyword = normalizeName(query)
  if (!keyword) return { buildings, rooms: [] }

  const matches = { buildings: [], rooms: [] }
  for (const building of buildings) {
    if (normalizeName(building.name).includes(keyword)) matches.buildings.push(building)
    for (const room of building.rooms) {
      if (normalizeName(room.name).includes(keyword)) matches.rooms.push({ building, room })
    }
  }
  return matches
}
