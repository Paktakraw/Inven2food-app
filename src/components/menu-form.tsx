'use client'

import { Icon } from '@/components/icon'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { notify } from '@/components/notify'
import { rpc, thaiError } from '@/lib/db'
import type { Unit } from '@/lib/format'
import { th } from '@/lib/th'

const t = th.menus

const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export type MenuIngredient = { id: string; name: string; base_unit: Unit }
export type MenuFormValue = {
  id: string | null
  name: string
  /** How many plates one batch of the recipe makes; line quantities are for the whole batch. */
  batch_size: number
  lines: { ingredient_id: string; qty: number; yield_pct: number }[]
}

type Line = { key: number; ingredient_id: string; qty: string; yield: string }
type LineErrors = { ingredient?: string; qty?: string }

const isNum = (s: string) => s.trim() !== '' && Number.isFinite(Number(s))

/** One-step form: menu name and recipe lines are saved together through save_menu. */
export function MenuForm({ initial, ingredients, onDone, onCancel }: {
  initial: MenuFormValue
  ingredients: MenuIngredient[]
  onDone(): void
  onCancel(): void
}) {
  const [name, setName] = useState(initial.name)
  const [batch, setBatch] = useState(String(initial.batch_size))
  const [batchError, setBatchError] = useState<string | null>(null)
  const [nextKey, setNextKey] = useState(initial.lines.length)
  const [lines, setLines] = useState<Line[]>(
    initial.lines.map((l, i) => ({ key: i, ingredient_id: l.ingredient_id, qty: String(l.qty), yield: String(l.yield_pct) })),
  )
  const [nameError, setNameError] = useState<string | null>(null)
  const [lineErrors, setLineErrors] = useState<Record<number, LineErrors>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function update(key: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  function addLine() {
    setLines((prev) => [...prev, { key: nextKey, ingredient_id: '', qty: '', yield: '100' }])
    setNextKey(nextKey + 1)
  }

  function validate(): boolean {
    const errs: Record<number, LineErrors> = {}
    for (const l of lines) {
      const e: LineErrors = {}
      if (l.ingredient_id === '') e.ingredient = t.valIngredient
      if (!isNum(l.qty) || Number(l.qty) <= 0) e.qty = t.valQty
      if (Object.keys(e).length > 0) errs[l.key] = e
    }
    const nErr = name.trim() === '' ? t.valName : null
    const bErr = !isNum(batch) || Number(batch) <= 0 ? t.valBatch : null
    setNameError(nErr)
    setBatchError(bErr)
    setLineErrors(errs)
    return nErr === null && bErr === null && Object.keys(errs).length === 0
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (saving || lines.length === 0 || !validate()) return
    setSaving(true)
    setServerError(null)
    try {
      await rpc('save_menu', {
        p_menu_id: initial.id,
        p_name: name.trim(),
        p_batch_size: Number(batch),
        p_items: lines.map((l) => ({ ingredient_id: l.ingredient_id, qty_per_batch: Number(l.qty), yield_percent: Number(l.yield) })),
      })
    } catch (err) {
      setServerError(thaiError(err))
      setSaving(false)
      return
    }
    onDone()
    notify(t.toastSaved)
  }

  const title = initial.id ? t.formEditTitle : t.formAddTitle
  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border p-3" aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="space-y-1">
        <Label htmlFor="menu-name">{t.fieldName}</Label>
        <Input id="menu-name" value={name} onChange={(e) => setName(e.target.value)} />
        {nameError && <p role="alert" className="text-sm text-destructive">{nameError}</p>}
      </div>
      <div className="space-y-1">
        <Label htmlFor="menu-batch">{t.fieldBatch}</Label>
        <Input id="menu-batch" inputMode="decimal" value={batch} onChange={(e) => setBatch(e.target.value)} className="max-w-40" />
        {batchError && <p role="alert" className="text-sm text-destructive">{batchError}</p>}
      </div>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t.linesHeading}</legend>
        {lines.map((l, idx) => {
          const ing = ingredients.find((i) => i.id === l.ingredient_id)
          const unit = ing ? th.units[ing.base_unit] : ''
          const taken = new Set(lines.filter((o) => o.key !== l.key).map((o) => o.ingredient_id))
          const err = lineErrors[l.key] ?? {}
          return (
            <div key={l.key} className="grid items-start gap-2 rounded-lg bg-muted/50 p-2 sm:grid-cols-[2fr_1.5fr_1fr_auto]" data-testid="recipe-line">
              <div className="space-y-1">
                <Label htmlFor={`ing-${l.key}`}>{t.fieldIngredient}</Label>
                <select id={`ing-${l.key}`} className={selectClass} value={l.ingredient_id} onChange={(e) => update(l.key, { ingredient_id: e.target.value })}>
                  <option value="">{t.pickIngredient}</option>
                  {ingredients.map((i) => <option key={i.id} value={i.id} disabled={taken.has(i.id)}>{i.name}</option>)}
                </select>
                {err.ingredient && <p role="alert" className="text-sm text-destructive">{err.ingredient}</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor={`qty-${l.key}`}>{t.fieldQty}</Label>
                <Input id={`qty-${l.key}`} inputMode="decimal" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} />
                {err.qty && <p role="alert" className="text-sm text-destructive">{err.qty}</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor={`unit-${l.key}`}>{t.fieldUnit}</Label>
                <Input id={`unit-${l.key}`} readOnly value={unit} placeholder={t.unitPlaceholder} />
              </div>
              <Button type="button" variant="outline" size="sm" className="sm:mt-6" aria-label={`${t.removeLine} ${idx + 1}`} onClick={() => setLines((prev) => prev.filter((o) => o.key !== l.key))}>
                <Icon name="trash" />
                {th.common.delete}
              </Button>
            </div>
          )
        })}
        {ingredients.length === 0 && <p className="text-sm text-muted-foreground">{t.noIngredients}</p>}
        <Button type="button" variant="outline" size="sm" disabled={ingredients.length === 0} onClick={addLine}><Icon name="plus-lg" />{t.addLine}</Button>
        {lines.length === 0 && <p role="alert" className="text-sm text-destructive">{t.noLines}</p>}
      </fieldset>

      {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || lines.length === 0}><Icon name="check-lg" />{saving ? th.common.saving : th.common.save}</Button>
        <Button type="button" variant="outline" onClick={onCancel}><Icon name="x-lg" />{th.common.cancel}</Button>
      </div>
    </form>
  )
}
