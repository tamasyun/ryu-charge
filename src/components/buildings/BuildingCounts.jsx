import { ClockIcon, PlugIcon } from '../InfoIcons'
import './BuildingCounts.css'

export default function BuildingCounts({ id, building }) {
  const { equippedCount, availableCount } = building
  return (
    <span id={id} className="building-counts">
      <span><PlugIcon />{equippedCount > 0 ? `コンセントあり ${equippedCount}教室` : 'コンセント情報なし'}</span>
      {availableCount > 0 && (
        <span className="building-counts-open">
          <ClockIcon />現在利用可能 {availableCount}教室
        </span>
      )}
    </span>
  )
}
