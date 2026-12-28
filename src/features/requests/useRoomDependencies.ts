import { useEffect, useState } from 'react'
import { roomHasDependencies } from './changeRequests'

export function useRoomDependencies(room: { id: string; outlets: unknown[] } | null | undefined, enabled: boolean, access?: unknown) {
  const [result, setResult] = useState<{ id: string; linked: boolean } | null>(null)
  const id = enabled ? room?.id : null
  useEffect(() => {
    if (!id) return
    let active = true
    roomHasDependencies(id).then(linked => {
      if (active) setResult({ id, linked: Boolean(linked) })
    }).catch(() => {
      // 通信失敗時も直接削除の最終判定は既存の外部キー制約が行う。
    })
    return () => { active = false }
  }, [id, room, access])
  return Boolean(room?.outlets.length || (id && result?.id === id && result.linked))
}
