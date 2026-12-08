'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/icon'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/notify'
import { thaiError, throwIfError } from '@/lib/db'
import { formatQty, formatThaiDate, todayBangkok, type Unit } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.home

type Ing = { name: string; base_unit: Unit }
type Expiring = { lotId: string; ingredientId: string; expiresOn: string; qty: number }
type Low = { ingredientId: string; available: number; reorder: number }
type Section<T> = { rows: T[] | null; error: string | null }

const DAY_MS = 86_400_000
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS

export default function HomePage() {
  const [ings, setIngs] = useState<Map<string, Ing>>(new Map())
  const [expiring, setExpiring] = useState<Section<Expiring>>({ rows: null, error: null })
  const [low, setLow] = useState<Section<Low>>({ rows: null, error: null })
  // ingredient id -> whether its buy list item is ticked (bought). Only ingredients that have an item are here.
  const [ticks, setTicks] = useState<Map<string, boolean>>(new Map())
  const [today, setToday] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const mine = ++seq.current
    const sb = createClient()
    // Each section fails on its own so one bad query does not blank the page.
    const run = async <T,>(fn: () => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>, map: (d: unknown[]) => T[]): Promise<Section<T>> => {
      try {
        const r = await fn()
        throwIfError(r.error)
        return { rows: map((r.data ?? []) as unknown[]), error: null }
      } catch (e) {
        return { rows: null, error: thaiError(e) }
      }
    }
    const [ingR, exp, lw, items] = await Promise.all([
      run(() => sb.from('ingredients').select('id,name,base_unit'), (d) => d as Array<Ing & { id: string }>),
      run(
        () => sb.from('alert_expiring').select('lot_id,ingredient_id,expires_on,qty_remaining').order('expires_on', { ascending: true }),
        (d) => (d as Array<{ lot_id: string; ingredient_id: string; expires_on: string; qty_remaining: number | string }>).map((x) => ({ lotId: x.lot_id, ingredientId: x.ingredient_id, expiresOn: x.expires_on, qty: Number(x.qty_remaining) })),
      ),
      run(
        () => sb.from('alert_low_stock').select('ingredient_id,qty_available,reorder_point'),
        (d) => (d as Array<{ ingredient_id: string; qty_available: number | string; reorder_point: number | string }>).map((x) => ({ ingredientId: x.ingredient_id, available: Number(x.qty_available), reorder: Number(x.reorder_point) })),
      ),
      run(
        () => sb.from('buy_list_items').select('ingredient_id,ticked').eq('archived', false).not('ingredient_id', 'is', null),
        (d) => d as Array<{ ingredient_id: string; ticked: boolean }>,
      ),
    ])
    if (mine !== seq.current) return // a newer load started; ignore this stale response
    setToday(todayBangkok()) // computed per load, never during prerender
    const names = ingR.rows ?? []
    setIngs(new Map(names.map((i) => [i.id, { name: i.name, base_unit: i.base_unit }])))
    // Without names there is nothing meaningful to show for the alert groups.
    const nameErr = ingR.error
    setExpiring(nameErr ? { rows: null, error: nameErr } : exp)
    setLow(nameErr ? { rows: null, error: nameErr } : lw)
    // Keep the previous ticks if this query failed, so buttons stay as they were.
    if (items.rows) setTicks(new Map(items.rows.map((x) => [x.ingredient_id, x.ticked])))
  }, [])

  useEffect(() => {
    // Initial fetch from the database; state is set after the awaited response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
    const ref = seq
    return () => {
      ref.current++
    }
  }, [load])

  async function needToBuy(ingredientId: string) {
    if (busy) return
    setBusy(true)
    setActionError(null)
    try {
      const { error } = await createClient()
        .from('buy_list_items')
        .update({ ticked: false, ticked_at: null })
        .eq('ingredient_id', ingredientId)
      throwIfError(error)
    } catch (e) {
      setActionError(thaiError(e))
      setBusy(false)
      return
    }
    await load()
    setBusy(false)
    notify(t.toastNeedToBuy)
  }

  const info = (id: string) => ings.get(id)
  const fmt = (id: string, n: number) => {
    const i = info(id)
    return i ? formatQty(n, i.base_unit) : String(n)
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t.heading}</h1>
      {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}

      <section className="space-y-2" aria-labelledby="home-expiring">
        <h2 id="home-expiring" className="text-lg font-medium">{t.expiringHeading}</h2>
        {expiring.error && <p role="alert" className="text-sm text-destructive">{t.expiringLoadFailed}: {expiring.error}</p>}
        {!expiring.error && expiring.rows === null && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
        {expiring.rows && expiring.rows.length === 0 && <p className="text-sm text-muted-foreground">{t.expiringEmpty}</p>}
        <ul className="space-y-2">
          {expiring.rows?.map((r) => (
            <li key={r.lotId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border p-3" data-testid="expiring-row">
              <span className="text-lg font-medium">{info(r.ingredientId)?.name ?? ''}</span>
              <span className="text-sm">{fmt(r.ingredientId, r.qty)}</span>
              <span className="text-sm text-muted-foreground">{t.expiresOn(formatThaiDate(r.expiresOn))}</span>
              <span className="ml-auto text-sm font-medium">{today !== null && t.daysLeft(dayNumber(r.expiresOn) - dayNumber(today))}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="home-low">
        <h2 id="home-low" className="text-lg font-medium">{t.lowStockHeading}</h2>
        {low.error && <p role="alert" className="text-sm text-destructive">{t.lowStockLoadFailed}: {low.error}</p>}
        {!low.error && low.rows === null && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
        {low.rows && low.rows.length === 0 && <p className="text-sm text-muted-foreground">{t.lowStockEmpty}</p>}
        <ul className="space-y-2">
          {low.rows?.map((r) => {
            const name = info(r.ingredientId)?.name ?? ''
            const ticked = ticks.get(r.ingredientId) // undefined: no buy list item for it
            return (
              <li key={r.ingredientId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border p-3" data-testid="low-row">
                <span className="text-lg font-medium">{name}</span>
                <span className="text-sm text-muted-foreground">{t.lowStockLine(fmt(r.ingredientId, r.available), fmt(r.ingredientId, r.reorder))}</span>
                <div className="ml-auto">
                  {ticked === false && <span className="text-sm text-muted-foreground">{t.alreadyOnList}</span>}
                  {ticked === true && (
                    <Button variant="outline" size="sm" disabled={busy} aria-label={t.needToBuyAria(name)} onClick={() => void needToBuy(r.ingredientId)}>
                      <Icon name="cart-plus" />
                      {t.needToBuy}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
