import type { PasskeyListItem } from '@supabase/supabase-js'
import { useId, useState } from 'react'

export default function PasskeyRow({ passkey, busy, onRename, onRemove }: {
  passkey: PasskeyListItem
  busy: boolean
  onRename: (id: string, name: string) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
}) {
  const id = useId()
  const [name, setName] = useState(passkey.friendly_name ?? '')
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await onRename(passkey.id, name)) setEditing(false)
  }

  return <li className="account-passkey">
    <h3>{passkey.friendly_name || 'パスキー'}</h3>
    <small>登録日：{new Date(passkey.created_at).toLocaleDateString('ja-JP')}
      {passkey.last_used_at && ` ／ 最終使用：${new Date(passkey.last_used_at).toLocaleDateString('ja-JP')}`}</small>
    {editing ? <form className="account-form" onSubmit={save}>
      <label htmlFor={id}>パスキーの名前</label>
      <input id={id} value={name} onChange={event => setName(event.target.value)} disabled={busy} placeholder="端末の名前" autoFocus />
      <div className="account-actions">
        <button className="auth-button" disabled={busy || !name.trim()}>名前を保存</button>
        <button className="auth-button" type="button" disabled={busy} onClick={() => setEditing(false)}>キャンセル</button>
      </div>
    </form> : <div className="account-actions">
      <button className="auth-button" disabled={busy || confirmDelete}
        onClick={() => { setName(passkey.friendly_name ?? ''); setEditing(true) }}>名前を変更</button>
      <button className="auth-button" disabled={busy || confirmDelete} onClick={() => setConfirmDelete(true)}>パスキーを削除</button>
    </div>}
    {confirmDelete && <div className="account-confirm">
      <p>このパスキーを削除しますか？</p>
      <div className="account-actions">
        <button className="account-delete-button" disabled={busy} onClick={() => onRemove(passkey.id)}>このパスキーの削除を確定</button>
        <button className="auth-button" disabled={busy} onClick={() => setConfirmDelete(false)}>キャンセル</button>
      </div>
    </div>}
  </li>
}
