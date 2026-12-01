'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { IngredientForm, type Ingredient } from '@/components/ingredient-form'
import { ResultDialog } from '@/components/result-dialog'
import { throwIfError, thaiError } from '@/lib/db'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.ingredients

export default function IngredientsPage() {
  const [items, setItems] = useState<Ingredient[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState<'new' | string | null>(null)
  const [toArchive, setToArchive] = useState<Ingredient | null>(null)
  const [archivedName, setArchivedName] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const { data, error } = await createClient()
        .from('ingredients')
        .select('id,name,base_unit,default_zone,reorder_point,expiry_warn_days,default_shelf_life_days,purchase_units(id,name,factor)')
        .eq('archived', false)
        .order('name')
      throwIfError(error)
      setItems(data as unknown as Ingredient[])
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
    const { error } = await createClient().from('ingredients').update({ archived: true }).eq('id', toArchive.id)
    throwIfError(error)
    setArchivedName(toArchive.name)
    setToArchive(null)
    if (form === toArchive.id) setForm(null)
    await load()
  }

  const editing = form && form !== 'new' ? items?.find((i) => i.id === form) : undefined

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t.heading}</h1>
        {form === null && <Button onClick={() => { setNotice(null); setForm('new') }}>{t.addButton}</Button>}
      </div>

      {form === 'new' && (
        <IngredientForm key="new" onSaved={(w) => { setForm(null); setNotice(w ?? null); void load() }} onUnitsChanged={load} onCancel={() => setForm(null)} />
      )}
      {editing && (
        <IngredientForm key={editing.id} ingredient={editing} onSaved={() => { setForm(null); void load() }} onUnitsChanged={load} onCancel={() => setForm(null)} />
      )}

      {notice && <p role="alert" className="rounded-lg border border-destructive/50 p-3 text-sm text-destructive">{notice}</p>}
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {items === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {items && items.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}
      {items && items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">{t.colName}</th>
                <th className="p-2 font-medium">{t.colBaseUnit}</th>
                <th className="p-2 font-medium">{t.colZone}</th>
                <th className="p-2 font-medium">{t.colReorder}</th>
                <th className="p-2 font-medium">{t.colWarnDays}</th>
                <th className="p-2 font-medium">{t.colPurchaseUnits}</th>
                <th className="p-2 font-medium">{t.colActions}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-t">
                  <td className="p-2">{i.name}</td>
                  <td className="p-2">{th.units[i.base_unit]}</td>
                  <td className="p-2">{i.default_zone ? th.storage[i.default_zone] : th.common.none}</td>
                  <td className="p-2">{i.reorder_point ?? th.common.none}</td>
                  <td className="p-2">{i.expiry_warn_days}</td>
                  <td className="p-2">
                    {i.purchase_units.length === 0
                      ? th.common.none
                      : i.purchase_units.map((u) => t.unitLabel(u.name, u.factor, th.units[i.base_unit])).join(', ')}
                  </td>
                  <td className="p-2">
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" aria-label={`${th.common.edit} ${i.name}`} onClick={() => setForm(i.id)}>{th.common.edit}</Button>
                      <Button variant="destructive" size="sm" aria-label={`${t.archive} ${i.name}`} onClick={() => setToArchive(i)}>{t.archive}</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={toArchive !== null}
        title={t.archiveTitle}
        message={toArchive ? t.archiveMessage(toArchive.name) : ''}
        confirmLabel={t.archive}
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
