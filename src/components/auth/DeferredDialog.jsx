import { Suspense, useState } from 'react'

export default function DeferredDialog({ component: Dialog, open, ...props }) {
  const [requested, setRequested] = useState(false)
  // 初回に開いてから、閉じるアニメーションとフォーカス復帰のためにマウントを維持する。
  if (open && !requested) setRequested(true)
  if (!open && !requested) return null

  return (
    <Suspense fallback={open ? <p role="status" className="app-account-notice">画面を読み込み中…</p> : null}>
      <Dialog open={open} {...props} />
    </Suspense>
  )
}
