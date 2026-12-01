'use client'

import { useEffect, useId, useRef } from 'react'
import { Button } from '@/components/ui/button'

export type ResultDialogProps = {
  open: boolean
  title: string
  message: string
  okLabel: string
  onClose(): void
}

/** Modal that reports the outcome of a delete/reverse action. Native dialog gives focus trap and Esc. */
export function ResultDialog({ open, title, message, okLabel, onClose }: ResultDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const msgId = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={msgId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border bg-card p-5 text-card-foreground backdrop:bg-black/60"
    >
      <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
      <p id={msgId} className="mt-2 text-sm text-muted-foreground">{message}</p>
      <div className="mt-4 flex justify-end">
        <Button autoFocus onClick={onClose}>{okLabel}</Button>
      </div>
    </dialog>
  )
}
