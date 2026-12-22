import { useId, useState } from 'react'
import { WEEKDAYS } from '../../utils/roomAccess.js'
import { authorLabel } from '../../utils/nickname'
import { hoursLabel, periodsOf } from '../../utils/weeklyHours.js'
import { WeeklyHours } from './WeeklyHours'
import PostActionsMenu from '../PostActionsMenu'
import './RoomAccess.css'

export default function RoomAccessList({ data, failed, userId, saving, onAdd, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  const hasPosts = Boolean(data?.posts.length)
  const addButton = onAdd && (
    <button type="button" className="room-post-button room-access-add" disabled={saving} onClick={onAdd}>
      {userId && <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M8 3v10" /></svg>}
      {userId ? '利用時間を追加' : 'ログインして追加'}
    </button>
  )

  function postList() {
    return data.posts.map((post, index) => {
      const label = `${index + 1}件目`
      return (
        <article className="room-access-post" key={post.id}>
          <div>
            {periodsOf(post).map(({ day, available, start, end }, i) => (
              <p key={i}>{WEEKDAYS[day - 1]}曜 {available ? '利用可能' : '利用不可'} {hoursLabel(start, end)}</p>
            ))}
            <span className="contributor-name">追加：{authorLabel(post)}</span>
          </div>
          {userId && post.user_id === userId && (
            <PostActionsMenu
              label={`利用時間（${label}）`}
              disabled={saving}
              onEdit={() => onEdit(post)}
              onDelete={() => onDelete(post.id)}
            />
          )}
        </article>
      )
    })
  }

  return (
    <section className="room-access-section" aria-label="利用時間">
      <div className="room-access-overview">
        {hasPosts && !failed ? (
          <>
            <h4>
              <button type="button" className="room-access-toggle" aria-expanded={expanded}
                aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
                利用時間
                <svg className="hours-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
              </button>
            </h4>
            <div id={panelId}><WeeklyHours posts={data.posts} expanded={expanded} /></div>
          </>
        ) : (
          <>
            <div className="room-access-empty">
              <h4>利用時間</h4>
              {data && !failed && addButton}
            </div>
            {failed ? <p className="review-error" role="alert">利用時間を取得できませんでした。</p>
              : !data ? <p role="status">利用時間を読み込み中…</p>
              : <p>利用時間は未登録です。</p>}
          </>
        )}
      </div>
      {expanded && hasPosts && !failed && <>
        <p>時間が重なる部分は最新の情報を表示しています。</p>
        <details className="hours-posts">
          <summary>投稿別の利用時間（{data.posts.length}件）</summary>
          {postList()}
        </details>
        {addButton}
      </>}
    </section>
  )
}
