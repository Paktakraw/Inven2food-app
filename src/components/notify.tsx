'use client'

import { useEffect, useState } from 'react'

const TOAST_MS = 2000
type Listener = (message: string) => void
const listeners = new Set<Listener>()

/** Show a small toast that disappears by itself after about 2 seconds. */
export function notify(message: string): void {
  listeners.forEach((l) => l(message))
}

export function Notifier() {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)

  useEffect(() => {
    let seq = 0
    const listener: Listener = (message) => setToast({ id: ++seq, message })
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4" role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className="rounded-lg border bg-card px-4 py-2 text-sm text-card-foreground shadow-lg">
          {toast.message}
        </div>
      )}
    </div>
  )
}
