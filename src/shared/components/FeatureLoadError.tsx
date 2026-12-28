export default function FeatureLoadError({ open = true }) {
  if (!open) return null

  return (
    <div className="app-error">
      <p role="alert">画面を読み込めませんでした。</p>
      <button type="button" onClick={() => window.location.reload()}>ページを再読み込み</button>
    </div>
  )
}
