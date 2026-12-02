'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ThaiDateInput } from '@/components/thai-date-input'
import { notify } from '@/components/notify'
import { rpc, thaiError } from '@/lib/db'
import { adjustSchema, dateFromText, openingSchema, type AdjustValues, type OpeningValues } from '@/lib/pantry-schema'
import { zodResolver } from '@/lib/ingredient-schema'
import { th } from '@/lib/th'

const t = th.pantry

const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

type Zone = 'freezer' | 'fridge' | 'dry'
export type StockIngredient = { id: string; name: string; base_unit: 'g' | 'ml' | 'piece'; default_zone: Zone | null }

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

/** Opening stock for one ingredient: creates a lot through add_opening_stock. */
export function OpeningStockForm({ ingredient, onDone, onCancel }: { ingredient: StockIngredient; onDone(): void; onCancel(): void }) {
  const [serverError, setServerError] = useState<string | null>(null)
  const unit = th.units[ingredient.base_unit]
  const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm<OpeningValues>({
    resolver: zodResolver<OpeningValues>(openingSchema),
    defaultValues: { qty: '', unit_cost: '', zone: ingredient.default_zone ?? '', expires_on: null, expires_text: '' },
  })

  async function onSubmit(v: OpeningValues) {
    setServerError(null)
    try {
      await rpc('add_opening_stock', {
        p_ingredient_id: ingredient.id,
        p_qty: Number(v.qty),
        p_unit_cost: Number(v.unit_cost),
        p_expires_on: dateFromText(v.expires_text),
        p_zone: v.zone === '' ? null : v.zone,
      })
    } catch (e) {
      setServerError(thaiError(e))
      return
    }
    onDone()
    notify(t.toastOpening)
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3 rounded-lg border p-3" aria-label={t.openingTitle(ingredient.name)}>
      <h3 className="font-medium">{t.openingTitle(ingredient.name)}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="o-qty" label={t.fieldQty(unit)} error={errors.qty?.message}>
          <Input id="o-qty" inputMode="decimal" {...register('qty')} />
        </Field>
        <Field id="o-cost" label={t.fieldUnitCost(unit)} error={errors.unit_cost?.message}>
          <Input id="o-cost" inputMode="decimal" {...register('unit_cost')} />
        </Field>
        <Field id="o-exp" label={t.fieldExpiry} error={errors.expires_on?.message}>
          <Controller
            control={control}
            name="expires_on"
            render={({ field }) => (
              <ThaiDateInput
                id="o-exp"
                value={field.value}
                onChange={field.onChange}
                onTextChange={(text) => setValue('expires_text', text)}
                invalid={!!errors.expires_on}
              />
            )}
          />
        </Field>
        <Field id="o-zone" label={t.fieldZone}>
          <select id="o-zone" className={selectClass} {...register('zone')}>
            <option value="">{t.zoneNone}</option>
            {(['freezer', 'fridge', 'dry'] as const).map((z) => <option key={z} value={z}>{th.storage[z]}</option>)}
          </select>
        </Field>
      </div>
      {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? th.common.saving : t.submitOpening}</Button>
        <Button type="button" variant="outline" onClick={onCancel}>{th.common.cancel}</Button>
      </div>
    </form>
  )
}

/** Stock count correction: positive adds a lot, negative deducts in expiry order (adjust_stock). */
export function AdjustForm({ ingredient, onDone, onCancel }: { ingredient: StockIngredient; onDone(): void; onCancel(): void }) {
  const [serverError, setServerError] = useState<string | null>(null)
  const unit = th.units[ingredient.base_unit]
  const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm<AdjustValues>({
    resolver: zodResolver<AdjustValues>(adjustSchema),
    defaultValues: { delta: '', unit_cost: '', expires_on: null, expires_text: '' },
  })

  async function onSubmit(v: AdjustValues) {
    setServerError(null)
    const delta = Number(v.delta)
    try {
      await rpc('adjust_stock', {
        p_ingredient_id: ingredient.id,
        p_delta: delta,
        // cost and expiry only matter when adding stock
        p_unit_cost: delta > 0 && v.unit_cost.trim() !== '' ? Number(v.unit_cost) : null,
        p_expires_on: delta > 0 ? dateFromText(v.expires_text) : null,
      })
    } catch (e) {
      setServerError(thaiError(e))
      return
    }
    onDone()
    notify(t.toastAdjust)
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3 rounded-lg border p-3" aria-label={t.adjustTitle(ingredient.name)}>
      <h3 className="font-medium">{t.adjustTitle(ingredient.name)}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="a-delta" label={t.fieldDelta(unit)} error={errors.delta?.message}>
          <Input id="a-delta" inputMode="decimal" {...register('delta')} />
        </Field>
        <Field id="a-cost" label={t.fieldUnitCostOptional(unit)} error={errors.unit_cost?.message}>
          <Input id="a-cost" inputMode="decimal" {...register('unit_cost')} />
        </Field>
        <Field id="a-exp" label={t.fieldExpiry} error={errors.expires_on?.message}>
          <Controller
            control={control}
            name="expires_on"
            render={({ field }) => (
              <ThaiDateInput
                id="a-exp"
                value={field.value}
                onChange={field.onChange}
                onTextChange={(text) => setValue('expires_text', text)}
                invalid={!!errors.expires_on}
              />
            )}
          />
        </Field>
      </div>
      {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? th.common.saving : t.submitAdjust}</Button>
        <Button type="button" variant="outline" onClick={onCancel}>{th.common.cancel}</Button>
      </div>
    </form>
  )
}
