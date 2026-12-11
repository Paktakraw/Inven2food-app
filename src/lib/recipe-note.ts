import { th } from './th'

const t = th.recipeNotes

/** One line of the form, as typed (strings). */
export type NoteLineInput = { ingredient_name: string; qty: string; unit: string }
export type NoteLineErrors = { ingredient?: string; qty?: string }

const DECIMAL = /^\d+(\.\d+)?$/

/** A line needs an ingredient name; the quantity is optional but, when given, must be a number above 0. */
export function validateNoteLine(l: NoteLineInput): NoteLineErrors {
  const errors: NoteLineErrors = {}
  if (l.ingredient_name.trim() === '') errors.ingredient = t.valIngredient
  const qty = l.qty.trim()
  if (qty !== '' && (!DECIMAL.test(qty) || Number(qty) <= 0)) errors.qty = t.valQty
  return errors
}

/** The p_lines argument of the SQL function save_recipe_note. */
export function toRpcLines(lines: NoteLineInput[]) {
  return lines.map((l) => ({
    ingredient_name: l.ingredient_name.trim(),
    qty: l.qty.trim() === '' ? null : Number(l.qty),
    unit: l.unit.trim() === '' ? null : l.unit.trim(),
  }))
}

/** Text of a saved line: "name", "name 2" or "name 2 unit". */
export function describeNoteLine(l: { ingredient_name: string; qty: number | null; unit: string | null }): string {
  const parts = [l.ingredient_name]
  if (l.qty !== null) parts.push(String(Number(l.qty.toFixed(4))))
  if (l.unit) parts.push(l.unit)
  return parts.join(' ')
}
