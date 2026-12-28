import type { Mode, Fields } from './useBuildingPosts'
import type { Period, Post } from '../room-access'
import type { Building } from './buildings'
import { useImperativeHandle, useEffect, useRef, useState } from 'react'
import { demoSession } from '../../data/demo/session.ts'
import { periodsOf } from '../room-access'
import { WeeklyHoursFields } from '../room-access/ui'

function readFields(form: FormData, mode: Mode, rooms: Building['rooms'], periods: Period[] | null): Fields | null {
  const text = (name: string) => String(form.get(name) ?? '').trim()
  const number = (name: string) => text(name) === '' ? null : Number(text(name))
  const validNumber = (value: number | null, min: number, max: number) =>
    value === null || (Number.isInteger(value) && value >= min && value <= max)
  if (mode === 'room') {
    const name = text('name')
    const floor = number('floor')
    const location = text('location_detail')
    if (!name || name.length > 80 || location.length > 300 || !validNumber(floor, -10, 40)) return null
    return { name, floor, location_detail: location }
  }

  const roomId = text('room_id')
  if (!rooms.some(room => room.id === roomId)) return null
  if (periods) return periods.length ? { room_id: roomId, periods } : null

  const location = text('location_detail')
  const ports = number('ac_ports')
  if (!location || location.length > 300 || !validNumber(ports, 0, 50)) return null
  return { room_id: roomId, location_detail: location, ac_ports: ports }
}

export default function BuildingDataForm({
  draftRef, building, formMode, onFormModeChange, record, defaultRoomId, onSubmit, onCancel, saving,
}: {
  draftRef?: React.Ref<{ saving: boolean; hasChanges: () => boolean }>
  building: Building
  formMode: Mode
  onFormModeChange?: (mode: Mode) => void
  record?: { id: string; room_id?: string; name?: string; floor?: number | null; location_detail?: string; ac_ports?: number | null } | Post
  defaultRoomId?: string
  onSubmit: (fields: Fields) => Promise<unknown>
  onCancel?: () => void
  saving: boolean
}) {
  const [invalid, setInvalid] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const recordId = record?.id
  const details = record && !('periods' in record || 'weekdays' in record) ? record : undefined
  const label = { room: '教室', 'room-access': '利用時間', outlet: 'コンセント' }[formMode]
  const isRoomAccess = formMode === 'room-access'
  const weekly = isRoomAccess
  const [initialPeriods] = useState(() => weekly && record && ('periods' in record || 'weekdays' in record) ? periodsOf(record) : [])
  const [periods, setPeriods] = useState(initialPeriods)
  const availableRooms = building.rooms
  const preferredRoom = record?.room_id ?? defaultRoomId

  const initialRoom = availableRooms.some(room => room.id === preferredRoom) ? preferredRoom : availableRooms[0]?.id
  const formRef = useRef<HTMLFormElement>(null)
  useImperativeHandle(draftRef, () => ({
    saving,
    hasChanges() {
      if (periods.length !== initialPeriods.length || periods.some(({ day, start, end, available }, i) => {
        const original = initialPeriods[i]
        return day !== original.day || start !== original.start || end !== original.end || available !== original.available
      })) return true
      return Array.from(formRef.current?.elements ?? []).some(field => {
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return false
        if (field.name === 'room_id') return field.value !== initialRoom
        return field.name && 'defaultValue' in field && field.value !== field.defaultValue
      })
    },
  }))

  useEffect(() => {
    if (recordId) titleRef.current?.focus()
  }, [recordId])

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const fields = readFields(new FormData(event.currentTarget), formMode, availableRooms, weekly ? periods : null)
    setInvalid(!fields)
    if (fields) await onSubmit(fields)
  }

  return (
    <form ref={formRef} className="add-form" onSubmit={handleSubmit} onChange={() => invalid && setInvalid(false)}>
      <h3 ref={titleRef} tabIndex={record ? -1 : undefined}>{record ? `${label}を編集` : 'データを追加'}</h3>
      {!record && (
        <>
          <label htmlFor="form-mode">追加するもの</label>
          <select id="form-mode" value={formMode} disabled={saving} onChange={event => {
            setInvalid(false)
            const value = event.target.value
            if (value === 'room' || value === 'outlet' || value === 'room-access') onFormModeChange?.(value)
          }}>
            <option value="room">教室</option>
            <option value="room-access" disabled={!building.rooms.length}>利用時間</option>
            <option value="outlet" disabled={!building.rooms.length}>コンセント</option>
          </select>
        </>
      )}

      {formMode === 'room' ? (
        <>
          <label htmlFor="room-name">教室名 *</label>
          <input id="room-name" name="name" defaultValue={details?.name} required maxLength={80} placeholder="例：A102教室" />
          <label htmlFor="room-floor">階数</label>
          <input id="room-floor" name="floor" defaultValue={details?.floor ?? ''} type="number" min="-10" max="40" step="1" placeholder="例：1" />
          <label htmlFor="room-location">場所の説明</label>
          <textarea id="room-location" name="location_detail" defaultValue={details?.location_detail} maxLength={300} rows={3} />
        </>
      ) : (
        <>
          {isRoomAccess && record ? (
            <input type="hidden" name="room_id" value={record.room_id} />
          ) : (
            <>
              <label htmlFor="target-room">教室 *</label>
              <select
                id="target-room" name="room_id" required
                defaultValue={initialRoom}
              >
                {availableRooms.map(room => (
                  <option key={room.id} value={room.id}>{room.name}</option>
                ))}
              </select>
            </>
          )}
          {weekly ? <WeeklyHoursFields periods={periods} onChange={setPeriods} />
            : (
            <>
              <label htmlFor="outlet-location">コンセントの位置 *</label>
              <textarea
                id="outlet-location" name="location_detail" defaultValue={details?.location_detail} required
                maxLength={300} rows={3} placeholder="例：窓際の机の下"
              />
              <label htmlFor="outlet-ports">AC差込口数</label>
              <input id="outlet-ports" name="ac_ports" defaultValue={details?.ac_ports ?? ''} type="number" min="0" max="50" step="1" placeholder="例：2" />
            </>
          )}
        </>
      )}
      <p className="form-note">
        {weekly ? '利用可能・利用不可のどちらか一方だけでも追加できます。' : '* 必須項目。'}
        {!record && !demoSession.isActive() && '登録した情報は他の利用者にも公開されます。'}
        {!record && formMode === 'room' && '教室は投稿から1週間、編集・削除できます。'}
      </p>
      {invalid && (
        <p className="post-error" role="alert">
          {`${label}の入力内容を確認してください。`}
        </p>
      )}
      <button type="submit" className="save-button" disabled={saving || (weekly && !periods.length)}>
        {saving ? '保存中...' : record ? '保存する' : weekly ? '投稿する' : '追加する'}
      </button>
      {onCancel && <button type="button" className="post-back" disabled={saving} onClick={onCancel}>キャンセル</button>}
    </form>
  )
}
