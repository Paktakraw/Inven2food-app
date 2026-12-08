'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '@/components/icon'
import { Button } from '@/components/ui/button'
import { thaiError } from '@/lib/db'

export type ConfirmDialogProps = {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  /** Bootstrap icon name for the confirm button (optional). */
  confirmIcon?: string
  cancelLabel: string
  destructive?: boolean
  onConfirm(): void | Promise<void>
  onCancel(): void
}

/**
 * Modal that asks before a delete/reverse action. onConfirm may be async: both buttons are
 * disabled while it runs, and if it throws the Thai error is shown inside the dialog (dialog stays open).
 * The caller closes the dialog (open=false) after success.
 */
export function ConfirmDialog({ open, title, message, confirmLabel, confirmIcon, cancelLabel, destructive, onConfirm, onCancel }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const msgId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      setError(null)
      d.showModal()
    }
    if (!open && d.open) d.close()
  }, [open])

  async function confirm() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
    } catch (e) {
      setError(thaiError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={msgId}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border bg-card p-5 text-card-foreground backdrop:bg-black/60"
    >
      <h2 id={titleId} className="flex items-center gap-2 text-lg font-semibold">
        <Icon name={destructive ? 'exclamation-triangle-fill' : 'question-circle-fill'} className={destructive ? 'text-red-500' : 'text-muted-foreground'} />
        {title}
      </h2>
      <p id={msgId} className="mt-2 text-sm text-muted-foreground">{message}</p>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" autoFocus disabled={busy} onClick={onCancel}><Icon name="x-lg" />{cancelLabel}</Button>
        <Button variant={destructive ? 'danger' : 'default'} disabled={busy} onClick={confirm}>{confirmIcon && <Icon name={confirmIcon} />}{confirmLabel}</Button>
      </div>
    </dialog>
  )
}
