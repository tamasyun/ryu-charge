import { Component } from 'react'
import './StartupError.css'

export function StartupError({ title, children, onRetry }: React.PropsWithChildren<{ title: string; onRetry?: () => void }>) {
  return (
    <main className="startup-error">
      <h1>琉CHARGE</h1>
      <section role="alert" aria-labelledby="startup-error-title">
        <h2 id="startup-error-title">{title}</h2>
        {children}
      </section>
      <div className="startup-error-actions">
        {onRetry && <button className="auth-button" onClick={onRetry}>もう一度表示</button>}
        <button className="auth-button" onClick={() => window.location.reload()}>ページを再読み込み</button>
      </div>
    </main>
  )
}

export class AppErrorBoundary extends Component<React.PropsWithChildren> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <StartupError title="画面を表示できませんでした" onRetry={() => this.setState({ failed: false })}>
        <p>もう一度表示を試すか、ページを再読み込みしてください。</p>
      </StartupError>
    )
  }
}
