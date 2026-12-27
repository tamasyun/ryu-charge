import type { Period, Schedule, Segment } from './utils/weeklyHours'
import { useCallback, useRef, useState } from 'react'
import { useMinuteClock } from '../../shared/hooks/useMinuteClock'
import { Slider } from '@base-ui/react/slider'
import { WEEKDAYS } from './utils/academicUnits.ts'
import { boundaryLabels, campusTime, editPeriod, DAY, hoursLabel, mergeWeeklyHours, STEP, time } from './utils/weeklyHours.ts'
import './WeeklyHours.css'

type Hours = [number, number]
type TimeProps = { day: string; hours: Hours; onChange: (hours: Hours) => void }
type EditorProps = { periods: Period[]; onChange: (periods: Period[]) => void }

const DEFAULT_HOURS: Hours = [9 * 60, 17 * 60]
const slots = Array.from({ length: DAY / STEP + 1 }, (_, i) => i * STEP)
const percent = (minutes: number) => `${minutes / DAY * 100}%`

function TimeBar({ day, hours, onChange, otherPeriods = [] }: TimeProps & { otherPeriods?: Period[] }) {
  const drag = useRef<{ x: number; start: number; end: number; width: number } | null>(null)
  const track = useRef<HTMLDivElement>(null)
  const [start, end] = hours
  const style = { left: percent(start), width: percent(end - start) }

  // 両端は Slider に任せ、中央をつかんだときは長さを固定して動かす。
  function beginMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!track.current || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, start, end, width: track.current.getBoundingClientRect().width }
  }

  function move(event: React.PointerEvent<HTMLDivElement>) {
    const origin = drag.current
    if (!origin || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const delta = Math.round((event.clientX - origin.x) / origin.width * DAY / STEP) * STEP
    const shift = Math.max(-origin.start, Math.min(DAY - origin.end, delta))
    onChange([origin.start + shift, origin.end + shift])
  }

  return <div ref={track} className="hours-interactive" data-base-ui-swipe-ignore>
    <Slider.Root value={hours} min={0} max={DAY} step={STEP} largeStep={60}
      minStepsBetweenValues={1} thumbCollisionBehavior="none" onValueChange={onChange}>
      <Slider.Control className="hours-control">
        <Slider.Track className="hours-track">
          {otherPeriods.map(({ start, end }, i) => <span key={i} className="hours-fill hours-inactive-fill"
            style={{ left: percent(start), width: percent(end - start) }} aria-hidden="true" />)}
          <Slider.Indicator className="hours-fill" />
          {['開始', '終了'].map((name, i) => (
            <Slider.Thumb key={name} index={i} className="hours-thumb"
              aria-label={`${day}曜日の${name}時刻`} getAriaValueText={(_, minutes) => time(minutes)} />
          ))}
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
    <div className="hours-move" style={style} aria-hidden="true"
      onPointerDown={beginMove} onPointerMove={move}
      onLostPointerCapture={() => { drag.current = null }} />
  </div>
}

function TimeOptions({ day, hours, onChange, onCopy }: TimeProps & { onCopy: () => void }) {
  const [start, end] = hours
  return <div className="hours-options">
    {['開始', '終了'].map((name, i) => (
      <label key={name}>{name}
        <select aria-label={`${day}曜日の${name}時刻を指定`} value={hours[i]}
          onChange={event => {
            const next = Number(event.target.value)
            onChange(i ? [start, next] : [next, end])
          }}>
          {[...new Set([...slots, hours[i]])].sort((a, b) => a - b).filter(value => i ? value > start : value < end).map(value =>
            <option key={value} value={value}>{time(value)}</option>)}
        </select>
      </label>
    ))}
    <button type="button" onClick={() => onChange([0, DAY])}>終日</button>
    <button type="button" onClick={onCopy}>月〜金にコピー</button>
  </div>
}

function HourAxis() {
  return <div className="hours-axis" aria-hidden="true">
    {[0, 6, 12, 18, 24].map(hour => <span key={hour} style={{ left: percent(hour * 60) }}>{hour}</span>)}
  </div>
}

// 表示時と追加時に同じ空き枠を使い、上限や重複の判定を一箇所に保つ。
function nextHours(occupied: Period[], available: boolean): Hours | undefined {
  if (occupied.length >= DAY / STEP) return
  const free = (start: number, end: number) => occupied.every(p => end <= p.start || start >= p.end)
  const preferred: Hours = available ? DEFAULT_HOURS : [720, 780]
  if (free(...preferred)) return preferred
  const start = slots.find(value => value < DAY && free(value, value + STEP))
  if (start != null) return [start, start + STEP]
}

function WeekEditor({ available, periods, onChange }: EditorProps & { available: boolean }) {
  const [selected, setSelected] = useState<Record<number, number>>({})
  const [expanded, setExpanded] = useState<number | null>(null)
  const title = available ? '利用可能' : '利用不可'

  return <fieldset className="weekly-hours" data-state={available ? 'open' : 'closed'}>
    <legend><i className="hours-key" />{title}な時間帯</legend>
    <HourAxis />
    {WEEKDAYS.map((day, index) => {
      const number = index + 1
      const matches = periods.map((period, i) => ({ period, i }))
        .filter(({ period }) => period.day === number && period.available === available)
      const chosen = Math.min(selected[number] ?? 0, Math.max(0, matches.length - 1))
      const current = matches[chosen]
      const hours: Hours = current && [current.period.start, current.period.end]
      function update(next: Hours) {
        onChange(editPeriod(periods, current.i, { day: number, available, start: next[0], end: next[1] }))
      }
      const next = nextHours(matches.map(({ period }) => period), available)
      const add = next && (() => {
        onChange(editPeriod(periods, -1, { day: number, available, start: next[0], end: next[1] }))
        setSelected(s => ({ ...s, [number]: matches.length }))
        setExpanded(null)
      })
      function remove() {
        onChange(editPeriod(periods, current.i, null))
        setSelected(s => ({ ...s, [number]: Math.max(0, chosen - 1) }))
        setExpanded(null)
      }
      return <div key={day} className="hours-day">
        <div className="hours-row">
          <button type="button" className="hours-toggle" aria-pressed={!!hours}
            aria-label={`${day}曜日の${title}`} onClick={hours ? () => setExpanded(expanded === index ? null : index) : add}>{day}</button>
          {hours ? <>
            <div className="hours-edit-track">
              <TimeBar day={day} hours={hours} onChange={update} otherPeriods={matches.filter((_, i) => i !== chosen).map(({ period }) => period)} />
            </div>
            <button type="button" className="hours-value" aria-expanded={expanded === index}
              aria-label={`${day}曜日 ${hoursLabel(...hours)}を調整`}
              onClick={() => setExpanded(expanded === index ? null : index)}>{hoursLabel(...hours)}</button>
          </> : <button type="button" className="hours-empty" aria-label={`${day}曜日に${title}の時間を追加`} onClick={add}>
            <span className="hours-track" />＋ 設定
          </button>}
        </div>
        {hours && <div className="hours-period-actions">
          {matches.length > 1 && matches.map(({ period, i }, position) => (
            <button key={i} type="button" aria-pressed={position === chosen}
              onClick={() => setSelected(s => ({ ...s, [number]: position }))}>{hoursLabel(period.start, period.end)}</button>
          ))}
          <button type="button" aria-label={`${day}曜日の${title}時間帯を追加`} onClick={add}
            disabled={!add}>＋ 時間帯</button>
          <button type="button" aria-label={`${day}曜日の選択中の${title}時間帯を削除`} onClick={remove}>削除</button>
        </div>}
        {hours && expanded === index && <TimeOptions day={day} hours={hours} onChange={update}
          onCopy={() => {
            let next = periods
            for (const target of [1, 2, 3, 4, 5]) {
              if (target === number || next.filter(p => p.day === target && p.available === available).length >= DAY / STEP) continue
              if (next.some(p => p.day === target && p.available === available && p.start === hours[0] && p.end === hours[1])) continue
              next = editPeriod(next, -1, { day: target, available, start: hours[0], end: hours[1] })
            }
            onChange(next)
            setExpanded(null)
          }} />}
      </div>
    })}
  </fieldset>
}

export function WeeklyHoursFields({ periods, onChange }: EditorProps) {
  return <>
    <p className="form-note">曜日を押して時間帯を追加し、棒の両端や時刻で調整できます。「＋ 時間帯」で同じ曜日に追加できます。重なった部分は最後に変更した情報が優先されます。</p>
    <WeekEditor available periods={periods} onChange={onChange} />
    <WeekEditor available={false} periods={periods} onChange={onChange} />
  </>
}

function HoursChevron() {
  return <svg className="hours-chevron" width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
    <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function boundaryStyle(position: string, distance: number): React.CSSProperties & Record<'--position' | '--distance', string> {
  return { '--position': position, '--distance': distance + 'px' }
}

function DayTimeline({ day, segments, now, width, expanded, plotRef }: {
  plotRef?: React.Ref<HTMLDivElement>
  day: number; segments: Segment[]; now: number | null; width: number; expanded: boolean
}) {
  const today = now != null
  const current = today && segments.find(segment => segment.start <= now && now < segment.end)
  const state = current ? (current.available ? 'open' : 'closed') : 'unknown'
  const labels = boundaryLabels(segments, width)
  const lanes = Math.max(...labels.map(label => label.lane)) + 1
  return (
    <div className="hours-timeline" style={{
      paddingTop: 12 + Math.floor(lanes / 2) * 17,
      paddingBottom: 10 + Math.ceil(lanes / 2) * 17,
    }}>
      <strong aria-current={today ? 'date' : undefined} data-state={state}>{WEEKDAYS[day]}曜日</strong>
      <div ref={plotRef} aria-hidden="true" className="hours-plot">
        <div className="hours-track">
          {segments.map(({ start, end, available }) =>
            <div key={start} className="hours-fill" data-state={available ? 'open' : 'closed'}
              style={{ left: percent(start), width: percent(end - start) }} />)}
        </div>
        {labels.map(({ value, lane }) => {
          const above = lane % 2 === 1
          const distance = (above && today ? 10 : 5) + Math.floor(lane / 2) * 17
          return <span key={value} className="hours-boundary" data-above={above}
            style={boundaryStyle(percent(value), distance)}>
            <span>{time(value)}</span>
          </span>
        })}
        {today && <span className="hours-now" style={{ left: percent(now) }} />}
      </div>
      {!expanded && <HoursChevron />}
      <span className="hours-sr">
        {segments.length ? segments.map(({ start, end, available }) =>
          hoursLabel(start, end) + (available ? ' 利用可能' : ' 利用不可')).join('、') : '情報なし'}
      </span>
    </div>
  )
}

export function WeeklyHours({ posts, expanded }: { posts: Schedule[]; expanded: boolean }) {
  const week = mergeWeeklyHours(posts)
  const { day, minute } = campusTime(useMinuteClock())
  const [width, setWidth] = useState(280)

  const observeWidth = useCallback((plot: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(plot)
    return () => observer.disconnect()
  }, [])

  return <div className="weekly-hours" role="group" aria-label="曜日別の利用時間">
    <div className="hours-legend">
      <span><i className="hours-key" />利用可能</span>
      <span data-state="closed"><i className="hours-key" />利用不可</span>
      <span data-state="unknown"><i className="hours-key" />情報なし</span>
      {expanded && <HoursChevron />}
    </div>
    <div className="hours-days">
      {week.map((segments, i) => {
        const isToday = i === day
        if (!expanded && !isToday) return null
        return <DayTimeline key={i} plotRef={isToday ? observeWidth : undefined} day={i} segments={segments} now={isToday ? minute : null} width={width} expanded={expanded} />
      })}
    </div>
  </div>
}
