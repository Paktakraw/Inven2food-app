'use client'

import { Icon } from '@/components/icon'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { formatBaht, formatQty, formatThaiDate, todayBangkok, type Unit } from '@/lib/format'
import { th } from '@/lib/th'

const t = th.menus
const HISTORY_SHOWN = 5

export type RecipeItem = { ingredient_id: string; qty: number; yield_pct: number }
export type MenuRow = { id: string; name: string; batch_size: number; recipe_items: RecipeItem[] }
export type CookLog = { id: string; menu_id: string; qty: number; status: 'done' | 'cancelled'; total_cost: number | null; made_at: string; note: string | null }
export type IngredientRow = { id: string; name: string; base_unit: Unit; archived: boolean }

/** One recipe: how many plates can be made, estimated cost per plate, the recipe, its actions and its cooking history. */
export function MenuCard({ menu, ingredients, plates, cost, missingNames, logs, onCook, onEdit, onArchive, onCancelLog }: {
  menu: MenuRow
  ingredients: Map<string, IngredientRow>
  plates: number
  cost: number
  missingNames: string[]
  logs: CookLog[]
  onCook(): void
  onEdit(): void
  onArchive(): void
  onCancelLog(log: CookLog): void
}) {
  const [all, setAll] = useState(false)
  const shown = all ? logs : logs.slice(0, HISTORY_SHOWN)

  return (
    <li className="rounded-xl border p-3" data-testid={`menu-${menu.name}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-lg font-medium">{menu.name}</span>
        <span className="text-sm" data-testid="can-make">{t.canMake(plates)}</span>
        <span className="text-sm text-muted-foreground" data-testid="menu-cost">{t.costPerPlate(formatBaht(cost))}</span>
      </div>
      {missingNames.length > 0 && (
        <p className="mt-1 text-sm text-muted-foreground" data-testid="menu-cost-missing">{t.costMissing(missingNames.join(', '))}</p>
      )}
      {menu.batch_size !== 1 && <p className="mt-1 text-sm text-muted-foreground">{t.recipeBatch(String(menu.batch_size))}</p>}
      <ul className="mt-2 text-sm text-muted-foreground" aria-label={t.recipeHeading}>
        {menu.recipe_items.map((r) => {
          const ing = ingredients.get(r.ingredient_id)
          return (
            <li key={r.ingredient_id}>
              {r.yield_pct === 100
                ? t.recipeLine(ing?.name ?? '', ing ? formatQty(r.qty, ing.base_unit) : String(r.qty))
                : t.recipeLineYield(ing?.name ?? '', ing ? formatQty(r.qty, ing.base_unit) : String(r.qty), String(r.yield_pct))}
              {ing?.archived && ` (${t.recipeArchivedIngredient})`}
            </li>
          )
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" aria-label={`${t.cookButton} ${menu.name}`} onClick={onCook}><Icon name="egg-fried" />{t.cookButton}</Button>
        <Button variant="outline" size="sm" aria-label={`${t.editButton} ${menu.name}`} onClick={onEdit}><Icon name="pencil-square" />{t.editButton}</Button>
        <Button variant="danger" size="sm" aria-label={`${t.archiveButton} ${menu.name}`} onClick={onArchive}><Icon name="archive" />{t.archiveButton}</Button>
      </div>

      <section className="mt-4 space-y-2" aria-label={`${t.historyHeading} ${menu.name}`}>
        <h3 className="text-sm font-medium">{t.historyHeading}</h3>
        {logs.length === 0 && <p className="text-sm text-muted-foreground">{t.historyEmpty}</p>}
        <ul className="space-y-1">
          {shown.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted/50 p-2 text-sm" data-testid="cook-log">
              <span className="font-medium">{t.plates(String(l.qty))}</span>
              {l.status === 'done' && (
                <span className="text-muted-foreground">{l.total_cost === null ? th.common.none : t.cost(formatBaht(l.total_cost))}</span>
              )}
              <span className="text-muted-foreground">{formatThaiDate(todayBangkok(new Date(l.made_at)))}</span>
              <span>{l.status === 'done' ? t.statusDone : t.statusCancelled}</span>
              {l.note && <span className="text-muted-foreground">{t.noteLabel(l.note)}</span>}
              {l.status === 'done' && (
                <Button variant="outline" size="sm" className="ml-auto" onClick={() => onCancelLog(l)}><Icon name="arrow-counterclockwise" />{t.cancelButton}</Button>
              )}
            </li>
          ))}
        </ul>
        {logs.length > HISTORY_SHOWN && (
          <Button variant="outline" size="sm" onClick={() => setAll((v) => !v)}><Icon name={all ? 'chevron-up' : 'chevron-down'} />{all ? t.historyShowLess : t.historyShowAll}</Button>
        )}
      </section>
    </li>
  )
}
