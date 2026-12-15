import { useRef, useState } from 'react'
import { Slider } from '@base-ui/react/slider'
import { WEEKDAYS } from '../../utils/roomAccess.js'
import { changePeriods, DAY, hoursLabel, mergeWeeklyHours, STEP, time } from '../../utils/weeklyHours.js'
import './WeeklyHours.css'

const DEFAULT_HOURS = [9 * 60, 17 * 60]
const slots = Array.from({ length: DAY / STEP + 1 }, (_, i) => i * STEP)
const percent = minutes => `${minutes / DAY * 100}%`

function TimeBar({ day, hours, onChange }) {
  const drag = useRef(null)
  const track = useRef(null)
  const [start, end] = hours
  const style = { left: percent(start), width: percent(end - start) }

  // 両端は Slider に任せ、中央をつかんだときは長さを固定して動かす。
  function beginMove(event) {
    if (!event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, start, end, width: track.current.getBoundingClientRect().width }
  }

  function move(event) {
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

function TimeOptions({ day, hours, onChange, onCopy }) {
  const [start, end] = hours
  return <div className="hours-options">
    {['開始', '終了'].map((name, i) => (
      <label key={name}>{name}
        <select aria-label={`${day}曜日の${name}時刻を指定`} value={hours[i]}
          onChange={event => {
            const next = Number(event.target.value)
            onChange(i ? [start, next] : [next, end])
          }}>
          {slots.filter(value => i ? value > start : value < end).map(value =>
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

function WeekEditor({ available, periods, onChange }) {
  const [expanded, setExpanded] = useState(null)
  const previous = useRef([])
  const title = available ? '利用可能' : '利用不可'
  function change(days, hours) {
    onChange(changePeriods(periods, days, available, hours))
  }
  return <fieldset className="weekly-hours" data-state={available ? 'open' : 'closed'}>
    <legend><i className="hours-key" />{title}な時間帯</legend>
    <HourAxis />
    {WEEKDAYS.map((day, index) => {
      const number = index + 1
      const period = periods.find(p => p.day === number && p.available === available)
      const hours = period && [period.start, period.end]
      const update = next => change([number], next)
      function toggle() {
        if (hours) previous.current[index] = hours
        update(hours ? null : previous.current[index] ?? (available ? DEFAULT_HOURS : [720, 780]))
        setExpanded(null)
      }
      return <div key={day} className="hours-day">
        <div className="hours-row">
          <button type="button" className="hours-toggle" aria-pressed={!!hours}
            aria-label={`${day}曜日の${title}`} onClick={toggle}>{day}</button>
          {hours ? <>
            <TimeBar day={day} hours={hours} onChange={update} />
            <button type="button" className="hours-value" aria-expanded={expanded === index}
              aria-label={`${day}曜日 ${hoursLabel(...hours)}を調整`}
              onClick={() => setExpanded(expanded === index ? null : index)}>{hoursLabel(...hours)}</button>
          </> : <button type="button" className="hours-empty" aria-label={`${day}曜日に${title}の時間を追加`} onClick={toggle}>
            <span className="hours-track" />＋ 設定
          </button>}
        </div>
        {hours && expanded === index && <TimeOptions day={day} hours={hours} onChange={update}
          onCopy={() => { change([1, 2, 3, 4, 5], hours); setExpanded(null) }} />}
      </div>
    })}
  </fieldset>
}

export function WeeklyHoursFields({ periods, onChange }) {
  return <>
    <p className="form-note">曜日を押して時間帯を追加し、棒の両端や時刻で調整できます。重なった部分は最後に変更した情報が優先されます。</p>
    <WeekEditor available periods={periods} onChange={onChange} />
    <WeekEditor available={false} periods={periods} onChange={onChange} />
  </>
}

export function WeeklyHours({ posts }) {
  const week = mergeWeeklyHours(posts)
  return <div className="weekly-hours" role="group" aria-label="曜日別の利用時間">
    <div className="hours-legend">
      <span><i className="hours-key" />利用可能</span>
      <span data-state="closed"><i className="hours-key" />利用不可</span>
      <span data-state="unknown"><i className="hours-key" />情報なし</span>
    </div>
    <HourAxis />
    {week.map((segments, i) => (
      <div className="hours-day" key={WEEKDAYS[i]}>
        <div className="hours-row">
          <span className="hours-name">{WEEKDAYS[i]}</span>
          <div className="hours-track" aria-hidden="true">
            {segments.map(({ start, end, available }) =>
              <div key={start} className="hours-fill" data-state={available ? 'open' : 'closed'}
                style={{ left: percent(start), width: percent(end - start) }} />)}
          </div>
          <div className="hours-times">
            {!segments.length && '情報なし'}
            {segments.map(({ start, end, available }) => (
              <span key={start} data-state={available ? 'open' : 'closed'}>
                <span className="hours-sr">{available ? '利用可能' : '利用不可'}</span>{hoursLabel(start, end)}
              </span>
            ))}
          </div>
        </div>
      </div>
    ))}
  </div>
}
