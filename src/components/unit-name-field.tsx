'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { th } from '@/lib/th'

const t = th.purchaseUnit
const OTHER = '__other__'
const NAMES = t.unitNames as readonly string[]

const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

/** Purchase unit name: a list of common Thai units plus "other" that reveals a text input. Value is the plain name. */
export function UnitNameField({ id, value, onChange, error }: {
  id: string
  value: string
  onChange(name: string): void
  error?: string
}) {
  // Stored names that are not in the list start in "other" mode.
  const [other, setOther] = useState(value !== '' && !NAMES.includes(value))
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{t.unitName}</Label>
      <select
        id={id}
        className={selectClass}
        aria-invalid={!!error && !other}
        value={other ? OTHER : value}
        onChange={(e) => {
          const v = e.target.value
          setOther(v === OTHER)
          onChange(v === OTHER ? '' : v)
        }}
      >
        <option value="">{t.unitPick}</option>
        {t.unitNames.map((n) => <option key={n} value={n}>{n}</option>)}
        <option value={OTHER}>{t.unitOther}</option>
      </select>
      {other && (
        <Input id={`${id}-custom`} aria-label={t.unitCustomName} placeholder={t.unitCustomName} aria-invalid={!!error} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

/** Hint under the factor field, e.g. "ซื้อ 1 แพ็คได้กี่กรัม". */
export function FactorHint({ id, unitName, baseUnit }: { id: string; unitName: string; baseUnit: keyof typeof th.units }) {
  return <p id={id} className="text-xs text-muted-foreground">{t.factorHint(unitName.trim() || t.thisUnit, th.units[baseUnit])}</p>
}

/** True when the chosen unit name is the ingredient's own base unit (factor is then 1). */
export function isBaseUnitName(name: string, baseUnit: keyof typeof th.units): boolean {
  return name === th.units[baseUnit]
}
