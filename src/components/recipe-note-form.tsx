'use client'

import { useState } from 'react'
import { Icon } from '@/components/icon'
import { notify } from '@/components/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { rpc, thaiError } from '@/lib/db'
import { toRpcLines, validateNoteLine, type NoteLineErrors, type NoteLineInput } from '@/lib/recipe-note'
import { th } from '@/lib/th'

const t = th.recipeNotes
const OTHER = '__other__'
const UNIT_NAMES = t.unitNames as readonly string[]
const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

/** Unit dropdown: common cooking units, empty for "no unit", and "other" that reveals a text input (also used for old free-text values). */
function UnitSelect({ id, value, onChange }: { id: string; value: string; onChange(unit: string): void }) {
  const [other, setOther] = useState(value !== '' && !UNIT_NAMES.includes(value))
  return (
    <>
      <select
        id={id}
        className={selectClass}
        value={other ? OTHER : value}
        onChange={(e) => {
          const v = e.target.value
          setOther(v === OTHER)
          onChange(v === OTHER ? '' : v)
        }}
      >
        <option value="">{t.unitPick}</option>
        {t.unitNames.map((n) => <option key={n} value={n}>{n}</option>)}
        <option value={OTHER}>{t.unitOther}</option>
      </select>
      {other && <Input aria-label={t.unitCustomName} placeholder={t.unitCustomName} value={value} onChange={(e) => onChange(e.target.value)} />}
    </>
  )
}

export type RecipeNoteFormValue = {
  id: string | null
  name: string
  note: string
  lines: { ingredient_name: string; qty: number | null; unit: string | null }[]
}

type Line = NoteLineInput & { key: number }

/** One-step form: the dish name, an optional remark and the free-text lines are saved together through save_recipe_note. */
export function RecipeNoteForm({ initial, onDone, onCancel }: {
  initial: RecipeNoteFormValue
  onDone(): void
  onCancel(): void
}) {
  const [name, setName] = useState(initial.name)
  const [note, setNote] = useState(initial.note)
  const [lines, setLines] = useState<Line[]>(
    initial.lines.length > 0
      ? initial.lines.map((l, i) => ({ key: i, ingredient_name: l.ingredient_name, qty: l.qty === null ? '' : String(l.qty), unit: l.unit ?? '' }))
      : [{ key: 0, ingredient_name: '', qty: '', unit: '' }],
  )
  const [nextKey, setNextKey] = useState(Math.max(initial.lines.length, 1))
  const [nameError, setNameError] = useState<string | null>(null)
  const [lineErrors, setLineErrors] = useState<Record<number, NoteLineErrors>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const update = (key: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  function addLine() {
    setLines((prev) => [...prev, { key: nextKey, ingredient_name: '', qty: '', unit: '' }])
    setNextKey(nextKey + 1)
  }

  function validate(): boolean {
    const errs: Record<number, NoteLineErrors> = {}
    for (const l of lines) {
      const e = validateNoteLine(l)
      if (Object.keys(e).length > 0) errs[l.key] = e
    }
    const nErr = name.trim() === '' ? t.valName : null
    setNameError(nErr)
    setLineErrors(errs)
    return nErr === null && Object.keys(errs).length === 0
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (saving || lines.length === 0 || !validate()) return
    setSaving(true)
    setServerError(null)
    try {
      await rpc('save_recipe_note', {
        p_note_id: initial.id,
        p_name: name.trim(),
        p_note: note.trim() === '' ? null : note.trim(),
        p_lines: toRpcLines(lines),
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
        <Label htmlFor="rn-name">{t.fieldName}</Label>
        <Input id="rn-name" value={name} onChange={(e) => setName(e.target.value)} />
        {nameError && <p role="alert" className="text-sm text-destructive">{nameError}</p>}
      </div>
      <div className="space-y-1">
        <Label htmlFor="rn-note">{t.fieldNote}</Label>
        <Input id="rn-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t.linesHeading}</legend>
        {lines.map((l, idx) => {
          const err = lineErrors[l.key] ?? {}
          return (
            <div key={l.key} className="grid items-start gap-2 rounded-lg bg-muted/50 p-2 sm:grid-cols-[2fr_1fr_1fr_auto]" data-testid="note-line">
              <div className="space-y-1">
                <Label htmlFor={`rn-ing-${l.key}`}>{t.fieldIngredient}</Label>
                <Input id={`rn-ing-${l.key}`} value={l.ingredient_name} onChange={(e) => update(l.key, { ingredient_name: e.target.value })} />
                {err.ingredient && <p role="alert" className="text-sm text-destructive">{err.ingredient}</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor={`rn-qty-${l.key}`}>{t.fieldQty}</Label>
                <Input id={`rn-qty-${l.key}`} inputMode="decimal" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} />
                {err.qty && <p role="alert" className="text-sm text-destructive">{err.qty}</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor={`rn-unit-${l.key}`}>{t.fieldUnit}</Label>
                <UnitSelect id={`rn-unit-${l.key}`} value={l.unit} onChange={(unit) => update(l.key, { unit })} />
              </div>
              <Button type="button" variant="outline" size="sm" className="sm:mt-6" aria-label={`${t.removeLine} ${idx + 1}`} onClick={() => setLines((prev) => prev.filter((o) => o.key !== l.key))}>
                <Icon name="trash" />
                {th.common.delete}
              </Button>
            </div>
          )
        })}
        <Button type="button" variant="outline" size="sm" onClick={addLine}><Icon name="plus-lg" />{t.addLine}</Button>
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
