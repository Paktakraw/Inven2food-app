'use client'

import { useCallback, useEffect, useState } from 'react'
import { sortBuyItems } from '@/components/buy-list'
import { PurchaseCard, type LastPurchase } from '@/components/purchase-card'
import { thaiError, throwIfError } from '@/lib/db'
import { type Unit } from '@/lib/format'
import { loadDrafts, newDraft, saveDrafts } from '@/lib/purchase-draft'
import type { PurchaseDraft } from '@/lib/purchase'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.purchase

type Item = {
  id: string
  name: string
  unit_name: string | null
  ticked: boolean
  ingredient_id: string | null
  created_at: string
  ingredients: { base_unit: Unit } | { base_unit: Unit }[] | null
}

const baseUnitOf = (i: Item): Unit | null => {
  const ing = Array.isArray(i.ingredients) ? i.ingredients[0] : i.ingredients
  return ing?.base_unit ?? null
}

export default function PurchasePage() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [lasts, setLasts] = useState<Map<string, LastPurchase>>(new Map())
  const [drafts, setDrafts] = useState<PurchaseDraft[]>([])
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const sb = createClient()
      const [list, last] = await Promise.all([
        sb.from('buy_list_items').select('id,name,unit_name,ticked,ingredient_id,created_at,ingredients(base_unit)').eq('archived', false).order('created_at'),
        sb.from('ingredient_last_purchase').select('ingredient_id,purchase_unit_name,purchase_qty,purchase_factor,purchase_total_price'),
      ])
      throwIfError(list.error)
      throwIfError(last.error)
      const rows = list.data as unknown as Item[]
      setItems(rows)
      setLasts(new Map((last.data ?? []).map((r) => [r.ingredient_id as string, {
        purchase_unit_name: r.purchase_unit_name as string,
        purchase_qty: Number(r.purchase_qty),
        purchase_factor: Number(r.purchase_factor),
        purchase_total_price: Number(r.purchase_total_price),
      }])))
      setLoadError(null)
      return rows
    } catch (e) {
      setLoadError(thaiError(e))
      return null
    }
  }, [])

  useEffect(() => {
    // Initial fetch, then restore the drafts of items that still exist.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().then((rows) => {
      if (rows) {
        const ids = new Set(rows.map((r) => r.id))
        setDrafts(loadDrafts().filter((d) => ids.has(d.itemId)))
      }
      setReady(true)
    })
  }, [load])

  useEffect(() => {
    // Keep the drafts in the browser, but not before they were restored (that would erase them).
    if (ready) saveDrafts(drafts)
  }, [drafts, ready])

  function pick(itemId: string) {
    const item = items?.find((i) => i.id === itemId)
    if (!item || item.ticked || drafts.some((d) => d.itemId === itemId)) return
    const last = item.ingredient_id ? lasts.get(item.ingredient_id) : undefined
    setDrafts((prev) => [...prev, newDraft(itemId, {
      unitName: last?.purchase_unit_name ?? item.unit_name ?? '',
      factor: last ? String(last.purchase_factor) : '',
      baseUnit: baseUnitOf(item) ?? '',
    })])
  }

  const patch = (itemId: string, p: Partial<PurchaseDraft>) =>
    setDrafts((prev) => prev.map((d) => (d.itemId === itemId ? { ...d, ...p } : d)))
  const remove = (itemId: string) => setDrafts((prev) => prev.filter((d) => d.itemId !== itemId))

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t.heading}</h1>
        <p className="text-sm text-muted-foreground">{t.intro}</p>
      </div>
      {loadError && <p role="alert" className="text-sm text-destructive">{t.loadFailed}: {loadError}</p>}
      {items === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {items && items.length === 0 && <p className="text-sm text-muted-foreground">{t.listEmpty}</p>}
      {items && items.length > 0 && (
        <div className="space-y-1">
          <label htmlFor="purchase-pick" className="text-sm font-medium">{t.pickIngredient}</label>
          <select
            id="purchase-pick"
            className="h-9 w-full rounded-lg border border-input bg-input/30 px-2 text-sm"
            value=""
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">{t.pickPlaceholder}</option>
            {sortBuyItems(items).map((i) => <option key={i.id} value={i.id} disabled={i.ticked}>{i.name}</option>)}
          </select>
        </div>
      )}
      {items && items.length > 0 && drafts.length === 0 && <p className="text-sm text-muted-foreground">{t.noCards}</p>}
      <div className="space-y-3">
        {drafts.map((d) => {
          const item = items?.find((i) => i.id === d.itemId)
          if (!item) return null
          return (
            <PurchaseCard
              key={d.requestId}
              name={item.name}
              draft={d}
              lockedBase={baseUnitOf(item)}
              last={item.ingredient_id ? lasts.get(item.ingredient_id) : undefined}
              onChange={(p) => patch(d.itemId, p)}
              onRemove={() => remove(d.itemId)}
              onDone={() => { remove(d.itemId); void load() }}
            />
          )
        })}
      </div>
    </div>
  )
}
