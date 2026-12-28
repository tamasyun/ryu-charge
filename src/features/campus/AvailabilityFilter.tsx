export default function AvailabilityFilter({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="availability-filter">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
      現在利用可能な教室のみ
    </label>
  )
}
