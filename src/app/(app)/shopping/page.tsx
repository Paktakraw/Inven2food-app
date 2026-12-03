'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ResultDialog } from '@/components/result-dialog'
import { notify } from '@/components/notify'
import { clearDraft, loadDraft, saveDraft, type DraftRow } from '@/components/shopping-draft'
import { lastPurchaseMap, ShoppingMarket } from '@/components/shopping-market'
import { ShoppingPlanner, type LowStock, type StockInfo } from '@/components/shopping-planner'
import { addShoppingItems, rpc, throwIfError, thaiError } from '@/lib/db'
import { todayBangkok } from '@/lib/format'
import {
  defaultRow,
  isTouched,
  reconcileRows,
  validateRow,
  type CheckInItem,
  type LastPurchase,
  type PurchaseUnit,
  type RowErrors,
  type ShoppingIngredient,
  type ShoppingItem,
} from '@/lib/shopping'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.shopping

type Mode = 'plan' | 'market'

export default function ShoppingPage() {
  const [mode, setMode] = useState<Mode>('plan')
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [items, setItems] = useState<ShoppingItem[]>([])
  const [ingredients, setIngredients] = useState<Map<string, ShoppingIngredient>>(new Map())
  const [unitsByIngredient, setUnitsByIngredient] = useState<Map<string, PurchaseUnit[]>>(new Map())
  const [lowStock, setLowStock] = useState<LowStock[]>([])
  const [stock, setStock] = useState<Record<string, StockInfo>>({})
  const [last, setLast] = useState<Map<string, LastPurchase>>(new Map())
  const [rows, setRows] = useState<DraftRow[]>([])
  const [rowErrors, setRowErrors] = useState<Record<string, RowErrors>>({})
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [marketError, setMarketError] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<{ item: ShoppingItem; name: string } | null>(null)
  const [deletedName, setDeletedName] = useState<string | null>(null)

  const seq = useRef(0)
  const draftRead = useRef(false)
  const rowsRef = useRef<DraftRow[]>([])
  const defaultsRef = useRef<Map<string, DraftRow>>(new Map())

  /** Keep the browser draft in step with the rows: only rows the user changed are stored. */
  const persist = useCallback((next: DraftRow[]) => {
    rowsRef.current = next
    setRows(next)
    const touched = next.filter((r) => isTouched(r, defaultsRef.current.get(r.shoppingItemId ?? '')))
    if (touched.length === 0) clearDraft()
    else saveDraft(touched)
  }, [])

  const load = useCallback(async () => {
    const mine = ++seq.current
    try {
      const sb = createClient()
      const today = todayBangkok()
      const [ing, units, plan, low, avail, lots, lastBuy] = await Promise.all([
        sb.from('ingredients').select('id,name,base_unit,default_zone').eq('archived', false).order('name'),
        sb.from('purchase_units').select('id,ingredient_id,name,factor').order('created_at'),
        sb.from('shopping_items').select('id,ingredient_id,planned_qty,source').eq('status', 'planned').order('created_at'),
        sb.from('alert_low_stock').select('ingredient_id,qty_available,reorder_point'),
        sb.from('ingredient_stock').select('ingredient_id,qty_available'),
        sb.from('lots').select('ingredient_id,expires_on').gt('qty_remaining', 0).not('expires_on', 'is', null).gte('expires_on', today).order('expires_on'),
        sb.from('ingredient_last_purchase').select('ingredient_id,purchase_unit_id,purchase_qty,purchase_total_price'),
      ])
      for (const r of [ing, units, plan, low, avail, lots, lastBuy]) throwIfError(r.error)
      if (mine !== seq.current) return // a newer load started; ignore this stale response

      const ingMap = new Map(((ing.data ?? []) as ShoppingIngredient[]).map((i) => [i.id, i]))
      const unitMap = new Map<string, PurchaseUnit[]>()
      for (const u of (units.data ?? []) as PurchaseUnit[]) {
        unitMap.set(u.ingredient_id, [...(unitMap.get(u.ingredient_id) ?? []), { ...u, factor: Number(u.factor) }])
      }
      const planned = ((plan.data ?? []) as ShoppingItem[]).map((p) => ({ ...p, planned_qty: p.planned_qty === null ? null : Number(p.planned_qty) }))
      const info: Record<string, StockInfo> = {}
      for (const s of avail.data ?? []) info[s.ingredient_id as string] = { available: Number(s.qty_available), nearestExpiry: null }
      for (const l of lots.data ?? []) {
        const e = info[l.ingredient_id as string]
        if (e && e.nearestExpiry === null) e.nearestExpiry = l.expires_on as string // ordered by date: first is the nearest
      }

      let saved = rowsRef.current
      if (!draftRead.current) {
        draftRead.current = true
        saved = loadDraft()
      }
      const defaults = new Map<string, DraftRow>()
      for (const p of planned) defaults.set(p.id, defaultRow(p, ingMap.get(p.ingredient_id), unitMap.get(p.ingredient_id) ?? []))
      defaultsRef.current = defaults
      const nextRows = reconcileRows(planned, saved, ingMap, unitMap)

      setIngredients(ingMap)
      setUnitsByIngredient(unitMap)
      setItems(planned)
      setLowStock(((low.data ?? []) as LowStock[]).map((l) => ({ ...l, qty_available: Number(l.qty_available), reorder_point: Number(l.reorder_point) })))
      setStock(info)
      setLast(lastPurchaseMap(((lastBuy.data ?? []) as LastPurchase[]).map((l) => ({ ...l, purchase_qty: Number(l.purchase_qty), purchase_total_price: Number(l.purchase_total_price) }))))
      persist(nextRows)
      setLoaded(true)
      setLoadError(null)
    } catch (e) {
      if (mine === seq.current) setLoadError(thaiError(e))
    }
  }, [persist])

  useEffect(() => {
    // Initial fetch from the database; state is set after the awaited response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  function changeRow(shoppingItemId: string | null, patch: Partial<DraftRow>) {
    persist(rowsRef.current.map((r) => (r.shoppingItemId === shoppingItemId ? { ...r, ...patch } : r)))
  }

  async function add(ingredientId: string, source: 'manual' | 'low_stock') {
    if (busy) return
    setBusy(true)
    setActionError(null)
    let added = 0
    try {
      ;({ added } = await addShoppingItems([{ ingredient_id: ingredientId, planned_qty: null, source }]))
    } catch (e) {
      setActionError(thaiError(e))
      setBusy(false)
      return
    }
    await load()
    setBusy(false)
    notify(added > 0 ? t.toastAdded : t.toastAlready)
  }

  async function removeItem() {
    if (!toDelete) return
    const { item, name } = toDelete
    const { error } = await createClient().from('shopping_items').delete().eq('id', item.id)
    throwIfError(error)
    persist(rowsRef.current.filter((r) => r.shoppingItemId !== item.id))
    setToDelete(null)
    setDeletedName(name)
    await load()
  }

  async function checkIn() {
    if (busy) return
    const ticked = rowsRef.current.filter((r) => r.ticked && ingredients.has(r.ingredientId))
    setMarketError(null)
    if (ticked.length === 0) {
      setMarketError(t.nothingTicked)
      return
    }
    const errors: Record<string, RowErrors> = {}
    const payload: CheckInItem[] = []
    for (const r of ticked) {
      const v = validateRow(r)
      if (v.item) payload.push(v.item)
      else errors[r.shoppingItemId ?? r.ingredientId] = v.errors
    }
    setRowErrors(errors)
    if (Object.keys(errors).length > 0) return

    setBusy(true)
    try {
      await rpc('check_in', { p_items: payload })
    } catch (e) {
      setMarketError(thaiError(e))
      await load() // the list may have changed (e.g. already checked in elsewhere)
      setBusy(false)
      return
    }
    const done = new Set(ticked.map((r) => r.shoppingItemId))
    persist(rowsRef.current.filter((r) => !done.has(r.shoppingItemId)))
    await load()
    setBusy(false)
    notify(t.toastCheckedIn(payload.length))
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.heading}</h1>
      <div className="flex gap-2" role="group" aria-label={t.heading}>
        <Button variant={mode === 'plan' ? 'default' : 'outline'} aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>{t.modePlan}</Button>
        <Button variant={mode === 'market' ? 'default' : 'outline'} aria-pressed={mode === 'market'} onClick={() => setMode('market')}>{t.modeMarket}</Button>
      </div>
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {!loaded && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {actionError && mode === 'plan' && <p role="alert" className="text-sm text-destructive">{actionError}</p>}

      {loaded && mode === 'plan' && (
        <ShoppingPlanner
          items={items}
          ingredients={ingredients}
          lowStock={lowStock}
          stock={stock}
          busy={busy}
          onAdd={(id, source) => void add(id, source)}
          onDelete={(item) => setToDelete({ item, name: ingredients.get(item.ingredient_id)?.name ?? '' })}
        />
      )}
      {loaded && mode === 'market' && (
        <ShoppingMarket
          rows={rows}
          ingredients={ingredients}
          unitsByIngredient={unitsByIngredient}
          stock={stock}
          last={last}
          errors={rowErrors}
          busy={busy}
          error={marketError}
          onChange={changeRow}
          onCheckIn={() => void checkIn()}
        />
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title={t.deleteTitle}
        message={toDelete ? t.deleteMessage(toDelete.name) : ''}
        confirmLabel={t.deleteButton}
        cancelLabel={th.common.cancel}
        destructive
        onConfirm={removeItem}
        onCancel={() => setToDelete(null)}
      />
      <ResultDialog
        open={deletedName !== null}
        title={t.deleteDoneTitle}
        message={deletedName ? t.deleteDoneMessage(deletedName) : ''}
        okLabel={th.common.ok}
        onClose={() => setDeletedName(null)}
      />
    </div>
  )
}
