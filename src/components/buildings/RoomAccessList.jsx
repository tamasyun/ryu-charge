import { WEEKDAYS } from '../../utils/roomAccess.js'
import { authorLabel } from '../../utils/nickname'
import { hoursLabel, periodsOf } from '../../utils/weeklyHours.js'
import { WeeklyHours } from './WeeklyHours'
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
  function postList() {
    return data.posts.map((post, index) => {
      const label = data.weekly ? `${index + 1}件目` : scheduleLabel(post)
      return (
        <article className="room-access-post" key={post.id}>
          <div>
            {data.weekly ? periodsOf(post).map(({ day, available, start, end }) => (
              <p key={`${day}-${available}-${start}-${end}`}>{WEEKDAYS[day - 1]}曜 {available ? '利用可能' : '利用不可'} {hoursLabel(start, end)}</p>
            )) : <>
              <strong>{label}</strong>
              <p>{post.academic_unit_ids.map(id => data.names.get(id) ?? '所属不明').join('、')}</p>
            </>}
            <span className="contributor-name">追加：{authorLabel(post)}</span>
          </div>
          {userId && post.user_id === userId && (
            <PostActionsMenu
              label={`教室の情報（${label}）`}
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
    <section className="room-access-section" aria-label="教室の情報">
      <h4>教室の情報</h4>
      {failed ? <p className="review-error" role="alert">利用条件を取得できませんでした。</p>
        : !data ? <p role="status">利用条件を読み込み中…</p>
        : !data.posts.length ? <p>利用条件は未登録です。</p>
        : data.weekly ? <>
          <WeeklyHours posts={data.posts} />
          <p>時間が重なる部分は最新の情報を表示しています。</p>
          <details className="hours-posts">
            <summary>投稿の内訳（{data.posts.length}件）</summary>
            {postList()}
          </details>
        </> : postList()}
    </section>
  )
}
