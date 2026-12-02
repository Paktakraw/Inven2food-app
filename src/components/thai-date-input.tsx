'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { formatThaiDate, parseThaiDate } from '@/lib/format'
import { th } from '@/lib/th'

type Props = {
  value: string | null
  onChange: (iso: string | null) => void
  invalid?: boolean
  /** Called with the text as typed, so a form can tell "empty" from "typed something that is not a date". */
  onTextChange?: (text: string) => void
  id?: string
}

/** Digits only; inserts `/` after day and month while typing. Max dd/mm/yyyy. */
function mask(raw: string, previous: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8)
  const text = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/')
  // add the trailing slash only while typing forward, so backspace still works
  const typingForward = raw.length > previous.length
  return typingForward && (digits.length === 2 || digits.length === 4) ? `${text}/` : text
}

export function ThaiDateInput({ value, onChange, invalid, onTextChange, id }: Props) {
  const [text, setText] = useState(value ? formatThaiDate(value) : '')
  const [touchedInvalid, setTouchedInvalid] = useState(false)
  // What we last reported to the parent. A different `value` prop means the parent changed it
  // (form reset, async default), so the text follows it; our own emissions never trigger this.
  const [reported, setReported] = useState<string | null>(value)

  if (value !== reported) {
    setReported(value)
    setText(value ? formatThaiDate(value) : '')
    setTouchedInvalid(false)
  }

  function report(next: string) {
    const iso = parseThaiDate(next)
    setTouchedInvalid(next !== '' && iso === null && /^\d{2}\/\d{2}\/(\d{2}|\d{4})$/.test(next))
    setReported(iso)
    onChange(iso)
  }

  function handle(raw: string) {
    const next = mask(raw, text)
    setText(next)
    onTextChange?.(next)
    // A two-digit year may still become a four-digit one, so it is only reported on blur.
    // Until then the parent sees "no date" rather than a wrong interim date.
    const twoDigitYear = /^\d{2}\/\d{2}\/\d{2}$/.test(next)
    if (twoDigitYear) {
      setTouchedInvalid(false)
      setReported(null)
      onChange(null)
    } else {
      report(next)
    }
  }

  return (
    <Input
      id={id}
      inputMode="numeric"
      placeholder={th.common.datePlaceholder}
      value={text}
      onChange={(e) => handle(e.target.value)}
      onBlur={() => report(text)}
      aria-invalid={invalid || touchedInvalid || undefined}
    />
  )
}
