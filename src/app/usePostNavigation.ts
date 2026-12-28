import { useEffect, useRef, useState } from 'react'

import type { Draft } from '../shared/lib/draft'

// 投稿フォームの値はフォーム側で管理し、移動しようとした時だけ確認する。
export function usePostNavigation(editing: boolean) {
  const draftRef = useRef<Draft | null>(null)
  const [pending, setPending] = useState<(() => void) | null>(null)

  if (!editing && pending) setPending(null)

  function navigate(action: () => void) {
    const draft = draftRef.current
    if (draft?.saving) return
    if (draft?.hasChanges()) setPending(() => action)
    else action()
  }

  useEffect(() => {
    if (!editing) return
    function beforeUnload(event: BeforeUnloadEvent) {
      if (draftRef.current?.hasChanges()) event.preventDefault()
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [editing])

  return {
    draftRef, navigate,
    confirmation: pending && {
      onCancel: () => setPending(null),
      onConfirm: () => {
        setPending(null)
        if (draftRef.current && !draftRef.current.saving) pending()
      },
    },
  }
}
