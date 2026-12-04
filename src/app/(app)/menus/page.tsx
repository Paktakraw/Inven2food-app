'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ResultDialog } from '@/components/result-dialog'
import { CookDialog, ShortageDialog } from '@/components/cook-dialog'
import { MenuForm, type MenuFormValue, type MenuIngredient } from '@/components/menu-form'
import { estimateMenuCost, menuCostMissing, type CostLot } from '@/lib/cost'
import { throwIfError, thaiError } from '@/lib/db'
import { formatBaht, formatQty, todayBangkok } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.menus

type Ingredient = MenuIngredient & { archived: boolean }
type RecipeItem = { ingredient_id: string; qty: number; yield_pct: number }
type Menu = { id: string; name: string; recipe_items: RecipeItem[] }

export default function MenusPage() {
  const [menus, setMenus] = useState<Menu[] | null>(null)
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [lots, setLots] = useState<CostLot[]>([])
  const [plates, setPlates] = useState<Record<string, number>>({})
  const [today, setToday] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState<MenuFormValue | null>(null)
  const [cooking, setCooking] = useState<Menu | null>(null)
  const [shortage, setShortage] = useState<Menu | null>(null)
  const [toArchive, setToArchive] = useState<Menu | null>(null)
  const [archivedName, setArchivedName] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const sb = createClient()
      const [m, ing, lot, avail] = await Promise.all([
        sb.from('menus').select('id,name,recipe_items(ingredient_id,qty,yield_pct)').eq('archived', false).order('name'),
        sb.from('ingredients').select('id,name,base_unit,archived').order('name'),
        sb.from('lots').select('ingredient_id,qty_remaining,unit_cost,expires_on').gt('qty_remaining', 0),
        sb.from('menu_availability').select('menu_id,plates_possible'),
      ])
      throwIfError(m.error)
      throwIfError(ing.error)
      throwIfError(lot.error)
      throwIfError(avail.error)
      setMenus(
        ((m.data ?? []) as unknown as Menu[]).map((x) => ({
          ...x,
          recipe_items: x.recipe_items.map((r) => ({ ...r, qty: Number(r.qty), yield_pct: Number(r.yield_pct) })),
        })),
      )
      setIngredients((ing.data ?? []) as Ingredient[])
      setLots((lot.data ?? []).map((l) => ({ ...l, qty_remaining: Number(l.qty_remaining), unit_cost: Number(l.unit_cost) })) as CostLot[])
      setPlates(Object.fromEntries((avail.data ?? []).map((a) => [a.menu_id as string, Number(a.plates_possible)])))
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

  async function archive() {
    if (!toArchive) return
    const { error } = await createClient().from('menus').update({ archived: true }).eq('id', toArchive.id)
    throwIfError(error)
    setArchivedName(toArchive.name)
    setToArchive(null)
    await load()
  }

  const active = ingredients.filter((i) => !i.archived)
  const byId = new Map(ingredients.map((i) => [i.id, i]))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">{t.heading}</h1>
        <Button className="ml-auto" disabled={form !== null || menus === null} onClick={() => setForm({ id: null, name: '', lines: [] })}>{t.addButton}</Button>
      </div>
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {menus === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}

      {form && (
        <MenuForm
          key={form.id ?? 'new'}
          initial={form}
          ingredients={active}
          onCancel={() => setForm(null)}
          onDone={() => {
            setForm(null)
            void load()
          }}
        />
      )}

      {menus && menus.length === 0 && !form && <p className="text-sm text-muted-foreground">{t.empty}</p>}

      <ul className="space-y-2">
        {menus?.map((m) => {
          const cost = today === null ? 0 : estimateMenuCost(m.recipe_items, lots, today)
          const missingNames = today === null ? [] : menuCostMissing(m.recipe_items, lots, today).map((id) => byId.get(id)?.name ?? '')
          return (
            <li key={m.id} className="rounded-xl border p-3" data-testid={`menu-${m.name}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-lg font-medium">{m.name}</span>
                <span className="text-sm" data-testid="can-make">{t.canMake(plates[m.id] ?? 0)}</span>
                <span className="text-sm text-muted-foreground" data-testid="menu-cost">{t.costPerPlate(formatBaht(cost))}</span>
              </div>
              {missingNames.length > 0 && (
                <p className="mt-1 text-sm text-muted-foreground" data-testid="menu-cost-missing">{t.costMissing(missingNames.join(', '))}</p>
              )}
              <ul className="mt-2 text-sm text-muted-foreground" aria-label={t.recipeHeading}>
                {m.recipe_items.map((r) => {
                  const ing = byId.get(r.ingredient_id)
                  return (
                    <li key={r.ingredient_id}>
                      {t.recipeLine(ing?.name ?? '', ing ? formatQty(r.qty, ing.base_unit) : String(r.qty), String(r.yield_pct))}
                      {ing?.archived && ` (${t.recipeArchivedIngredient})`}
                    </li>
                  )
                })}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" aria-label={`${t.cookButton} ${m.name}`} onClick={() => setCooking(m)}>{t.cookButton}</Button>
                <Button variant="outline" size="sm" aria-label={`${t.shortageButton} ${m.name}`} onClick={() => setShortage(m)}>{t.shortageButton}</Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`${t.editButton} ${m.name}`}
                  onClick={() => setForm({ id: m.id, name: m.name, lines: m.recipe_items })}
                >
                  {t.editButton}
                </Button>
                <Button variant="outline" size="sm" aria-label={`${t.archiveButton} ${m.name}`} onClick={() => setToArchive(m)}>{t.archiveButton}</Button>
              </div>
            </li>
          )
        })}
      </ul>

      {cooking && <CookDialog menu={cooking} ingredients={ingredients} onClose={() => setCooking(null)} onDone={() => void load()} />}
      {shortage && <ShortageDialog menu={shortage} onClose={() => setShortage(null)} />}

      <ConfirmDialog
        open={toArchive !== null}
        title={t.archiveTitle}
        message={toArchive ? t.archiveMessage(toArchive.name) : ''}
        confirmLabel={t.archiveButton}
        cancelLabel={th.common.cancel}
        destructive
        onConfirm={archive}
        onCancel={() => setToArchive(null)}
      />
      <ResultDialog
        open={archivedName !== null}
        title={t.archiveDoneTitle}
        message={archivedName ? t.archiveDoneMessage(archivedName) : ''}
        okLabel={th.common.ok}
        onClose={() => setArchivedName(null)}
      />
    </div>
  )
}
