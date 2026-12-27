import type { RequestProps, View } from './types'
import { useRef, useState } from 'react'
import RequestForm from './RequestForm'
import RequestHistory from './RequestHistory'
import { kinds } from './options'
import './Requests.css'

export default function Requests({ initial, setBusy, ...props }: Omit<RequestProps, 'run' | 'show'> & {
  initial?: View | null; setBusy: (busy: boolean) => void
}) {
  const [view, setView] = useState<View>(initial ?? {})
  const [error, setError] = useState('')
  const lock = useRef(false)
  const section = useRef<HTMLElement>(null)

  function show(next: View) {
    setError('')
    setView(current => ({ ...next, version: (current.version ?? 0) + 1 }))
    section.current?.closest('.login-dialog')?.scrollTo?.(0, 0)
  }

  async function run(task: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (err) {
      setError(err instanceof Error && err.message || '処理できませんでした。再試行してください。')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <section className="account-section requests" ref={section}>
    {props.admin || view.history || view.id
      ? <RequestHistory key={view.version} {...props} view={view} run={run} show={show} />
      : view.kind ? <RequestForm {...props} initial={view} run={run} show={show} />
      : <nav className="account-menu">
        {Object.entries(kinds).map(([kind, text]) => <button key={kind} onClick={() => show({ kind, action: kind === 'other' ? 'other' : '' })}>
          {text}<span aria-hidden="true">›</span>
        </button>)}
        <button onClick={() => show({ history: true })}>リクエスト履歴<span aria-hidden="true">›</span></button>
      </nav>}
    {props.busy && <p role="status">処理中…</p>}
    {error && <p className="login-error" role="alert">{error}</p>}
  </section>
}
