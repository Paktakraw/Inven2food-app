'use client'

import { useCallback, useEffect, useState } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import type { StockIngredient } from '@/components/lot-actions'
import { PantryCard, type Lot } from '@/components/pantry-card'
import { ResultDialog } from '@/components/result-dialog'
import { rpc, thaiError, throwIfError } from '@/lib/db'
import { formatQty, todayBangkok } from '@/lib/format'
import { earliestExpiry, sortByExpiry } from '@/lib/pantry'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.pantry

export default function PantryPage() {
  const [ingredients, setIngredients] = useState<StockIngredient[] | null>(null)
  const [lots, setLots] = useState<Lot[]>([])
  const [usable, setUsable] = useState<Record<string, number>>({})
  const [today, setToday] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [toDiscard, setToDiscard] = useState<{ lot: Lot; ingredient: StockIngredient } | null>(null)
  const [discardedName, setDiscardedName] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const sb = createClient()
      const [ing, lot, stock] = await Promise.all([
        sb.from('ingredients').select('id,name,base_unit,reorder_point,expiry_warn_days').eq('archived', false).order('name'),
        sb
          .from('lots')
          .select('id,ingredient_id,qty_remaining,unit_cost,purchased_on,expires_on,purchase_qty,purchase_unit_name,purchase_factor,purchase_total_price')
          .gt('qty_remaining', 0)
          .order('expires_on', { ascending: true, nullsFirst: false })
          .order('purchased_on', { ascending: true }),
        sb.from('ingredient_stock').select('ingredient_id,qty_available'),
      ])
      throwIfError(ing.error)
      throwIfError(lot.error)
      throwIfError(stock.error)
      const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
      setIngredients((ing.data ?? []).map((i) => ({ ...i, reorder_point: num(i.reorder_point) })) as StockIngredient[])
      setLots((lot.data ?? []).map((l) => ({
        ...l,
        qty_remaining: Number(l.qty_remaining),
        unit_cost: Number(l.unit_cost),
        purchase_qty: num(l.purchase_qty),
        purchase_factor: num(l.purchase_factor),
        purchase_total_price: num(l.purchase_total_price),
      })) as Lot[])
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
    setDiscardedName(toDiscard.ingredient.name)
    setToDiscard(null)
    await load()
  }

  const cards = ingredients && today !== null
    ? sortByExpiry(ingredients, (i) => earliestExpiry(lots.filter((l) => l.ingredient_id === i.id), today))
    : (ingredients ?? [])

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.heading}</h1>
      {loadError && <p role="alert" className="text-sm text-destructive">{t.loadFailed}: {loadError}</p>}
      {ingredients === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {ingredients && ingredients.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}
      <ul className="space-y-3">
        {cards.map((i) => (
          <PantryCard
            key={i.id}
            ingredient={i}
            lots={lots.filter((l) => l.ingredient_id === i.id)}
            usable={usable[i.id] ?? 0}
            today={today}
            onChanged={() => void load()}
            onDiscard={(lot) => setToDiscard({ lot, ingredient: i })}
          />
        ))}
      </ul>

      <ConfirmDialog
        open={toDiscard !== null}
        title={t.discardTitle}
        message={toDiscard ? t.discardMessage(toDiscard.ingredient.name, formatQty(toDiscard.lot.qty_remaining, toDiscard.ingredient.base_unit)) : ''}
        confirmLabel={t.discardButton}
        confirmIcon="trash3"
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
