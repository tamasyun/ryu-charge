import { ClockIcon, PlugIcon } from '../InfoIcons'
import './BuildingCounts.css'

export default function BuildingCounts({ id, building }) {
  const { equippedCount, availableCount } = building
  return (
    <span id={id} className="building-counts">
      <span><PlugIcon />コンセントあり {equippedCount}教室</span>
      <span className={availableCount > 0 ? 'building-counts-open' : undefined}>
        <ClockIcon />現在利用可能 {availableCount == null ? '—' : `${availableCount}教室`}
      </span>
    </span>
  )
}
