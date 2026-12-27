import { useId } from 'react'

export default function NicknameField({ value, onChange, disabled, autoFocus = false }: {
  value: string; onChange: (value: string) => void; disabled?: boolean; autoFocus?: boolean
}) {
  const id = useId()
  return (
    <>
      <label htmlFor={id}>ニックネーム</label>
      <input
        id={id}
        type="text"
        name="nickname"
        autoComplete="nickname"
        placeholder="1〜20文字"
        value={value}
        onChange={event => onChange(event.target.value)}
        disabled={disabled}
        required
        autoFocus={autoFocus}
      />
    </>
  )
}
