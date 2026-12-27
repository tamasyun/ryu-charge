import type { RequestProps, View } from './types'
import { useState } from 'react'
import { IMAGE_ACCEPT } from '../photos'
import { roomEditDeadline } from '../../shared/utils/roomEditDeadline'
import { useRoomDependencies } from './useRoomDependencies'
import { preparePhoto, submitRequest } from './changeRequests'
import { actions, availableActions, kinds } from './options'

function Select({ label, value, options, change }: {
  label: string; value?: string | null; options: [string, string][]; change: (id: string) => void
}) {
  return <label>{label}
    <select required value={value ?? ''} onChange={event => change(event.target.value)}>
      <option value="">選択してください</option>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  </label>
}

export default function RequestForm({ initial, userId, buildings, busy, run, show }: RequestProps & { initial: View }) {
  const [selection, setSelection] = useState(initial)
  const [reason, setReason] = useState('')
  const [proposed, setProposed] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [draft, setDraft] = useState<(Parameters<typeof submitRequest>[0] & {
    targetLabel: string; previous?: string | number | null
  }) | null>(null)
  const [now] = useState(Date.now)
  const { kind = 'other', buildingId, roomId, outletId } = selection
  const building = buildings.find(b => b.id === buildingId)
  const room = building?.rooms.find(r => r.id === roomId)
  const outlet = room?.outlets.find(o => o.id === outletId)
  const direct = kind === 'room' ? room?.user_id === userId && roomEditDeadline(room.created_at) > now
    : kind === 'outlet' && outlet?.user_id === userId
  const linked = useRoomDependencies(room, direct && kind === 'room')
  const choices = availableActions(kind, direct, linked)
  const action = selection.action && choices.includes(selection.action) ? selection.action : ''
  const adding = action === 'add'
  const record = kind === 'building' ? building : kind === 'room' ? room : kind === 'outlet' ? outlet : undefined
  const previous = action === 'ports' ? outlet?.ac_ports ?? '未確認'
    : action === 'name' ? record && 'name' in record ? record.name : undefined : action === 'position' && record && 'location_detail' in record ? record.location_detail : null
  const needsValue = !['delete', 'other'].includes(action)
  const targetLabel = adding || kind === 'other' ? actions[action]
    : [building?.name, room?.name, outlet?.location_detail].filter(Boolean).join(' / ')

  function select(next: View) {
    setSelection(next)
    setProposed('')
  }

  function confirm(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    run(async () => {
      const photo = file ? await preparePhoto(file) : null
      setDraft({ kind, target: adding ? null : record?.id ?? null, action, proposed: proposed.trim(),
        reason: reason.trim(), photo, targetLabel, previous })
    })
  }

  return <>
    <form hidden={Boolean(draft)} onSubmit={confirm}>
      <fieldset disabled={busy} className="account-form">
        <Select label="申請対象" value={kind} options={Object.entries(kinds)}
          change={next => select({ kind: next, action: next === 'other' ? 'other' : '' })} />
        {kind === 'building' && <Select label="リクエスト内容" value={action}
          options={choices.map(key => [key, actions[key]])} change={next => select({ ...selection, action: next })} />}
        {kind !== 'other' && !adding && <Select label="建物" value={buildingId}
          options={buildings.map(b => [b.id, b.name])} change={id => select({ kind, buildingId: id, action: kind === 'building' ? action : '' })} />}
        {building && ['room', 'outlet'].includes(kind) && <Select label="教室" value={roomId}
          options={building.rooms.map(r => [r.id, r.floor == null ? r.name : `${r.name}（${r.floor}階）`])}
          change={id => select({ kind, buildingId, roomId: id })} />}
        {room && kind === 'outlet' && <Select label="コンセント" value={outletId}
          options={room.outlets.map(o => [o.id, `${o.location_detail}（AC ${o.ac_ports ?? '未確認'}）`])}
          change={id => select({ kind, buildingId, roomId, outletId: id })} />}
        {direct && <p>ご自身で編集・削除できる項目は、詳細画面の「⋯」から操作してください。</p>}
        {record && kind !== 'building' && <Select label="リクエスト内容" value={action}
          options={choices.map(key => [key, actions[key]])} change={next => select({ ...selection, action: next })} />}
        {previous != null && <p>現在の値 {previous}</p>}
        {action && needsValue && <label>{adding ? '新しい建物名' : '変更後の内容'}
          <input required value={proposed} onChange={event => setProposed(event.target.value)}
            maxLength={adding || action === 'name' ? 80 : 300}
            {...(action === 'ports' ? { type: 'number', min: 0, max: 50 } : {})} />
        </label>}
        <label>{kind === 'other' || action === 'other' ? '申請内容・理由' : adding ? '場所・追加理由' : '変更理由'}
          <textarea required rows={4} maxLength={1500} value={reason} onChange={event => setReason(event.target.value)} />
        </label>
        <label>写真（任意・1枚、変換後1MBまで）
          <input type="file" accept={IMAGE_ACCEPT} onChange={event => setFile(event.target.files?.[0] ?? null)} />
        </label>
        <p>申請内容と写真は管理者が確認します。個人情報を含めないでください。</p>
        <button className="login-submit" disabled={!action || (!record && !adding && kind !== 'other') ||
          !reason.trim() || (needsValue && !proposed.trim())}>内容を確認する</button>
      </fieldset>
    </form>
    {draft && <div className="account-form">
      <strong>{draft.targetLabel} ／ {actions[draft.action]}</strong>
      {draft.proposed && <p>{draft.previous != null && <>{draft.previous} → </>}{draft.proposed}</p>}
      <p>{draft.reason}</p>
      {draft.photo && <img src={draft.photo} alt="添付写真" />}
      <p>対応結果はログイン用の大学メールに届きます。</p>
      <button disabled={busy} className="login-submit" onClick={() => run(async () => {
        const id = await submitRequest(draft)
        if (!id) throw new Error('受付番号を取得できませんでした。')
        show({ id, notice: '申請を受け付けました。' })
      })}>申請する</button>
      <button disabled={busy} className="auth-button" onClick={() => setDraft(null)}>入力に戻る</button>
    </div>}
    <button className="auth-button" disabled={busy} onClick={() => show({})}>項目選択に戻る</button>
  </>
}
