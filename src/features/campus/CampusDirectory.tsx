import type { Room } from './buildings'
import type { CampusBuilding as Building } from './useCampusBuildings'
import { useId } from 'react'
import { ClockIcon, PlugIcon } from '../../shared/components/InfoIcons'
import AvailabilityFilter from './AvailabilityFilter'
import DirectoryRow from './DirectoryRow'
import BuildingCounts from './BuildingCounts'
import './CampusDirectory.css'

type Select = (building: Building, roomId?: string) => void
type DirectoryProps = {
  results: { buildings: Building[]; rooms: { building: Building; room: Room }[] }
  query: string
  onChange: (query: string) => void
  onSelect: Select
  onExpand: () => void
  availabilityFilter: React.ComponentProps<typeof AvailabilityFilter> & { message: string }
  selectedBuildingId?: string
  selectedRoomId?: string
}

function DirectoryItem({ building, room, current, onSelect }: {
  building: Building; room?: Room; current: boolean; onSelect: Select
}) {
  const countId = useId()
  return (
    <DirectoryRow current={current} onClick={() => onSelect(building, room?.id)}
      label={room ? undefined : building.name} descriptionId={room ? undefined : countId}>
      {room ? (
        <>
          <span className="room-row-heading">
            <span>{room.name}</span>
            {building.availableRoomIds.has(room.id) && (
              <span className="room-row-open"><ClockIcon /> 現在利用可能</span>
            )}
          </span>
          <span className="room-result-info">
            <span>{building.name}{room.floor != null && `・${room.floor}階`}</span>
            <span><PlugIcon />コンセント{room.outlets.length ? ` ${room.outlets.length}件` : '未登録'}</span>
          </span>
        </>
      ) : (
        <>
          {building.name}
          <BuildingCounts id={countId} building={building} />
        </>
      )}
    </DirectoryRow>
  )
}

export default function CampusDirectory({ results, query, onChange, onSelect, onExpand, availabilityFilter, selectedBuildingId, selectedRoomId }: DirectoryProps) {
  const roomInResults = selectedRoomId != null && results.rooms.some(({ room }) => room.id === selectedRoomId)
  const availableOnly = availabilityFilter.checked
  const searching = availableOnly || Boolean(query.trim())
  const summary = availableOnly
    ? availabilityFilter.message || (results.rooms.length ? `教室 ${results.rooms.length}件` : '該当する教室はありません')
    : results.buildings.length || results.rooms.length
      ? `建物 ${results.buildings.length}件・教室 ${results.rooms.length}件`
      : '該当する建物・教室はありません'

  function clearSearch() {
    onChange('')
    availabilityFilter.onChange(false)
  }

  return (
    <>
      <div role="search" aria-label="建物・教室検索" className="campus-search">
        <input
          type="search"
          aria-label="建物名・教室名で検索"
          placeholder="建物名・教室名で検索"
          value={query}
          onFocus={onExpand}
          onChange={event => onChange(event.target.value)}
        />
        <AvailabilityFilter checked={availableOnly} onChange={checked => {
          availabilityFilter.onChange(checked)
          if (checked) onExpand()
        }} />
        {searching && (
          <div className="campus-search-summary">
            <span role="status">{summary}</span>
            <button type="button" onClick={clearSearch}>クリア</button>
          </div>
        )}
      </div>
      {results.buildings.length > 0 && (
        <ul className="building-list" aria-label={searching ? '建物の検索結果' : '建物一覧'}>
          {results.buildings.map(building => (
            <DirectoryItem key={building.id} current={!roomInResults && building.id === selectedBuildingId} building={building} onSelect={onSelect} />
          ))}
        </ul>
      )}
      {results.rooms.length > 0 && (
        <ul className="building-list" aria-label="教室の検索結果">
          {results.rooms.map(({ building, room }) => (
            <DirectoryItem key={room.id} current={room.id === selectedRoomId} building={building} room={room} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </>
  )
}
