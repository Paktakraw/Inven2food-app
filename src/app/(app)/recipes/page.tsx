'use client'

import { useCallback, useEffect, useState } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Icon } from '@/components/icon'
import { RecipeNoteCard, type RecipeNoteRow } from '@/components/recipe-note-card'
import { RecipeNoteForm, type RecipeNoteFormValue } from '@/components/recipe-note-form'
import { ResultDialog } from '@/components/result-dialog'
import { Button } from '@/components/ui/button'
import { throwIfError, thaiError } from '@/lib/db'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.recipeNotes

export default function RecipeNotesPage() {
  const [rows, setRows] = useState<RecipeNoteRow[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState<RecipeNoteFormValue | null>(null)
  const [toDelete, setToDelete] = useState<RecipeNoteRow | null>(null)
  const [deletedName, setDeletedName] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const { data, error } = await createClient()
        .from('recipe_notes')
        .select('id,name,note,recipe_note_lines(position,ingredient_name,qty,unit)')
        .order('name')
      throwIfError(error)
      setRows(
        ((data ?? []) as unknown as RecipeNoteRow[]).map((r) => ({
          ...r,
          recipe_note_lines: r.recipe_note_lines.map((l) => ({ ...l, qty: l.qty === null ? null : Number(l.qty) })),
        })),
      )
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

  async function remove() {
    if (!toDelete) return
    // Notes never feed stock, so a note is deleted outright (its lines go with it).
    const { error } = await createClient().from('recipe_notes').delete().eq('id', toDelete.id)
    throwIfError(error)
    setDeletedName(toDelete.name)
    setToDelete(null)
    await load()
  }

  function edit(r: RecipeNoteRow) {
    setForm({
      id: r.id,
      name: r.name,
      note: r.note ?? '',
      lines: [...r.recipe_note_lines].sort((a, b) => a.position - b.position),
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">{t.heading}</h1>
        <Button className="ml-auto" disabled={form !== null || rows === null} onClick={() => setForm({ id: null, name: '', note: '', lines: [] })}><Icon name="plus-lg" />{t.addButton}</Button>
      </div>
      <p className="text-sm text-muted-foreground">{t.intro}</p>
      {loadError && <p role="alert" className="text-sm text-destructive">{t.loadFailed}: {loadError}</p>}
      {rows === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {form && (
        <RecipeNoteForm
          key={form.id ?? 'new'}
          initial={form}
          onDone={() => { setForm(null); void load() }}
          onCancel={() => setForm(null)}
        />
      )}
      {rows && rows.length === 0 && !form && <p className="text-sm text-muted-foreground">{t.empty}</p>}
      <ul className="space-y-3">
        {(rows ?? []).map((r) => (
          <RecipeNoteCard key={r.id} row={r} onEdit={() => edit(r)} onDelete={() => setToDelete(r)} />
        ))}
      </ul>

      <ConfirmDialog
        open={toDelete !== null}
        title={t.deleteTitle}
        message={toDelete ? t.deleteMessage(toDelete.name) : ''}
        confirmLabel={t.deleteButton}
        confirmIcon="trash"
        cancelLabel={th.common.cancel}
        destructive
        onConfirm={remove}
        onCancel={() => setToDelete(null)}
      />
      <ResultDialog
        open={deletedName !== null}
        title={t.deleteDoneTitle}
        message={deletedName ? t.deleteDoneMessage(deletedName) : ''}
        okLabel={th.common.ok}
        onClose={() => setDeletedName(null)}
      />
    </div>
  )
}
