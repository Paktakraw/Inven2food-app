'use client'

import { Icon } from '@/components/icon'
import { useState } from 'react'
import { notify } from '@/components/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { UnitNameField } from '@/components/unit-name-field'
import { checkIn, thaiError } from '@/lib/db'
import { UNIT_ORDER, formatBaht, type Unit } from '@/lib/format'
import { unitCostPerBase, validatePurchase, type PurchaseDraft, type PurchaseErrors } from '@/lib/purchase'
import { th } from '@/lib/th'

const t = th.purchase
const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export type LastPurchase = { purchase_unit_name: string; purchase_qty: number; purchase_factor: number; purchase_total_price: number }

/** Cost per base unit as shown (4 decimals at most); the database keeps it unrounded. Empty until the numbers are valid. */
function costText(d: PurchaseDraft): string {
  const qty = Number(d.qty)
  const factor = Number(d.factor)
  const price = Number(d.totalPrice)
  if (d.qty.trim() === '' || d.factor.trim() === '' || d.totalPrice.trim() === '') return ''
  if (![qty, factor, price].every(Number.isFinite) || qty <= 0 || factor <= 0 || price < 0) return ''
  return String(Number(unitCostPerBase(price, qty, factor).toFixed(4)))
}

/** One purchase being filled in: the fields of the spec (section 5.3) and its own "นำเข้าคลัง" button. */
export function PurchaseCard({ name, draft, lockedBase, last, onChange, onRemove, onDone }: {
  name: string
  draft: PurchaseDraft
  lockedBase: Unit | null
  last?: LastPurchase
  onChange(patch: Partial<PurchaseDraft>): void
  onRemove(): void
  onDone(): void
}) {
  const [open, setOpen] = useState(true)
  const [errors, setErrors] = useState<PurchaseErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = `pc-${draft.itemId}`
  const unit = draft.unitName.trim() || th.purchaseUnit.thisUnit
  const base: Unit | '' = lockedBase ?? draft.baseUnit
  const baseLabel = base === '' ? '' : th.units[base]

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    const { errors: found, args } = validatePurchase(draft, lockedBase)
    setErrors(found)
    setSubmitError(null)
    if (!args) return
    setBusy(true)
    try {
      await checkIn(args)
      notify(t.toastCheckedIn(name))
      onDone() // the card is removed by the page; a repeated request id would return the same lot anyway
    } catch (err) {
      setSubmitError(thaiError(err))
      setBusy(false)
    }
  }

  const err = (key: keyof PurchaseErrors) => errors[key] && <p role="alert" className="text-sm text-destructive">{errors[key]}</p>

  return (
    <section className="rounded-xl border p-3" data-testid={`purchase-card-${name}`} aria-label={name}>
      <div className="flex items-center gap-2">
        <button type="button" className="flex-1 text-left text-lg font-medium" aria-expanded={open} aria-label={t.cardOpenAria(name)} onClick={() => setOpen((v) => !v)}>
          {name}
        </button>
        <Button type="button" variant="outline" size="sm" onClick={onRemove}><Icon name="x-lg" />{t.removeCard}</Button>
      </div>
      {open && (
        <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
          {last && (
            <p className="text-sm text-muted-foreground">
              {t.lastPurchase(String(last.purchase_qty), last.purchase_unit_name, formatBaht(last.purchase_total_price))}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <UnitNameField id={`${id}-unit`} value={draft.unitName} onChange={(v) => onChange({ unitName: v })} error={errors.unit} />
            <div className="space-y-1">
              <Label htmlFor={`${id}-qty`}>{t.fieldQty(unit)}</Label>
              <Input id={`${id}-qty`} inputMode="decimal" value={draft.qty} onChange={(e) => onChange({ qty: e.target.value })} aria-invalid={!!errors.qty} />
              {err('qty')}
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-factor`}>{t.fieldFactor(unit)}</Label>
              <Input id={`${id}-factor`} inputMode="decimal" value={draft.factor} onChange={(e) => onChange({ factor: e.target.value })} aria-invalid={!!errors.factor} />
              {err('factor')}
            </div>
            <div className="space-y-1">
              {lockedBase ? (
                <>
                  <span className="block text-sm">{t.fieldBase}</span>
                  <p className="text-sm font-medium">{th.units[lockedBase]}</p>
                  <p className="text-xs text-muted-foreground">{t.baseLocked}</p>
                </>
              ) : (
                <>
                  <Label htmlFor={`${id}-base`}>{t.fieldBase}</Label>
                  <select id={`${id}-base`} className={selectClass} value={draft.baseUnit} aria-invalid={!!errors.base} onChange={(e) => onChange({ baseUnit: e.target.value as Unit | '' })}>
                    <option value="">{t.basePick}</option>
                    {UNIT_ORDER.map((u) => <option key={u} value={u}>{th.units[u]}</option>)}
                  </select>
                  {err('base')}
                </>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-price`}>{t.fieldPrice}</Label>
              <Input id={`${id}-price`} inputMode="decimal" value={draft.totalPrice} onChange={(e) => onChange({ totalPrice: e.target.value })} aria-invalid={!!errors.price} />
              {err('price')}
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-cost`}>{t.fieldCost(baseLabel)}</Label>
              <Input id={`${id}-cost`} readOnly value={costText(draft)} />
              <p className="text-xs text-muted-foreground">{t.costHint}</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${id}-days`}>{t.fieldDays}</Label>
              <Input id={`${id}-days`} inputMode="numeric" value={draft.days} onChange={(e) => onChange({ days: e.target.value })} aria-invalid={!!errors.days} />
              <p className="text-xs text-muted-foreground">{t.daysHint}</p>
              {err('days')}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input id={`${id}-opening`} type="checkbox" className="size-4" checked={draft.opening} onChange={(e) => onChange({ opening: e.target.checked })} />
            <Label htmlFor={`${id}-opening`}>{t.fieldOpening}</Label>
          </div>
          {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
          <Button type="submit" disabled={busy}><Icon name="box-arrow-in-down" />{busy ? t.submitting : t.submit}</Button>
        </form>
      )}
    </section>
  )
}

