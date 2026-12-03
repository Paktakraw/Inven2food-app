'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ThaiDateInput } from '@/components/thai-date-input'
import { StillHave, type StockInfo } from '@/components/shopping-planner'
import type { DraftRow, DraftZone } from '@/components/shopping-draft'
import { parseThaiDate } from '@/lib/format'
import { suggestTotal, type LastPurchase, type PurchaseUnit, type RowErrors, type ShoppingIngredient } from '@/lib/shopping'
import { th } from '@/lib/th'

const t = th.shopping
const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const ZONES: DraftZone[] = ['freezer', 'fridge', 'dry']

const lastKey = (ingredientId: string, unitId: string) => `${ingredientId}:${unitId}`
export const lastPurchaseMap = (rows: LastPurchase[]) => new Map(rows.map((r) => [lastKey(r.ingredient_id, r.purchase_unit_id), r]))

function MarketRow({ row, ingredient, units, stock, last, errors, onChange }: {
  row: DraftRow
  ingredient: ShoppingIngredient
  units: PurchaseUnit[]
  stock: StockInfo | undefined
  last: Map<string, LastPurchase>
  errors: RowErrors
  onChange(patch: Partial<DraftRow>): void
}) {
  // The typed text is the source of truth (draft); the input gets the date it parses to so a
  // reloaded draft shows its date again. Typing is reported through onTextChange.
  const dateValue = parseThaiDate(row.expiresOn)
  const id = `m-${row.shoppingItemId ?? row.ingredientId}`
  const unit = units.find((u) => u.id === row.purchaseUnitId)
  const lastBuy = last.get(lastKey(row.ingredientId, row.purchaseUnitId))
  const baseLabel = th.units[ingredient.base_unit]

  // Price is a suggestion (last total scaled by quantity); it follows qty/unit only while the user has not typed their own.
  function change(patch: { qty?: string; purchaseUnitId?: string }) {
    const qty = patch.qty ?? row.qty
    const unitId = patch.purchaseUnitId ?? row.purchaseUnitId
    const oldSuggestion = suggestTotal(lastBuy, row.qty)
    const next: Partial<DraftRow> = { ...patch }
    if (row.totalPrice === '' || row.totalPrice === oldSuggestion) {
      next.totalPrice = suggestTotal(last.get(lastKey(row.ingredientId, unitId)), qty)
    }
    onChange(next)
  }

  return (
    <li className="space-y-3 rounded-xl border p-3" data-testid={`market-${ingredient.name}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <input
          type="checkbox"
          className="size-5"
          aria-label={t.tickLabel(ingredient.name)}
          checked={row.ticked}
          disabled={units.length === 0}
          onChange={(e) => onChange({ ticked: e.target.checked })}
        />
        <span className="font-medium">{ingredient.name}</span>
        <StillHave ingredient={ingredient} stock={stock} />
      </div>
      {units.length === 0 && <p className="text-sm text-muted-foreground">{t.noUnits}</p>}
      {units.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor={`${id}-unit`}>{t.fieldUnit}</Label>
            <select id={`${id}-unit`} className={selectClass} value={row.purchaseUnitId} onChange={(e) => change({ purchaseUnitId: e.target.value })}>
              {units.map((u) => <option key={u.id} value={u.id}>{th.ingredients.unitLabel(u.name, u.factor, baseLabel)}</option>)}
            </select>
            {errors.unit && <p role="alert" className="text-sm text-destructive">{errors.unit}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-qty`}>{t.fieldQty}{unit ? ` (${unit.name})` : ''}</Label>
            <Input id={`${id}-qty`} inputMode="decimal" value={row.qty} onChange={(e) => change({ qty: e.target.value })} aria-invalid={errors.qty ? true : undefined} />
            {errors.qty && <p role="alert" className="text-sm text-destructive">{errors.qty}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-price`}>{t.fieldTotalPrice}</Label>
            <Input id={`${id}-price`} inputMode="decimal" value={row.totalPrice} onChange={(e) => onChange({ totalPrice: e.target.value })} aria-invalid={errors.price ? true : undefined} />
            {lastBuy && unit && (
              <p className="text-xs text-muted-foreground" data-testid="last-purchase">
                {t.lastPurchase(String(lastBuy.purchase_qty), unit.name, String(lastBuy.purchase_total_price))}
              </p>
            )}
            {errors.price && <p role="alert" className="text-sm text-destructive">{errors.price}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-expiry`}>{th.pantry.fieldExpiry}</Label>
            <ThaiDateInput id={`${id}-expiry`} value={dateValue} onChange={() => {}} onTextChange={(text) => onChange({ expiresOn: text })} invalid={!!errors.date} />
            {errors.date && <p role="alert" className="text-sm text-destructive">{errors.date}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-zone`}>{th.pantry.fieldZone}</Label>
            <select id={`${id}-zone`} className={selectClass} value={row.zone} onChange={(e) => onChange({ zone: e.target.value as DraftZone })}>
              {ZONES.map((z) => <option key={z} value={z}>{th.storage[z]}</option>)}
            </select>
          </div>
        </div>
      )}
    </li>
  )
}

export function ShoppingMarket({ rows, ingredients, unitsByIngredient, stock, last, errors, busy, error, onChange, onCheckIn }: {
  rows: DraftRow[]
  ingredients: Map<string, ShoppingIngredient>
  unitsByIngredient: Map<string, PurchaseUnit[]>
  stock: Record<string, StockInfo>
  last: Map<string, LastPurchase>
  errors: Record<string, RowErrors>
  busy: boolean
  error: string | null
  onChange(shoppingItemId: string | null, patch: Partial<DraftRow>): void
  onCheckIn(): void
}) {
  const shown = rows.filter((r) => ingredients.has(r.ingredientId))
  return (
    <div className="space-y-3">
      {shown.length === 0 && <p className="text-sm text-muted-foreground">{t.marketEmpty}</p>}
      <ul className="space-y-3">
        {shown.map((r) => (
          <MarketRow
            key={r.shoppingItemId ?? r.ingredientId}
            row={r}
            ingredient={ingredients.get(r.ingredientId)!}
            units={unitsByIngredient.get(r.ingredientId) ?? []}
            stock={stock[r.ingredientId]}
            last={last}
            errors={errors[r.shoppingItemId ?? r.ingredientId] ?? {}}
            onChange={(patch) => onChange(r.shoppingItemId, patch)}
          />
        ))}
      </ul>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {shown.length > 0 && (
        <div className="flex justify-end">
          <Button disabled={busy} onClick={onCheckIn}>{busy ? t.checkingIn : t.checkInButton}</Button>
        </div>
      )}
    </div>
  )
}
