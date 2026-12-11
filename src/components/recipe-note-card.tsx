import { Icon } from '@/components/icon'
import { Button } from '@/components/ui/button'
import { describeNoteLine } from '@/lib/recipe-note'
import { th } from '@/lib/th'

const t = th.recipeNotes

export type RecipeNoteRow = {
  id: string
  name: string
  note: string | null
  recipe_note_lines: { position: number; ingredient_name: string; qty: number | null; unit: string | null }[]
}

/** One saved recipe note: the dish name, its remark and the ingredient lines, with edit and delete. */
export function RecipeNoteCard({ row, onEdit, onDelete }: { row: RecipeNoteRow; onEdit(): void; onDelete(): void }) {
  const lines = [...row.recipe_note_lines].sort((a, b) => a.position - b.position)
  return (
    <li className="rounded-xl border p-3" data-testid={`recipe-note-${row.name}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-medium">{row.name}</span>
        <span className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" aria-label={`${t.editButton} ${row.name}`} onClick={onEdit}><Icon name="pencil-square" />{t.editButton}</Button>
          <Button variant="destructive" size="sm" aria-label={`${t.deleteButton} ${row.name}`} onClick={onDelete}><Icon name="trash" />{t.deleteButton}</Button>
        </span>
      </div>
      <section className="mt-2 text-sm">
        <h3 className="font-medium">{t.linesHeading}</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {lines.map((l) => <li key={l.position}>{describeNoteLine(l)}</li>)}
        </ul>
      </section>
      {row.note && <p className="mt-2 text-sm text-muted-foreground">{t.noteLabel(row.note)}</p>}
    </li>
  )
}
