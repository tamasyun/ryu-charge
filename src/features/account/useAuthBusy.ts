import { useRef } from 'react'

// React がボタンの disabled を反映する前の連続操作も止める。
// busy は親ダイアログを含む表示用、inFlight はイベントハンドラー用。
export function useAuthBusy(busy: boolean, updateBusy: (value: boolean) => void) {
  const inFlight = useRef(false)

  function setBusy(value: boolean) {
    inFlight.current = value
    updateBusy(value)
  }

  return { isBusy: () => busy || inFlight.current, setBusy }
}
