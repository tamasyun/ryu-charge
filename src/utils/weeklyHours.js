import { WEEKDAYS } from './roomAccess.js'

export const DAY = 24 * 60
export const STEP = 15
export const time = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
export const hoursLabel = (start, end) => start === 0 && end === DAY ? '終日' : `${time(start)}–${time(end)}`

function minutes(clock) {
  const [hour, minute] = clock.split(':').map(Number)
  return hour * 60 + minute
}

// 従来の投稿は選択した全曜日に同じ利用可能時間を持つ。
export function periodsOf(post) {
  if (post.periods) return post.periods
  return (post.weekdays ?? []).map(day => ({
    day, available: true, start: minutes(post.starts_at), end: minutes(post.ends_at),
    updatedAt: Date.parse(post.created_at) || 0,
  }))
}

// 未変更の枠は元の更新順を保つ。同じ投稿内では最後に操作した枠を優先する。
export function changePeriods(periods, days, available, hours, now = Date.now()) {
  const keep = periods.filter(p => p.available !== available || !days.includes(p.day))
  if (!hours) return keep
  const updatedAt = periods.reduce((latest, p) => Math.max(latest, p.updatedAt + 1), now)
  return [...keep, ...days.map(day => ({ day, available, start: hours[0], end: hours[1], updatedAt }))]
}

// 各曜日・状態に複数の時間帯を保持する。配列上の位置で編集対象を区別する。
export function editPeriod(periods, index, period, now = Date.now()) {
  const current = periods[index]
  if (period && current && current.day === period.day && current.available === period.available &&
      current.start === period.start && current.end === period.end) return periods
  if (!period) return periods.filter((_, i) => i !== index)
  const updatedAt = periods.reduce((latest, p) => Math.max(latest, p.updatedAt + 1), now)
  const next = { ...period, updatedAt }
  return index < 0 ? [...periods, next] : periods.map((p, i) => i === index ? next : p)
}

// [開始, 終了) の重複だけを上書きする。空白は利用不可と区別して残す。
export function mergeWeeklyHours(posts) {
  const periods = posts.flatMap(post => periodsOf(post).map((period, order) => ({ ...period, postId: String(post.id ?? ''), order })))
    .sort((a, b) => a.updatedAt - b.updatedAt || a.postId.localeCompare(b.postId) || a.order - b.order)
  return WEEKDAYS.map((_, index) => {
    const day = periods.filter(p => p.day === index + 1)
    const boundaries = [...new Set(day.flatMap(p => [p.start, p.end]))].sort((a, b) => a - b)
    const segments = []
    for (let i = 0; i < boundaries.length - 1; i++) {
      const start = boundaries[i]
      const end = boundaries[i + 1]
      const latest = day.findLast(p => p.start <= start && start < p.end)
      if (!latest) continue
      const previous = segments.at(-1)
      if (previous?.end === start && previous.available === latest.available) previous.end = end
      else segments.push({ start, end, available: latest.available })
    }
    return segments
  })
}
