import { useEffect, useId, useState } from 'react'
import { fetchAcademicUnits } from '../../services/roomAccess'

export default function FacultyField({ value, onChange, disabled, demo = false }) {
  const id = useId()
  const [attempt, setAttempt] = useState(0)
  const [faculties, setFaculties] = useState(null)

  useEffect(() => {
    let active = true
    fetchAcademicUnits().then(units => {
      if (active) setFaculties(units.filter(unit => unit.parent_id === null))
    }).catch(() => {
      if (active) setFaculties([])
    })
    return () => { active = false }
  }, [attempt])

  return <>
    <label htmlFor={id}>所属学部</label>
    <select id={id} required value={value} disabled={disabled || !faculties?.length}
      aria-describedby={`${id}-note`}
      onChange={event => onChange(faculties.find(unit => unit.id === event.target.value))}>
      <option value="" disabled>{faculties ? '学部を選択してください' : '学部を読み込み中…'}</option>
      {faculties?.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
    </select>
    {faculties?.length === 0 && <div role="alert" className="login-error">
      学部一覧を取得できませんでした。<button type="button" className="login-secondary"
        onClick={() => { setFaculties(null); setAttempt(attempt + 1) }}>再試行</button>
    </div>}
    <p id={`${id}-note`} className="nickname-note">
      {demo ? 'このタブ内の投稿にのみ表示されます。' : '学部は過去の投稿を含め、ニックネームの横に公開されます。'}
    </p>
  </>
}
