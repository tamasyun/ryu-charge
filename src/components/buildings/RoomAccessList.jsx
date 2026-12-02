import { WEEKDAYS } from '../../utils/roomAccess.js'
import { authorLabel } from '../../utils/nickname'
import PostActionsMenu from '../PostActionsMenu'
import './RoomAccess.css'

function scheduleLabel(post) {
  const days = WEEKDAYS.filter((_, index) => post.weekdays.includes(index + 1))
  const everyDay = days.length === WEEKDAYS.length
  const start = post.starts_at.slice(0, 5)
  const end = post.ends_at.slice(0, 5)
  const hours = start === '00:00' && end === '24:00' ? '終日' : `${start}〜${end}`
  return `${everyDay ? '毎日' : days.join('・') + '曜日'} ${hours}`
}

export default function RoomAccessList({ data, failed, userId, saving, onEdit, onDelete }) {
  return (
    <section className="room-access-section" aria-label="教室の情報">
      <h4>教室の情報</h4>
      {failed ? <p className="review-error" role="alert">利用条件を取得できませんでした。</p>
        : !data ? <p role="status">利用条件を読み込み中…</p>
        : !data.posts.length ? <p>利用条件は未登録です。</p>
        : data.posts.map(post => (
          <article className="room-access-post" key={post.id}>
            <div>
              <strong>{scheduleLabel(post)}</strong>
              <p>{post.academic_unit_ids.map(id => data.names.get(id) ?? '所属不明').join('、')}</p>
              <span className="contributor-name">追加：{authorLabel(post.author_nickname)}</span>
            </div>
            {userId && post.user_id === userId && (
              <PostActionsMenu
                label={`教室の情報（${scheduleLabel(post)}）`}
                disabled={saving}
                onEdit={() => onEdit(post)}
                onDelete={() => onDelete(post.id)}
              />
            )}
          </article>
        ))}
    </section>
  )
}
