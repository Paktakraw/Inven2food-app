'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ResultDialog } from '@/components/result-dialog'
import { AdjustForm, OpeningStockForm, type StockIngredient } from '@/components/lot-actions'
import { rpc, throwIfError, thaiError } from '@/lib/db'
import { formatCost, formatQty, formatThaiDate, todayBangkok, type Unit } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.pantry

type Zone = 'freezer' | 'fridge' | 'dry'
type Lot = {
  id: string
  ingredient_id: string
  qty_remaining: number
  unit_cost: number
  purchased_on: string
  expires_on: string | null
  zone: Zone | null
  purchase_qty: number | null
  purchase_total_price: number | null
  purchase_units: { name: string } | null
}

const ZONES: (Zone | null)[] = ['freezer', 'fridge', 'dry', null]

function lotSummary(lot: Lot, unit: Unit): string {
  // Purchase info is shown as stored: base quantity is the lot's own remaining quantity,
  // never purchase_qty x the unit's current factor (the factor may have changed since).
  if (lot.purchase_qty != null && lot.purchase_total_price != null && lot.purchase_units) {
    return t.lotBought(
      String(lot.purchase_qty),
      lot.purchase_units.name,
      formatQty(lot.qty_remaining, unit),
      `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(lot.purchase_total_price)} ${th.common.baht}`,
    )
  }
  return `${t.lotRemaining} ${formatQty(lot.qty_remaining, unit)}`
}

export default function PantryPage() {
  const [ingredients, setIngredients] = useState<StockIngredient[] | null>(null)
  const [lots, setLots] = useState<Lot[]>([])
  const [usable, setUsable] = useState<Record<string, number>>({})
  const [today, setToday] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [form, setForm] = useState<{ kind: 'opening' | 'adjust'; id: string } | null>(null)
  const [toDiscard, setToDiscard] = useState<{ lot: Lot; name: string; unit: Unit } | null>(null)
  const [discardedName, setDiscardedName] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const sb = createClient()
      const [ing, lot, stock] = await Promise.all([
        sb.from('ingredients').select('id,name,base_unit,default_zone').eq('archived', false).order('name'),
        sb
          .from('lots')
          .select('id,ingredient_id,qty_remaining,unit_cost,purchased_on,expires_on,zone,purchase_qty,purchase_total_price,purchase_units(name)')
          .gt('qty_remaining', 0)
          .order('expires_on', { ascending: true, nullsFirst: false })
          .order('purchased_on', { ascending: true }),
        sb.from('ingredient_stock').select('ingredient_id,qty_available'),
      ])
      throwIfError(ing.error)
      throwIfError(lot.error)
      throwIfError(stock.error)
      setIngredients((ing.data ?? []) as StockIngredient[])
      setLots(((lot.data ?? []) as unknown as Lot[]).map((l) => ({ ...l, qty_remaining: Number(l.qty_remaining), unit_cost: Number(l.unit_cost) })))
      setUsable(Object.fromEntries((stock.data ?? []).map((s) => [s.ingredient_id as string, Number(s.qty_available)])))
      setToday(todayBangkok())
      setLoadError(null)
    } catch (e) {
      setLoadError(thaiError(e))
    }
  }, [])

  useEffect(() => {
    // Initial fetch from the database; state is set after the awaited response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  async function discard() {
    if (!toDiscard) return
    await rpc('discard_lot', { p_lot_id: toDiscard.lot.id })
    setDiscardedName(toDiscard.name)
    setToDiscard(null)
    await load()
  }

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const formIngredient = form ? ingredients?.find((i) => i.id === form.id) : undefined

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.heading}</h1>
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {ingredients === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {ingredients && ingredients.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}

      {ingredients && ZONES.map((zone) => {
        const group = ingredients.filter((i) => (i.default_zone ?? null) === zone)
        if (group.length === 0) return null
        const heading = zone ? th.storage[zone] : t.noZone
        return (
          <section key={zone ?? 'none'} aria-label={heading} className="space-y-2">
            <h2 className="text-lg font-semibold">{heading}</h2>
            <ul className="space-y-2">
              {group.map((i) => {
                const myLots = lots.filter((l) => l.ingredient_id === i.id)
                const isOpen = open.has(i.id)
                return (
                  <li key={i.id} className="rounded-xl border p-3" data-testid={`ingredient-${i.name}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{i.name}</span>
                      <span className="text-sm text-muted-foreground" data-testid="usable-total">
                        {t.usableTotal} {formatQty(usable[i.id] ?? 0, i.base_unit)}
                      </span>
                      <div className="ml-auto flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" aria-expanded={isOpen} onClick={() => toggle(i.id)}>
                          {isOpen ? t.collapseLots : t.expandLots(myLots.length)}
                        </Button>
                        <Button variant="outline" size="sm" aria-label={`${t.openingButton} ${i.name}`} onClick={() => setForm({ kind: 'opening', id: i.id })}>{t.openingButton}</Button>
                        <Button variant="outline" size="sm" aria-label={`${t.adjustButton} ${i.name}`} onClick={() => setForm({ kind: 'adjust', id: i.id })}>{t.adjustButton}</Button>
                      </div>
                    </div>

                    {form?.id === i.id && formIngredient && (
                      <div className="mt-3">
                        {form.kind === 'opening' ? (
                          <OpeningStockForm key={`o-${i.id}`} ingredient={formIngredient} onCancel={() => setForm(null)} onDone={() => { setForm(null); void load() }} />
                        ) : (
                          <AdjustForm key={`a-${i.id}`} ingredient={formIngredient} onCancel={() => setForm(null)} onDone={() => { setForm(null); void load() }} />
                        )}
                      </div>
                    )}

                    {isOpen && (
                      <ul className="mt-3 space-y-2">
                        {myLots.length === 0 && <li className="text-sm text-muted-foreground">{t.noLots}</li>}
                        {myLots.map((l) => {
                          const expired = today !== null && l.expires_on !== null && l.expires_on < today
                          return (
                            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted/50 p-2 text-sm" data-testid="lot">
                              <span className="font-medium">{lotSummary(l, i.base_unit)}</span>
                              <span>{t.lotUnitCost(formatCost(l.unit_cost), th.units[i.base_unit])}</span>
                              <span>{t.lotPurchased} {formatThaiDate(l.purchased_on)}</span>
                              <span>{l.expires_on ? `${t.lotExpires} ${formatThaiDate(l.expires_on)}` : t.lotNoExpiry}</span>
                              {l.zone && <span>{t.lotZone} {th.storage[l.zone]}</span>}
                              {expired && <span className="rounded-md bg-destructive/15 px-2 py-0.5 text-destructive">{t.expiredBadge}</span>}
                              {expired && (
                                <Button variant="destructive" size="sm" className="ml-auto" aria-label={`${t.discardButton} ${i.name}`} onClick={() => setToDiscard({ lot: l, name: i.name, unit: i.base_unit })}>
                                  {t.discardButton}
                                </Button>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      <ConfirmDialog
        open={toDiscard !== null}
        title={t.discardTitle}
        message={toDiscard ? t.discardMessage(toDiscard.name, formatQty(toDiscard.lot.qty_remaining, toDiscard.unit)) : ''}
        confirmLabel={t.discardButton}
        cancelLabel={th.common.cancel}
        destructive
        onConfirm={discard}
        onCancel={() => setToDiscard(null)}
      />
      <ResultDialog
        open={discardedName !== null}
        title={t.discardDoneTitle}
        message={discardedName ? t.discardDoneMessage(discardedName) : ''}
        okLabel={th.common.ok}
        onClose={() => setDiscardedName(null)}
      />
    </div>
  )
}
