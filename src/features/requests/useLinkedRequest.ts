import { useEffect, useEffectEvent } from 'react'

import type { RequestTarget } from './types'

export function useLinkedRequest(enabled: boolean, open: (target: RequestTarget) => void) {
  const openLinkedRequest = useEffectEvent(open)
  useEffect(() => {
    if (!enabled) return
    const url = new URL(window.location.href)
    const id = url.searchParams.get('request')
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) return
    openLinkedRequest({ id, admin: url.searchParams.get('reviewRequest') === '1' })
    url.searchParams.delete('request')
    url.searchParams.delete('reviewRequest')
    window.history.replaceState(window.history.state, '', url)
  }, [enabled])
}
