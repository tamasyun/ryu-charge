import type { Post } from './roomAccess'

type DisplayPost = Post & Parameters<typeof authorLabel>[0]
import { ClockIcon } from '../../shared/components/InfoIcons'
import { useId, useState } from 'react'
import { WEEKDAYS } from './utils/academicUnits.ts'
import { authorLabel } from '../../shared/utils/nickname'
import { hoursLabel, periodsOf } from './utils/weeklyHours.ts'
import { WeeklyHours } from './WeeklyHours'
import PostActionsMenu from '../../shared/components/PostActionsMenu'
import './RoomAccess.css'

export default function RoomAccessList({ data, failed, userId, saving, onAdd, onEdit, onDelete }: {
  data?: { posts: DisplayPost[] }
  failed: boolean
  userId?: string
  saving?: boolean
  onAdd?: () => void
  onEdit: (post: DisplayPost) => void
  onDelete: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  const hasPosts = data && data.posts.length > 0
  const canExpand = hasPosts && !failed
  const title = '曜日別の利用状況'

  function postList() {
    return data?.posts.map((post, index) => {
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
    <section className="room-access-section" aria-label={title}>
      <div className="room-access-overview">
        <div className="room-section-heading">
          <h4>
            {canExpand ? (
              <button type="button" className="room-access-toggle" aria-expanded={expanded}
                aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
                <ClockIcon />{title}
              </button>
            ) : <><ClockIcon />{title}</>}
          </h4>
          {data && !failed && onAdd && (
            <button type="button" className="room-post-button" disabled={saving} onClick={onAdd}>
              {userId ? '利用時間を投稿' : 'ログインして投稿'}
            </button>
          )}
        </div>
        {canExpand ? (
          <div id={panelId}><WeeklyHours posts={data.posts} expanded={expanded} /></div>
        ) : failed ? <p className="post-error" role="alert">利用時間を取得できませんでした。</p>
          : !data ? <p role="status">利用時間を読み込み中…</p>
          : <p>利用時間は未登録です。</p>}
      </div>
      {expanded && canExpand && <>
        <p>時間が重なる部分は最新の情報を表示しています。</p>
        <details className="hours-posts">
          <summary>投稿一覧（{data.posts.length}件）</summary>
          {postList()}
        </details>
      </>}
    </section>
  )
}
