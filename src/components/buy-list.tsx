'use client'

import { Icon } from '@/components/icon'
import { useState } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { notify } from '@/components/notify'
import { ResultDialog } from '@/components/result-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { UnitNameField } from '@/components/unit-name-field'
import { buyListSchema } from '@/lib/buy-list-schema'
import { DUPLICATE_NAME_PG, DbError, rpc, thaiError, throwIfError } from '@/lib/db'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.buyList

export type BuyItem = { id: string; name: string; unit_name: string | null; ticked: boolean; ingredient_id: string | null }

/** Un-ticked first, then ticked; each group keeps the order the rows were added in. */
export function sortBuyItems<T extends { ticked: boolean; created_at?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => Number(a.ticked) - Number(b.ticked) || (a.created_at ?? '').localeCompare(b.created_at ?? ''))
}

/** The add form: a name and, optionally, the purchase unit name. */
export function AddBuyItemForm({ onAdded }: { onAdded(): void }) {
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const parsed = buyListSchema.safeParse({ name, unit_name: unit })
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { error: dbError } = await createClient()
        .from('buy_list_items')
        .insert({ name: parsed.data.name, unit_name: parsed.data.unit_name === '' ? null : parsed.data.unit_name })
      throwIfError(dbError, DUPLICATE_NAME_PG)
      setName('')
      setUnit('')
      notify(t.toastAdded)
      onAdded()
    } catch (err) {
      setError(thaiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border p-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="bl-name">{t.fieldName}</Label>
          <Input id="bl-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!error} />
        </div>
        <UnitNameField id="bl-unit" value={unit} onChange={setUnit} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy}><Icon name="plus-lg" />{t.addButton}</Button>
    </form>
  )
}

/** One row: tick box, name (struck through when bought), unit, rename, and delete or archive. */
export function BuyListRow({ item, onChanged }: { item: BuyItem; onChanged(): void }) {
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState(item.name)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [doneMessage, setDoneMessage] = useState<string | null>(null)
  const [rowError, setRowError] = useState<string | null>(null)
  // Shown at once when the box is clicked; ignored as soon as the list reloads with a different saved value.
  const [pending, setPending] = useState<{ value: boolean; base: boolean } | null>(null)
  const ticked = pending !== null && pending.base === item.ticked ? pending.value : item.ticked
  const archiveMode = item.ingredient_id !== null

  async function tick(checked: boolean) {
    setRowError(null)
    setPending({ value: checked, base: item.ticked })
    try {
      const { error } = await createClient()
        .from('buy_list_items')
        .update({ ticked: checked, ticked_at: checked ? new Date().toISOString() : null })
        .eq('id', item.id)
      throwIfError(error)
      onChanged()
    } catch (err) {
      setPending(null)
      setRowError(thaiError(err))
    }
  }

  async function rename(e: React.FormEvent) {
    e.preventDefault()
    setRenameError(null)
    try {
      await rpc('rename_item', { p_item_id: item.id, p_name: newName })
      setRenaming(false)
      notify(t.toastRenamed)
      onChanged()
    } catch (err) {
      setRenameError(thaiError(err))
    }
  }

  async function remove() {
    if (archiveMode) {
      await rpc('archive_item', { p_item_id: item.id })
    } else {
      // Only while the item has never been checked in. Another tab may have done that since this list was
      // loaded; then nothing is deleted, the list reloads and the row offers "เก็บถาวร" instead.
      const { data, error } = await createClient()
        .from('buy_list_items')
        .delete()
        .eq('id', item.id)
        .is('ingredient_id', null)
        .select('id')
      throwIfError(error)
      if (!data || data.length === 0) {
        onChanged()
        throw new DbError('NOT_FOUND')
      }
    }
    setConfirming(false)
    setDoneMessage(archiveMode ? t.archiveDoneMessage(item.name) : t.deleteDoneMessage(item.name))
  }

  const actionLabel = archiveMode ? t.archiveButton : t.deleteButton

  return (
    <li className="rounded-xl border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="checkbox"
          className="size-5"
          checked={ticked}
          aria-label={t.tickAria(item.name)}
          onChange={(e) => void tick(e.target.checked)}
        />
        <span className={ticked ? 'font-medium text-muted-foreground line-through' : 'font-medium'}>{item.name}</span>
        {item.unit_name && <span className="text-sm text-muted-foreground">{t.unitLabel(item.unit_name)}</span>}
        <span className="ml-auto flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => { setNewName(item.name); setRenameError(null); setRenaming((v) => !v) }}>
            <Icon name="pencil" />
            {t.renameButton}
          </Button>
          <Button type="button" variant={archiveMode ? 'danger' : 'destructive'} size="sm" onClick={() => setConfirming(true)}><Icon name={archiveMode ? 'archive' : 'trash'} />{actionLabel}</Button>
        </span>
      </div>
      {rowError && <p role="alert" className="mt-2 text-sm text-destructive">{rowError}</p>}
      {renaming && (
        <form onSubmit={rename} className="mt-3 flex flex-wrap items-center gap-2" noValidate>
          <Input aria-label={t.renameTitle(item.name)} value={newName} onChange={(e) => setNewName(e.target.value)} className="max-w-xs" />
          <Button type="submit" size="sm"><Icon name="check-lg" />{t.renameSubmit}</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setRenaming(false)}><Icon name="x-lg" />{th.common.cancel}</Button>
          {renameError && <p role="alert" className="w-full text-sm text-destructive">{renameError}</p>}
        </form>
      )}
      <ConfirmDialog
        open={confirming}
        title={archiveMode ? t.archiveTitle : t.deleteTitle}
        message={archiveMode ? t.archiveMessage(item.name) : t.deleteMessage(item.name)}
        confirmLabel={actionLabel}
        confirmIcon={archiveMode ? 'archive' : 'trash'}
        cancelLabel={th.common.cancel}
        destructive
        onConfirm={remove}
        onCancel={() => setConfirming(false)}
      />
      <ResultDialog
        open={doneMessage !== null}
        title={archiveMode ? t.archiveDoneTitle : t.deleteDoneTitle}
        message={doneMessage ?? ''}
        okLabel={th.common.ok}
        onClose={() => { setDoneMessage(null); onChanged() }}
      />
    </li>
  )
}
