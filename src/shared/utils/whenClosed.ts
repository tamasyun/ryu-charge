// Base UI は開いた時も通知する。後処理やフォーカスの復元は閉じた時だけ実行する。
export function whenClosed(close: () => void) {
  return (open: boolean) => {
    if (!open) close()
  }
}
