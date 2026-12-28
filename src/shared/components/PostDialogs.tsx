import { AlertDialog } from '@base-ui/react/alert-dialog'
import { whenClosed } from '../utils/whenClosed'
import { Dialog } from '@base-ui/react/dialog'
import { useRef } from 'react'
import './Dialog.css'
import './PostDialogs.css'

type Actions = { onCancel: () => void; onConfirm: () => void }

export function DeleteConfirmation({ label, onCancel, onConfirm }: Actions & { label: string }) {
  return <Confirmation title={`この${label}を削除しますか？`} description="削除した投稿は元に戻せません。"
    cancelLabel="キャンセル" confirmLabel="削除する" onCancel={onCancel} onConfirm={onConfirm} />
}

export function DiscardConfirmation(props: Actions) {
  return <Confirmation title="入力内容を破棄しますか？" description="入力した内容は保存されません。"
    cancelLabel="編集を続ける" confirmLabel="破棄して移動" {...props} />
}

function Confirmation({ title, description, cancelLabel, confirmLabel, onCancel, onConfirm }: Actions & {
  title: string; description: string; cancelLabel: string; confirmLabel: string
}) {
  const cancel = useRef(null)
  return (
    <AlertDialog.Root open onOpenChange={whenClosed(onCancel)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="login-overlay" />
        <AlertDialog.Viewport className="login-viewport">
          <AlertDialog.Popup className="login-dialog" initialFocus={cancel}>
            <AlertDialog.Title>{title}</AlertDialog.Title>
            <AlertDialog.Description>{description}</AlertDialog.Description>
            <div className="post-dialog-actions">
              <AlertDialog.Close ref={cancel} className="auth-button">{cancelLabel}</AlertDialog.Close>
              <button className="auth-button post-dialog-delete" onClick={onConfirm}>{confirmLabel}</button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

export function NoticeDialog({ title, message, onClose }: { title: string; message: React.ReactNode; onClose: () => void }) {
  return (
    <Dialog.Root open onOpenChange={whenClosed(onClose)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="login-overlay" />
        <Dialog.Viewport className="login-viewport">
          <Dialog.Popup className="login-dialog">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Description className="post-dialog-message">{message}</Dialog.Description>
            <div className="post-dialog-actions">
              <Dialog.Close className="auth-button">閉じる</Dialog.Close>
            </div>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
