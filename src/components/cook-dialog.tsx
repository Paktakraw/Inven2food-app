'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { notify } from '@/components/notify'
import { DbError, rpc, thaiError } from '@/lib/db'
import { formatQty, type Unit } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.menus

export type DialogMenu = { id: string; name: string }
export type IngredientInfo = { id: string; name: string; base_unit: Unit }
type Short = { ingredient_id: string; short_qty: number }

const validPlates = (s: string) => s.trim() !== '' && Number.isFinite(Number(s)) && Number(s) > 0

/** Native modal opened on mount. The parent unmounts it in onClose (Esc, cancel or success), which closes it. */
function Shell({ title, onClose, children }: { title: string; onClose(): void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border bg-card p-5 text-card-foreground backdrop:bg-black/60"
    >
      <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
      {children}
    </dialog>
  )
}

/** Record cooking: plates + note, deducts stock through record_cooking. */
export function CookDialog({ menu, ingredients, onClose, onDone }: {
  menu: DialogMenu
  ingredients: IngredientInfo[]
  onClose(): void
  onDone(): void
}) {
  const [plates, setPlates] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shorts, setShorts] = useState<Short[]>([])
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!validPlates(plates)) {
      setError(t.valPlates)
      setShorts([])
      return
    }
    setBusy(true)
    setError(null)
    setShorts([])
    try {
      await rpc('record_cooking', { p_menu_id: menu.id, p_qty: Number(plates), p_note: note.trim() === '' ? null : note.trim() })
    } catch (err) {
      setError(thaiError(err))
      if (err instanceof DbError && err.code === 'INSUFFICIENT_STOCK') {
        // The failed call changed nothing; ask which ingredients are short so the owner can see them.
        const { data } = await createClient().rpc('menu_shortage', { p_menu_id: menu.id, p_qty: Number(plates) })
        setShorts(((data ?? []) as Short[]).map((s) => ({ ingredient_id: s.ingredient_id, short_qty: Number(s.short_qty) })))
      }
      setBusy(false)
      return
    }
    onClose()
    onDone()
    notify(t.toastCooked)
  }

  return (
    <Shell title={t.cookTitle(menu.name)} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} noValidate className="mt-3 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="cook-plates">{t.fieldPlates}</Label>
            <Input id="cook-plates" inputMode="decimal" autoFocus value={plates} onChange={(e) => setPlates(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cook-note">{t.fieldNote}</Label>
            <Input id="cook-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {shorts.length > 0 && (
            <div className="text-sm">
              <p className="font-medium">{t.shortageListHeading}</p>
              <ul className="list-disc pl-5" data-testid="shortage-list">
                {shorts.map((s) => {
                  const ing = ingredients.find((i) => i.id === s.ingredient_id)
                  return <li key={s.ingredient_id}>{t.shortageLine(ing?.name ?? '', ing ? formatQty(s.short_qty, ing.base_unit) : String(s.short_qty))}</li>
                })}
              </ul>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{th.common.cancel}</Button>
            <Button type="submit" disabled={busy}>{busy ? th.common.saving : t.submitCook}</Button>
          </div>
        </form>
    </Shell>
  )
}

/**
 * Add what is missing for N plates to the shopping list: one shopping_items row per short ingredient,
 * source 'planned_menu', planned_qty in the ingredient's base unit.
 */
export function ShortageDialog({ menu, onClose }: { menu: DialogMenu; onClose(): void }) {
  const [plates, setPlates] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setInfo(null)
    if (!validPlates(plates)) {
      setError(t.valPlates)
      return
    }
    setBusy(true)
    setError(null)
    let count = 0
    try {
      const shorts = await rpc<Short[] | null>('menu_shortage', { p_menu_id: menu.id, p_qty: Number(plates) })
      const rows = (shorts ?? []).map((s) => ({ ingredient_id: s.ingredient_id, planned_qty: Number(s.short_qty), source: 'planned_menu' as const }))
      if (rows.length === 0) {
        setInfo(t.shortageNone)
        setBusy(false)
        return
      }
      const { error: insErr } = await createClient().from('shopping_items').insert(rows)
      if (insErr) throw new DbError('UNKNOWN')
      count = rows.length
    } catch (err) {
      setError(thaiError(err))
      setBusy(false)
      return
    }
    onClose()
    notify(t.toastShortage(count))
  }

  return (
    <Shell title={t.shortageTitle(menu.name)} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} noValidate className="mt-3 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="short-plates">{t.fieldPlatesWanted}</Label>
            <Input id="short-plates" inputMode="decimal" autoFocus value={plates} onChange={(e) => setPlates(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {info && <p role="status" className="text-sm text-muted-foreground">{info}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{th.common.cancel}</Button>
            <Button type="submit" disabled={busy}>{busy ? th.common.working : t.submitShortage}</Button>
          </div>
        </form>
    </Shell>
  )
}
