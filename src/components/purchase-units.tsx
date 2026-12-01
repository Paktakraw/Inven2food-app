'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FactorHint, UnitNameField, isBaseUnitName } from '@/components/unit-name-field'
import { Label } from '@/components/ui/label'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ResultDialog } from '@/components/result-dialog'
import { notify } from '@/components/notify'
import { throwIfError, thaiError } from '@/lib/db'
import { unitSchema } from '@/lib/ingredient-schema'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.ingredients

export type PurchaseUnit = { id: string; name: string; factor: number }

/** Add, edit and delete purchase units of one existing ingredient. */
export function PurchaseUnits({ ingredientId, units, baseUnit, onChanged }: {
  ingredientId: string
  units: PurchaseUnit[]
  baseUnit: string
  onChanged(): void
}) {
  const [editingId, setEditingId] = useState<string | 'new' | null>(null)
  const [name, setName] = useState('')
  const [factor, setFactor] = useState('1')
  const [factorTouched, setFactorTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toDelete, setToDelete] = useState<PurchaseUnit | null>(null)
  const [deleted, setDeleted] = useState<string | null>(null)

  function startEdit(u: PurchaseUnit | null) {
    setEditingId(u ? u.id : 'new')
    setName(u ? u.name : '')
    setFactor(u ? String(u.factor) : '1')
    setFactorTouched(u !== null)
    setError(null)
  }

  async function save() {
    const parsed = unitSchema.safeParse({ name, factor })
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const sb = createClient()
      const row = { name: parsed.data.name, factor: Number(parsed.data.factor) }
      if (editingId === 'new') {
        throwIfError((await sb.from('purchase_units').insert({ ...row, ingredient_id: ingredientId })).error)
        notify(t.toastUnitAdded)
      } else {
        throwIfError((await sb.from('purchase_units').update(row).eq('id', editingId!)).error)
        notify(t.toastUnitSaved)
      }
      setEditingId(null)
      onChanged()
    } catch (e) {
      setError(thaiError(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!toDelete) return
    // 23503 = foreign key violation: a lot or shopping item still references this unit.
    const { error: err } = await createClient().from('purchase_units').delete().eq('id', toDelete.id)
    throwIfError(err, { '23503': 'UNIT_IN_USE' })
    setDeleted(toDelete.name)
    setToDelete(null)
    onChanged()
  }

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{t.unitsHeading}</h3>
      {units.length === 0 && editingId === null && <p className="text-sm text-muted-foreground">{t.unitsEmpty}</p>}
      <ul className="space-y-1">
        {units.map((u) => (
          <li key={u.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{t.unitLabel(u.name, u.factor, th.units[baseUnit as keyof typeof th.units])}</span>
            <Button type="button" variant="outline" size="sm" aria-label={`${t.unitEditAria} ${u.name}`} onClick={() => startEdit(u)}>{th.common.edit}</Button>
            <Button type="button" variant="destructive" size="sm" aria-label={`${t.unitDeleteAria} ${u.name}`} onClick={() => setToDelete(u)}>{th.common.delete}</Button>
          </li>
        ))}
      </ul>
      {editingId === null ? (
        <Button type="button" variant="outline" size="sm" onClick={() => startEdit(null)}>{t.unitAdd}</Button>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <UnitNameField
            key={editingId}
            id="pu-name"
            value={name}
            onChange={(n) => {
              setName(n)
              // Never overwrite a factor the user typed; only reset to 1 for the ingredient's own base unit.
              if (!factorTouched && isBaseUnitName(n, baseUnit as keyof typeof th.units)) setFactor('1')
            }}
          />
          <div className="space-y-1">
            <Label htmlFor="pu-factor">{t.unitFactor}</Label>
            <Input id="pu-factor" inputMode="decimal" aria-describedby="pu-factor-hint" value={factor} onChange={(e) => { setFactor(e.target.value); setFactorTouched(true) }} />
            <FactorHint id="pu-factor-hint" unitName={name} baseUnit={baseUnit as keyof typeof th.units} />
          </div>
          <Button type="button" size="sm" disabled={busy} onClick={save}>{busy ? th.common.saving : t.unitSave}</Button>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { setEditingId(null); setError(null) }}>{th.common.cancel}</Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ConfirmDialog
        open={toDelete !== null}
        title={t.unitDeleteTitle}
        message={toDelete ? t.unitDeleteMessage(toDelete.name) : ''}
        confirmLabel={th.common.delete}
        cancelLabel={th.common.cancel}
        destructive
        onConfirm={remove}
        onCancel={() => setToDelete(null)}
      />
      <ResultDialog
        open={deleted !== null}
        title={t.unitDeleteDoneTitle}
        message={deleted ? t.unitDeleteDoneMessage(deleted) : ''}
        okLabel={th.common.ok}
        onClose={() => setDeleted(null)}
      />
    </section>
  )
}
