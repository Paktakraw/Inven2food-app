'use client'

import { Icon } from '@/components/icon'
import { useState } from 'react'
import { AddStockForm, AlertSettingsForm, type StockIngredient } from '@/components/lot-actions'
import { Button } from '@/components/ui/button'
import { formatBaht, formatCost, formatQty, formatThaiDate, type Unit } from '@/lib/format'
import { earliestExpiry, expiredLotCount } from '@/lib/pantry'
import { daysLeft } from '@/lib/purchase'
import { th } from '@/lib/th'

const t = th.pantry

export type Lot = {
  id: string
  ingredient_id: string
  qty_remaining: number
  unit_cost: number
  purchased_on: string
  expires_on: string | null
  purchase_qty: number | null
  purchase_unit_name: string | null
  purchase_factor: number | null
  purchase_total_price: number | null
}

const lotBought = (l: Lot, base: Unit): string =>
  l.purchase_unit_name === null || l.purchase_qty === null || l.purchase_factor === null || l.purchase_total_price === null
    ? t.lotNoPurchaseInfo
    : t.lotBought(String(l.purchase_qty), l.purchase_unit_name, formatQty(l.purchase_qty * l.purchase_factor, base), formatBaht(l.purchase_total_price))

type Tab = 'list' | 'add'

/** One ingredient's card: usable total, soonest expiry, and two tabs (lots, add stock). */
export function PantryCard({ ingredient, lots, usable, today, onChanged, onDiscard }: {
  ingredient: StockIngredient
  lots: Lot[]
  usable: number
  today: string | null
  onChanged(): void
  onDiscard(lot: Lot): void
}) {
  const [tab, setTab] = useState<Tab>('list')
  const [settings, setSettings] = useState(false)
  const base = ingredient.base_unit
  const soonest = today === null ? null : earliestExpiry(lots, today)
  const expired = today === null ? 0 : expiredLotCount(lots, today)
  const left = soonest === null || today === null ? null : daysLeft(soonest, today)

  return (
    <li className="rounded-xl border p-3" data-testid={`pantry-card-${ingredient.name}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-lg font-medium">{ingredient.name}</span>
        <span className="text-sm" data-testid="usable-total">{t.remaining} {formatQty(usable, base)}</span>
        <span className="text-sm text-muted-foreground" data-testid="expiry">
          {soonest === null ? t.noExpiry : `${t.expiresOn(formatThaiDate(soonest))} · ${left === null ? '' : t.daysLeft(left)}`}
        </span>
        {expired > 0 && <span className="rounded-md bg-destructive/15 px-2 py-0.5 text-sm text-destructive">{t.expiredLots(expired)}</span>}
      </div>

      <div role="tablist" className="mt-3 flex gap-2">
        {([['list', t.tabList], ['add', t.tabAdd]] as const).map(([key, label]) => (
          <Button key={key} role="tab" aria-selected={tab === key} variant={tab === key ? 'default' : 'outline'} size="sm" onClick={() => setTab(key)}>
            <Icon name={key === 'list' ? 'list-ul' : 'plus-square'} />
            {label}
          </Button>
        ))}
      </div>

      <div role="tabpanel" className="mt-3 space-y-3">
        {tab === 'list' && (
          <>
            <ul className="space-y-2">
              {lots.length === 0 && <li className="text-sm text-muted-foreground">{t.noLots}</li>}
              {lots.map((l) => {
                const isExpired = today !== null && l.expires_on !== null && l.expires_on < today
                const lotLeft = l.expires_on !== null && today !== null ? daysLeft(l.expires_on, today) : null
                return (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted/50 p-2 text-sm" data-testid="lot">
                    <span className="font-medium">{t.lotRemaining} {formatQty(l.qty_remaining, base)}</span>
                    <span>{t.lotUnitCost(formatCost(l.unit_cost), th.units[base])}</span>
                    <span>{t.lotPurchased} {formatThaiDate(l.purchased_on)}</span>
                    <span>{l.expires_on ? `${t.lotExpires} ${formatThaiDate(l.expires_on)}${lotLeft !== null && !isExpired ? ` (${t.daysLeft(lotLeft)})` : ''}` : t.lotNoExpiry}</span>
                    <span className="text-muted-foreground">{lotBought(l, base)}</span>
                    {isExpired && <span className="rounded-md bg-destructive/15 px-2 py-0.5 text-destructive">{t.expiredBadge}</span>}
                    <Button variant="destructive" size="sm" className="ml-auto" aria-label={`${t.discardButton} ${ingredient.name}`} onClick={() => onDiscard(l)}>
                      <Icon name="trash3" />
                      {t.discardButton}
                    </Button>
                  </li>
                )
              })}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" aria-expanded={settings} onClick={() => setSettings((v) => !v)}><Icon name="gear" />{t.alertSettings}</Button>
            </div>
            {settings && <AlertSettingsForm ingredient={ingredient} onDone={() => { setSettings(false); onChanged() }} />}
          </>
        )}
        {tab === 'add' && <AddStockForm ingredient={ingredient} onDone={() => { setTab('list'); onChanged() }} />}
      </div>
    </li>
  )
}
