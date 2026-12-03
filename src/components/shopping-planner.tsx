'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { formatQty, formatThaiDate, type Unit } from '@/lib/format'
import type { ShoppingIngredient, ShoppingItem } from '@/lib/shopping'
import { th } from '@/lib/th'

const t = th.shopping
const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export type StockInfo = { available: number; nearestExpiry: string | null }
export type LowStock = { ingredient_id: string; qty_available: number; reorder_point: number }

/** "ยังมีอยู่ X (หมดอายุ วันที่ Y)" when usable stock is above zero, otherwise nothing. */
export function StillHave({ ingredient, stock }: { ingredient: ShoppingIngredient; stock: StockInfo | undefined }) {
  if (!stock || !(stock.available > 0)) return null
  const qty = formatQty(stock.available, ingredient.base_unit)
  return (
    <p className="text-sm text-muted-foreground" data-testid="still-have">
      {stock.nearestExpiry ? t.stillHave(qty, formatThaiDate(stock.nearestExpiry)) : t.stillHaveNoExpiry(qty)}
    </p>
  )
}

export function plannedQtyText(item: ShoppingItem, unit: Unit): string | null {
  return item.planned_qty === null ? null : t.plannedQty(formatQty(item.planned_qty, unit))
}

export function ShoppingPlanner({ items, ingredients, lowStock, stock, busy, onAdd, onDelete }: {
  items: ShoppingItem[]
  ingredients: Map<string, ShoppingIngredient>
  lowStock: LowStock[]
  stock: Record<string, StockInfo>
  busy: boolean
  onAdd(ingredientId: string, source: 'manual' | 'low_stock'): void
  onDelete(item: ShoppingItem): void
}) {
  const [pick, setPick] = useState('')
  const [pickError, setPickError] = useState<string | null>(null)

  const planned = new Set(items.map((i) => i.ingredient_id))
  const offers = lowStock.filter((l) => !planned.has(l.ingredient_id) && ingredients.has(l.ingredient_id))
  const choices = [...ingredients.values()].sort((a, b) => a.name.localeCompare(b.name, 'th'))

  function addManual(e: React.FormEvent) {
    e.preventDefault()
    if (pick === '') {
      setPickError(t.valIngredient)
      return
    }
    setPickError(null)
    onAdd(pick, 'manual')
    setPick('')
  }

  return (
    <div className="space-y-6">
      <section aria-label={t.lowStockHeading} className="space-y-2">
        <h2 className="text-lg font-semibold">{t.lowStockHeading}</h2>
        {offers.length === 0 && <p className="text-sm text-muted-foreground">{t.lowStockEmpty}</p>}
        <ul className="space-y-2">
          {offers.map((l) => {
            const ing = ingredients.get(l.ingredient_id)!
            return (
              <li key={l.ingredient_id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3" data-testid={`low-${ing.name}`}>
                <span className="text-sm">{t.lowStockLine(ing.name, formatQty(l.qty_available, ing.base_unit), formatQty(l.reorder_point, ing.base_unit))}</span>
                <Button className="ml-auto" size="sm" variant="outline" disabled={busy} aria-label={t.addToListAria(ing.name)} onClick={() => onAdd(l.ingredient_id, 'low_stock')}>
                  {t.addToList}
                </Button>
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-label={t.manualHeading} className="space-y-2">
        <h2 className="text-lg font-semibold">{t.manualHeading}</h2>
        <form onSubmit={addManual} noValidate className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1 space-y-1">
            <Label htmlFor="shop-pick">{t.fieldIngredient}</Label>
            <select id="shop-pick" className={selectClass} value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">{t.pickIngredient}</option>
              {choices.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </div>
          <Button type="submit" disabled={busy}>{t.addToList}</Button>
        </form>
        {pickError && <p role="alert" className="text-sm text-destructive">{pickError}</p>}
      </section>

      <section aria-label={t.listHeading} className="space-y-2">
        <h2 className="text-lg font-semibold">{t.listHeading}</h2>
        {items.length === 0 && <p className="text-sm text-muted-foreground">{t.listEmpty}</p>}
        <ul className="space-y-2">
          {items.map((item) => {
            const ing = ingredients.get(item.ingredient_id)
            if (!ing) return null
            const plannedText = plannedQtyText(item, ing.base_unit)
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border p-3" data-testid={`item-${ing.name}`}>
                <span className="font-medium">{ing.name}</span>
                {plannedText && <span className="text-sm">{plannedText}</span>}
                <StillHave ingredient={ing} stock={stock[ing.id]} />
                <Button className="ml-auto" size="sm" variant="outline" aria-label={t.deleteAria(ing.name)} onClick={() => onDelete(item)}>{t.deleteButton}</Button>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
