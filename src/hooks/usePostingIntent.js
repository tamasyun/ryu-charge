import { useEffect, useEffectEvent, useState } from 'react'
import { clearRedirectIntent, readRedirectIntent } from '../utils/authRedirect'

export function usePostingIntent(canPost, buildings, onResume) {
  const [pendingIntent, setPendingIntent] = useState(null)
  const [redirectIntent, setRedirectIntent] = useState(readRedirectIntent)

  const resume = useEffectEvent((intent, fromRedirect) => {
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
