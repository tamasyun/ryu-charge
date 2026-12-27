import type { RequestProps, View } from './types'
import type { Tables } from '../../shared/lib/database.types'

type Row = Tables<'change_requests'>
import { useEffect, useState } from 'react'
import { fetchPhoto, fetchRequests, resolveRequest } from './changeRequests'
import { actions, automatic, kinds, statuses } from './options'

function Details({ item, admin, busy, run, refresh, show }: Pick<RequestProps, 'admin' | 'busy' | 'run' | 'refresh' | 'show'> & { item: Row }) {
  const [reply, setReply] = useState(item.reply ?? '')
  const [photo, setPhoto] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<keyof typeof labels | null>(null)
  const auto = automatic(item.kind, item.action)
  const labels = { approve: '承認して反映', complete: '手動対応を完了', reject: '却下', cancel: '申請を取り消す', start: '対応を開始' }

  function execute(action: keyof typeof labels) {
    run(async () => {
      await resolveRequest(item.id, action, reply.trim())
      show({ id: item.id, notice: '状態を更新しました。' })
      if (['approve', 'complete'].includes(action)) {
        try {
          await refresh()
        } catch {
          show({ id: item.id, notice: '対応済みです。地図は再読み込みしてください。' })
        }
      }
    })
  }

  return <>
    <strong>{item.target_label}</strong>
    <p>{kinds[item.kind]} ／ {actions[item.action]} ・ {statuses[item.status]}<br />
      申請日 {new Date(item.created_at).toLocaleString('ja-JP')}</p>
    {admin && item.target_id && <small>対象ID {item.target_id}</small>}
    {item.proposed && <p>変更内容 {item.previous != null && <>{item.previous} → </>}{item.proposed}</p>}
    <p>{item.reason}</p>
    {item.has_photo && (photo ? <img src={photo} alt="申請の添付写真" />
      : <button className="auth-button" disabled={busy} onClick={() => run(async () => setPhoto(await fetchPhoto(item.id)))}>添付写真を表示</button>)}
    {item.reply && <p>管理者からの返信<br />{item.reply}</p>}
    {!admin && item.status === 'pending' && !confirm &&
      <button disabled={busy} className="auth-button" onClick={() => setConfirm('cancel')}>{labels.cancel}</button>}
    {admin && ['pending', 'working'].includes(item.status) && <>
      <p>{auto ? '承認すると掲載情報に反映されます。' : '手動対応です。データの変更・削除は別途行い、確認してから完了にしてください。'}</p>
      <label>返信コメント（却下時は必須）
        <textarea disabled={busy || Boolean(confirm)} rows={3} maxLength={1500} value={reply} onChange={e => setReply(e.target.value)} />
      </label>
      {!confirm && <div className="account-actions">
        {item.status === 'pending' && <button disabled={busy} className="auth-button" onClick={() => execute('start')}>{labels.start}</button>}
        <button disabled={busy} className="auth-button" onClick={() => setConfirm(auto ? 'approve' : 'complete')}>{auto ? labels.approve : labels.complete}</button>
        <button disabled={busy || !reply.trim()} className="account-delete-button" onClick={() => setConfirm('reject')}>却下</button>
      </div>}
    </>}
    {confirm && <div className="account-actions">
      <button className="login-submit" disabled={busy} onClick={() => execute(confirm)}>「{labels[confirm]}」を確定</button>
      <button className="auth-button" disabled={busy} onClick={() => setConfirm(null)}>戻る</button>
    </div>}
  </>
}

export default function RequestHistory({ view, admin, userId, show, busy, ...props }: RequestProps & { view: View }) {
  const [rows, setRows] = useState<Row[] | false | null>(null)
  const { page = 0, archived = false, id } = view
  useEffect(() => {
    let active = true
    fetchRequests({ userId, admin, page, archived, id }).then(items => {
      if (active) setRows(items)
    }).catch(() => { if (active) setRows(false) })
    return () => { active = false }
  }, [userId, admin, page, archived, id])
  return <>
    {view.notice && <p role="status">{view.notice}</p>}
    {!id && admin && <div className="account-actions">
      <button className="auth-button" disabled={busy || !archived} onClick={() => show({})}>変更リクエスト</button>
      <button className="auth-button" disabled={busy || archived} onClick={() => show({ archived: true })}>対応履歴</button>
    </div>}
    {rows === null ? <p role="status">読み込み中…</p>
      : !rows ? <p role="alert">申請を取得できませんでした。</p>
      : !rows.length ? <p>該当する申請はありません。</p>
      : id ? <Details item={rows[0]} admin={admin} show={show} busy={busy} {...props} />
      : <div className="account-menu">
        {rows.slice(0, 20).map(item => <button key={item.id} disabled={busy} onClick={() => show({ id: item.id, page, archived })}>
          <span>{item.target_label} ／ {actions[item.action]}<br /><small>{new Date(item.created_at).toLocaleDateString('ja-JP')}</small></span>
          <small>{statuses[item.status]}</small>
        </button>)}
      </div>}
    {!id && <div className="account-actions">
      {page > 0 && <button className="auth-button" disabled={busy} onClick={() => show({ history: true, archived, page: page - 1 })}>前へ</button>}
      {rows && rows.length > 20 && <button className="auth-button" disabled={busy} onClick={() => show({ history: true, archived, page: page + 1 })}>次へ</button>}
    </div>}
    <button className="auth-button" disabled={busy} onClick={() => show({ history: true, archived, page })}>{id ? '一覧に戻る' : '一覧を更新'}</button>
    {!admin && <button className="auth-button" disabled={busy} onClick={() => show({})}>項目選択に戻る</button>}
  </>
}
