import { useId } from 'react'
import { ClockIcon, PlugIcon } from '../InfoIcons'
import DirectoryRow from './DirectoryRow'
import BuildingCounts from './BuildingCounts'
import { searchCampus } from '../../utils/campusSearch'
import './CampusDirectory.css'

function DirectoryItem({ building, room, onSelect }) {
  const countId = useId()
  return (
    <DirectoryRow onClick={() => onSelect(building, room?.id)}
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
            {building.name}{room.floor != null && `・${room.floor}階`}・<PlugIcon />コンセント
            {room.outlets.length ? ` ${room.outlets.length}件` : '未登録'}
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

export default function CampusDirectory({ buildings, query, onChange, onSelect, onExpand }) {
  const searching = Boolean(query.trim())
  const results = searchCampus(buildings, query)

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
        {searching && (
          <div className="campus-search-summary">
            <span role="status">
              {results.buildings.length || results.rooms.length
                ? `建物 ${results.buildings.length}件・教室 ${results.rooms.length}件`
                : '該当する建物・教室はありません'}
            </span>
            <button type="button" onClick={() => onChange('')}>クリア</button>
          </div>
        )}
      </div>
      {results.buildings.length > 0 && (
        <ul className="building-list" aria-label={searching ? '建物の検索結果' : '建物一覧'}>
          {results.buildings.map(building => (
            <DirectoryItem key={building.id} building={building} onSelect={onSelect} />
          ))}
        </ul>
      )}
      {results.rooms.length > 0 && (
        <ul className="building-list" aria-label="教室の検索結果">
          {results.rooms.map(({ building, room }) => (
            <DirectoryItem key={room.id} building={building} room={room} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </>
  )
}
