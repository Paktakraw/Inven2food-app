'use client'

import { Icon } from '@/components/icon'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { notify } from '@/components/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { rpc, thaiError, throwIfError } from '@/lib/db'
import { type Unit } from '@/lib/format'
import { addStockSchema, settingsSchema, type AddStockValues, type SettingsValues } from '@/lib/pantry-schema'
import { expiresOnFromDays } from '@/lib/purchase'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'
import { zodResolver } from '@/lib/zod-resolver'

const t = th.pantry

export type StockIngredient = {
  id: string
  name: string
  base_unit: Unit
  reorder_point: number | null
  expiry_warn_days: number
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

const daysToDate = (days: string): string | null => (days.trim() === '' ? null : expiresOnFromDays(Number(days)))

/** Tab "เพิ่มจำนวนคงเหลือ": stock added without a purchase, as an opening lot (add_opening_stock). */
export function AddStockForm({ ingredient, onDone }: { ingredient: StockIngredient; onDone(): void }) {
  const [serverError, setServerError] = useState<string | null>(null)
  const unit = th.units[ingredient.base_unit]
  const id = `as-${ingredient.id}`
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<AddStockValues>({
    resolver: zodResolver<AddStockValues>(addStockSchema),
    defaultValues: { qty: '', unit_cost: '', days: '' },
  })

  async function onSubmit(v: AddStockValues) {
    setServerError(null)
    try {
      await rpc('add_opening_stock', {
        p_ingredient_id: ingredient.id,
        p_qty: Number(v.qty),
        p_unit_cost: Number(v.unit_cost),
        p_expires_on: daysToDate(v.days),
        p_zone: null,
      })
    } catch (e) {
      setServerError(thaiError(e))
      return
    }
    reset({ qty: '', unit_cost: '', days: '' })
    onDone()
    notify(t.toastAdd)
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3" aria-label={t.addTitle(ingredient.name)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-qty`} label={t.fieldQty(unit)} error={errors.qty?.message}>
          <Input id={`${id}-qty`} inputMode="decimal" {...register('qty')} />
        </Field>
        <Field id={`${id}-cost`} label={t.fieldUnitCost(unit)} error={errors.unit_cost?.message}>
          <Input id={`${id}-cost`} inputMode="decimal" {...register('unit_cost')} />
        </Field>
        <Field id={`${id}-days`} label={t.fieldDays} error={errors.days?.message}>
          <Input id={`${id}-days`} inputMode="numeric" {...register('days')} />
        </Field>
      </div>
      {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
      <Button type="submit" disabled={isSubmitting}><Icon name="plus-lg" />{isSubmitting ? th.common.saving : t.submitAdd}</Button>
    </form>
  )
}

/** Reorder point and warning days of one ingredient (not stock: saved straight to the ingredient row). */
export function AlertSettingsForm({ ingredient, onDone }: { ingredient: StockIngredient; onDone(): void }) {
  const [serverError, setServerError] = useState<string | null>(null)
  const unit = th.units[ingredient.base_unit]
  const id = `st-${ingredient.id}`
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SettingsValues>({
    resolver: zodResolver<SettingsValues>(settingsSchema),
    defaultValues: {
      reorder_point: ingredient.reorder_point === null ? '' : String(ingredient.reorder_point),
      expiry_warn_days: String(ingredient.expiry_warn_days),
    },
  })

  async function onSubmit(v: SettingsValues) {
    setServerError(null)
    try {
      const { error } = await createClient()
        .from('ingredients')
        .update({ reorder_point: v.reorder_point.trim() === '' ? null : Number(v.reorder_point), expiry_warn_days: Number(v.expiry_warn_days) })
        .eq('id', ingredient.id)
      throwIfError(error)
    } catch (e) {
      setServerError(thaiError(e))
      return
    }
    onDone()
    notify(t.toastSettings)
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3 rounded-lg border p-3" aria-label={t.alertSettings}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-reorder`} label={t.fieldReorder(unit)} error={errors.reorder_point?.message}>
          <Input id={`${id}-reorder`} inputMode="decimal" {...register('reorder_point')} />
        </Field>
        <Field id={`${id}-warn`} label={t.fieldWarnDays} error={errors.expiry_warn_days?.message}>
          <Input id={`${id}-warn`} inputMode="numeric" {...register('expiry_warn_days')} />
        </Field>
      </div>
      {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
      <Button type="submit" disabled={isSubmitting}><Icon name="check-lg" />{isSubmitting ? th.common.saving : t.saveSettings}</Button>
    </form>
  )
}
