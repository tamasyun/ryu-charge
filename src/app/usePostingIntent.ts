export type Intent = NonNullable<ReturnType<typeof readRedirectIntent>>

import { useEffect, useEffectEvent, useState } from 'react'
import { clearRedirectIntent, readRedirectIntent } from './authRedirect'

export function usePostingIntent<T extends { id: string }>(
  canPost: boolean, buildings: T[], onResume: (building: T, intent: Intent, redirect: boolean) => void,
) {
  const [pendingIntent, setPendingIntent] = useState<Intent | null>(null)
  const [redirectIntent, setRedirectIntent] = useState(readRedirectIntent)

  const resume = useEffectEvent((intent: Intent, fromRedirect: boolean) => {
    const building = buildings.find(record => record.id === intent.buildingId)
    if (building) onResume(building, intent, fromRedirect)
    if (fromRedirect) clearRedirectIntent()
    setRedirectIntent(null)
    setPendingIntent(null)
  })

  useEffect(() => {
    const intent = redirectIntent ?? pendingIntent
    if (!canPost || !intent || !buildings.length) return

    const frame = requestAnimationFrame(() => resume(intent, Boolean(redirectIntent)))
    return () => cancelAnimationFrame(frame)
  }, [canPost, buildings, redirectIntent, pendingIntent])

  return setPendingIntent
}
