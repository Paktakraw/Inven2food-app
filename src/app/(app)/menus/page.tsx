'use client'

import { Icon } from '@/components/icon'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ResultDialog } from '@/components/result-dialog'
import { CookDialog } from '@/components/cook-dialog'
import { MenuCard, type CookLog, type IngredientRow, type MenuRow } from '@/components/menu-card'
import { MenuForm, type MenuFormValue } from '@/components/menu-form'
import { estimateMenuCost, menuCostMissing, type CostLot } from '@/lib/cost'
import { rpc, throwIfError, thaiError } from '@/lib/db'
import { todayBangkok } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.menus

export default function MenusPage() {
  const [menus, setMenus] = useState<MenuRow[] | null>(null)
  const [ingredients, setIngredients] = useState<IngredientRow[]>([])
  const [lots, setLots] = useState<CostLot[]>([])
  const [plates, setPlates] = useState<Record<string, number>>({})
  const [logs, setLogs] = useState<CookLog[]>([])
  const [today, setToday] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState<MenuFormValue | null>(null)
  const [cooking, setCooking] = useState<MenuRow | null>(null)
  const [toArchive, setToArchive] = useState<MenuRow | null>(null)
  const [archivedName, setArchivedName] = useState<string | null>(null)
  const [toCancel, setToCancel] = useState<{ log: CookLog; menuName: string } | null>(null)
  const [cancelledName, setCancelledName] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const sb = createClient()
      const [m, ing, lot, avail, log] = await Promise.all([
        sb.from('menus').select('id,name,batch_size,recipe_items(ingredient_id,qty,yield_pct)').eq('archived', false).order('name'),
        sb.from('ingredients').select('id,name,base_unit,archived').order('name'),
        sb.from('lots').select('ingredient_id,qty_remaining,unit_cost,expires_on').gt('qty_remaining', 0),
        sb.from('menu_availability').select('menu_id,plates_possible'),
        sb.from('cooking_logs').select('id,menu_id,qty,status,total_cost,made_at,note').order('made_at', { ascending: false }).order('created_at', { ascending: false }),
      ])
      throwIfError(m.error)
      throwIfError(ing.error)
      throwIfError(lot.error)
      throwIfError(avail.error)
      throwIfError(log.error)
      setMenus(
        ((m.data ?? []) as unknown as MenuRow[]).map((x) => ({
          ...x,
          batch_size: Number(x.batch_size),
          recipe_items: x.recipe_items.map((r) => ({ ...r, qty: Number(r.qty), yield_pct: Number(r.yield_pct) })),
        })),
      )
      setIngredients((ing.data ?? []) as IngredientRow[])
      setLots((lot.data ?? []).map((l) => ({ ...l, qty_remaining: Number(l.qty_remaining), unit_cost: Number(l.unit_cost) })) as CostLot[])
      setPlates(Object.fromEntries((avail.data ?? []).map((a) => [a.menu_id as string, Number(a.plates_possible)])))
      setLogs((log.data ?? []).map((l) => ({ ...l, qty: Number(l.qty), total_cost: l.total_cost === null ? null : Number(l.total_cost) })) as CookLog[])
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

  async function cancelLog() {
    if (!toCancel) return
    try {
      await rpc('cancel_cooking', { p_cooking_log_id: toCancel.log.id })
    } catch (e) {
      // Another tab may have cancelled it already: reload so the row shows its real status, and still
      // let the dialog show the Thai error.
      await load()
      throw e
    }
    setCancelledName(toCancel.menuName)
    setToCancel(null)
    await load()
  }

  const active = ingredients.filter((i) => !i.archived)
  const byId = new Map(ingredients.map((i) => [i.id, i]))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">{t.heading}</h1>
        <Button className="ml-auto" disabled={form !== null || menus === null} onClick={() => setForm({ id: null, name: '', batch_size: 1, lines: [] })}><Icon name="plus-lg" />{t.addButton}</Button>
      </div>
      {loadError && <p role="alert" className="text-sm text-destructive">{t.loadFailed}: {loadError}</p>}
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

      <ul className="space-y-3">
        {menus?.map((m) => (
          <MenuCard
            key={m.id}
            menu={m}
            ingredients={byId}
            plates={plates[m.id] ?? 0}
            cost={today === null ? 0 : estimateMenuCost(m.recipe_items, lots, today, m.batch_size)}
            missingNames={today === null ? [] : menuCostMissing(m.recipe_items, lots, today).map((id) => byId.get(id)?.name ?? '')}
            logs={logs.filter((l) => l.menu_id === m.id)}
            onCook={() => setCooking(m)}
            onEdit={() => setForm({ id: m.id, name: m.name, batch_size: m.batch_size, lines: m.recipe_items })}
            onArchive={() => setToArchive(m)}
            onCancelLog={(log) => setToCancel({ log, menuName: m.name })}
          />
        ))}
      </ul>

      {cooking && <CookDialog menu={cooking} ingredients={ingredients} onClose={() => setCooking(null)} onDone={() => void load()} />}

      <ConfirmDialog
        open={toArchive !== null}
        title={t.archiveTitle}
        message={toArchive ? t.archiveMessage(toArchive.name) : ''}
        confirmLabel={t.archiveButton}
        confirmIcon="archive"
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
      <ConfirmDialog
        open={toCancel !== null}
        title={t.cancelTitle}
        message={toCancel ? t.cancelMessage(toCancel.menuName, t.plates(String(toCancel.log.qty))) : ''}
        confirmLabel={t.cancelButton}
        confirmIcon="arrow-counterclockwise"
        cancelLabel={th.common.close}
        destructive
        onConfirm={cancelLog}
        onCancel={() => setToCancel(null)}
      />
      <ResultDialog
        open={cancelledName !== null}
        title={t.cancelDoneTitle}
        message={cancelledName ? t.cancelDoneMessage(cancelledName) : ''}
        okLabel={th.common.ok}
        onClose={() => setCancelledName(null)}
      />
    </div>
  )
}
