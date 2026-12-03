'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/notify'
import { addShoppingItems, thaiError, throwIfError } from '@/lib/db'
import { formatBaht, formatQty, formatThaiDate, todayBangkok, type Unit } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.home

type Ing = { name: string; base_unit: Unit }
type Expiring = { lotId: string; ingredientId: string; expiresOn: string; qty: number }
type Low = { ingredientId: string; available: number; reorder: number }
type Recent = { id: string; qty: number; status: 'done' | 'cancelled'; total_cost: number | null; made_at: string; menuName: string }
type Section<T> = { rows: T[] | null; error: string | null }

const DAY_MS = 86_400_000
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS

export default function HomePage() {
  const [ings, setIngs] = useState<Map<string, Ing>>(new Map())
  const [expiring, setExpiring] = useState<Section<Expiring>>({ rows: null, error: null })
  const [low, setLow] = useState<Section<Low>>({ rows: null, error: null })
  const [recent, setRecent] = useState<Section<Recent>>({ rows: null, error: null })
  const [planned, setPlanned] = useState<Set<string>>(new Set())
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
    const [ingR, exp, lw, rec, plan] = await Promise.all([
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
        // No archived filter on the join: an archived menu still shows its name.
        () => sb.from('cooking_logs').select('id,qty,status,total_cost,made_at,menus(name)').order('made_at', { ascending: false }).order('created_at', { ascending: false }).limit(5),
        (d) =>
          (d as unknown as Array<{ id: string; qty: number | string; status: 'done' | 'cancelled'; total_cost: number | string | null; made_at: string; menus: { name: string } | null }>).map((x) => ({
            id: x.id,
            qty: Number(x.qty),
            status: x.status,
            total_cost: x.total_cost === null ? null : Number(x.total_cost),
            made_at: x.made_at,
            menuName: x.menus?.name ?? '',
          })),
      ),
      run(() => sb.from('shopping_items').select('ingredient_id').eq('status', 'planned'), (d) => (d as Array<{ ingredient_id: string }>).map((x) => x.ingredient_id)),
    ])
    if (mine !== seq.current) return // a newer load started; ignore this stale response
    setToday(todayBangkok()) // computed per load, never during prerender
    const names = ingR.rows ?? []
    setIngs(new Map(names.map((i) => [i.id, { name: i.name, base_unit: i.base_unit }])))
    // Without names there is nothing meaningful to show for the alert groups.
    const nameErr = ingR.error
    setExpiring(nameErr ? { rows: null, error: nameErr } : exp)
    setLow(nameErr ? { rows: null, error: nameErr } : lw)
    setRecent(rec)
    // Keep the previous planned set if this query failed, so buttons stay as they were.
    if (plan.rows) setPlanned(new Set(plan.rows))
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

  async function addToShopping(ingredientId: string) {
    if (busy) return
    setBusy(true)
    setActionError(null)
    let added = 0
    try {
      ;({ added } = await addShoppingItems([{ ingredient_id: ingredientId, planned_qty: null, source: 'low_stock' }]))
    } catch (e) {
      setActionError(thaiError(e))
      setBusy(false)
      return
    }
    await load()
    setBusy(false)
    notify(added > 0 ? th.shopping.toastAdded : th.shopping.toastAlready)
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
            const isPlanned = planned.has(r.ingredientId)
            return (
              <li key={r.ingredientId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border p-3" data-testid="low-row">
                <span className="text-lg font-medium">{name}</span>
                <span className="text-sm text-muted-foreground">{t.lowStockLine(fmt(r.ingredientId, r.available), fmt(r.ingredientId, r.reorder))}</span>
                <div className="ml-auto">
                  {isPlanned ? (
                    <span className="text-sm text-muted-foreground">{t.alreadyPlanned}</span>
                  ) : (
                    <Button variant="outline" size="sm" disabled={busy} aria-label={t.addToShoppingAria(name)} onClick={() => void addToShopping(r.ingredientId)}>
                      {t.addToShopping}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="home-recent">
        <h2 id="home-recent" className="text-lg font-medium">{t.recentHeading}</h2>
        {recent.error && <p role="alert" className="text-sm text-destructive">{t.recentLoadFailed}: {recent.error}</p>}
        {!recent.error && recent.rows === null && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
        {recent.rows && recent.rows.length === 0 && <p className="text-sm text-muted-foreground">{t.recentEmpty}</p>}
        <ul className="space-y-2">
          {recent.rows?.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border p-3" data-testid="recent-row">
              <span className="text-lg font-medium">{l.menuName}</span>
              <span className="text-sm">{th.cookingHistory.plates(String(l.qty))}</span>
              <span className="text-sm text-muted-foreground">{l.total_cost === null ? th.common.none : th.cookingHistory.cost(formatBaht(l.total_cost))}</span>
              <span className="text-sm text-muted-foreground">{formatThaiDate(todayBangkok(new Date(l.made_at)))}</span>
              <span className="ml-auto text-sm font-medium">{l.status === 'done' ? th.cookingHistory.statusDone : th.cookingHistory.statusCancelled}</span>
            </li>
          ))}
        </ul>
        <Link href="/cooking-history" className="inline-block text-sm underline">{t.viewAll}</Link>
      </section>
    </div>
  )
}
