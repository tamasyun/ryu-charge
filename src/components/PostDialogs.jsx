import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Dialog } from '@base-ui/react/dialog'
import { useRef } from 'react'
import './auth/LoginDialog.css'
import './PostDialogs.css'

export function DeleteConfirmation({ label, onCancel, onConfirm }) {
  const cancel = useRef(null)
  return (
    <AlertDialog.Root open onOpenChange={open => { if (!open) onCancel() }}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="login-overlay" />
        <AlertDialog.Viewport className="login-viewport">
          <AlertDialog.Popup className="login-dialog" initialFocus={cancel}>
            <AlertDialog.Title>この{label}を削除しますか？</AlertDialog.Title>
            <AlertDialog.Description>削除した投稿は元に戻せません。</AlertDialog.Description>
            <div className="post-dialog-actions">
              <AlertDialog.Close ref={cancel} className="auth-button">キャンセル</AlertDialog.Close>
              <button className="auth-button post-dialog-delete" onClick={onConfirm}>削除する</button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

export function NoticeDialog({ title, message, onClose }) {
  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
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
