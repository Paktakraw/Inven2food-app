'use client'

import { useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { notify } from '@/components/notify'
import { FactorHint, UnitNameField, isBaseUnitName } from '@/components/unit-name-field'
import { PurchaseUnits, type PurchaseUnit } from '@/components/purchase-units'
import { throwIfError, thaiError } from '@/lib/db'
import { ingredientSchema, toPayload, zodResolver, type IngredientFormValues } from '@/lib/ingredient-schema'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.ingredients

export type Ingredient = {
  id: string
  name: string
  base_unit: 'g' | 'ml' | 'piece'
  default_zone: 'freezer' | 'fridge' | 'dry' | null
  reorder_point: number | null
  expiry_warn_days: number
  default_shelf_life_days: number | null
  purchase_units: PurchaseUnit[]
}

const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p id={`${id}-err`} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

/** Add (no ingredient) or edit (with ingredient) form; edit mode also manages purchase units. */
export function IngredientForm({ ingredient, onSaved, onUnitsChanged, onCancel }: {
  ingredient?: Ingredient
  onSaved(warning?: string): void
  onUnitsChanged(): void
  onCancel(): void
}) {
  // True once the user typed the first-unit factor; the form remounts on open, so it resets.
  const factorTouched = useRef(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm<IngredientFormValues>({
    resolver: zodResolver<IngredientFormValues>(ingredientSchema),
    defaultValues: {
      name: ingredient?.name ?? '',
      base_unit: ingredient?.base_unit ?? 'g',
      default_zone: ingredient?.default_zone ?? '',
      reorder_point: ingredient?.reorder_point != null ? String(ingredient.reorder_point) : '',
      expiry_warn_days: String(ingredient?.expiry_warn_days ?? 3),
      default_shelf_life_days: ingredient?.default_shelf_life_days != null ? String(ingredient.default_shelf_life_days) : '',
      unit_name: '',
      unit_factor: '1',
    },
  })
  const factorReg = register('unit_factor')
  const baseUnit = useWatch({ control, name: 'base_unit' })
  const unitNameValue = useWatch({ control, name: 'unit_name' })

  async function onSubmit(v: IngredientFormValues) {
    setServerError(null)
    const sb = createClient()
    if (ingredient) {
      try {
        // base_unit is never changed after creation (it would invalidate stock and factors).
        const { base_unit: _unused, ...payload } = toPayload(v)
        void _unused
        throwIfError((await sb.from('ingredients').update(payload).eq('id', ingredient.id)).error)
      } catch (e) {
        setServerError(thaiError(e))
        return
      }
      notify(t.toastSaved)
      onSaved()
      return
    }
    let id: string
    try {
      const { data, error } = await sb.from('ingredients').insert(toPayload(v)).select('id').single()
      throwIfError(error)
      id = data!.id
    } catch (e) {
      setServerError(thaiError(e))
      return
    }
    // The ingredient now exists: always leave add mode so saving again can never create a duplicate.
    notify(t.toastCreated)
    let warning: string | undefined
    if (v.unit_name.trim() !== '') {
      try {
        const unit = { ingredient_id: id, name: v.unit_name.trim(), factor: Number(v.unit_factor) }
        throwIfError((await sb.from('purchase_units').insert(unit)).error)
      } catch (e) {
        warning = `${t.unitNotSaved} ${thaiError(e)}`
      }
    }
    onSaved(warning)
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">{ingredient ? t.formEditTitle : t.formAddTitle}</h2>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="f-name" label={t.fieldName} error={errors.name?.message}>
            <Input id="f-name" aria-invalid={!!errors.name} {...register('name')} />
          </Field>
          <Field id="f-base" label={t.fieldBaseUnit} error={errors.base_unit?.message}>
            <select id="f-base" className={selectClass} disabled={!!ingredient} aria-describedby={ingredient ? 'f-base-hint' : undefined} {...register('base_unit')}>
              {(Object.keys(th.units) as (keyof typeof th.units)[]).map((u) => <option key={u} value={u}>{th.units[u]}</option>)}
            </select>
            {ingredient && <p id="f-base-hint" className="text-xs text-muted-foreground">{t.baseUnitLocked}</p>}
          </Field>
          <Field id="f-zone" label={t.fieldZone}>
            <select id="f-zone" className={selectClass} {...register('default_zone')}>
              <option value="">{th.common.none}</option>
              {(Object.keys(th.storage) as (keyof typeof th.storage)[]).map((z) => <option key={z} value={z}>{th.storage[z]}</option>)}
            </select>
          </Field>
          <Field id="f-reorder" label={t.fieldReorder} error={errors.reorder_point?.message}>
            <Input id="f-reorder" inputMode="decimal" aria-invalid={!!errors.reorder_point} {...register('reorder_point')} />
          </Field>
          <Field id="f-warn" label={t.fieldWarnDays} error={errors.expiry_warn_days?.message}>
            <Input id="f-warn" inputMode="numeric" aria-invalid={!!errors.expiry_warn_days} {...register('expiry_warn_days')} />
          </Field>
          <Field id="f-shelf" label={t.fieldShelfLife} error={errors.default_shelf_life_days?.message}>
            <Input id="f-shelf" inputMode="numeric" aria-invalid={!!errors.default_shelf_life_days} {...register('default_shelf_life_days')} />
          </Field>
        </div>
        {!ingredient && (
          <fieldset className="space-y-2 rounded-lg border p-3">
            <legend className="px-1 text-sm text-muted-foreground">{t.firstUnitLegend}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Controller
                control={control}
                name="unit_name"
                render={({ field }) => (
                  <UnitNameField
                    id="f-uname"
                    value={field.value}
                    error={errors.unit_name?.message}
                    onChange={(n) => {
                      field.onChange(n)
                      // Reset to 1 for the base unit's own name, never over a factor the user edited.
                      if (!factorTouched.current && isBaseUnitName(n, baseUnit)) setValue('unit_factor', '1')
                    }}
                  />
                )}
              />
              <Field id="f-ufactor" label={t.unitFactor} error={errors.unit_factor?.message}>
                <Input id="f-ufactor" inputMode="decimal" aria-invalid={!!errors.unit_factor} aria-describedby="f-ufactor-hint" {...factorReg} onChange={(e) => { factorTouched.current = true; void factorReg.onChange(e) }} />
                <FactorHint id="f-ufactor-hint" unitName={unitNameValue} baseUnit={baseUnit} />
              </Field>
            </div>
          </fieldset>
        )}
        {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={isSubmitting}>{isSubmitting ? th.common.saving : th.common.save}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>{ingredient ? th.common.close : th.common.cancel}</Button>
        </div>
      </form>
      {ingredient && (
        <PurchaseUnits ingredientId={ingredient.id} units={ingredient.purchase_units} baseUnit={ingredient.base_unit} onChanged={onUnitsChanged} />
      )}
    </div>
  )
}
