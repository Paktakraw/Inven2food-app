'use client'

import { useCallback, useEffect, useState } from 'react'
import { AddBuyItemForm, BuyListRow, sortBuyItems, type BuyItem } from '@/components/buy-list'
import { thaiError, throwIfError } from '@/lib/db'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.buyList

type Row = BuyItem & { created_at: string }

export default function IngredientsPage() {
  const [items, setItems] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const { data, error } = await createClient()
        .from('buy_list_items')
        .select('id,name,unit_name,ticked,ingredient_id,created_at')
        .eq('archived', false)
        .order('created_at')
      throwIfError(error)
      setItems(data as Row[])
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

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t.heading}</h1>
        <p className="text-sm text-muted-foreground">{t.intro}</p>
      </div>
      <AddBuyItemForm onAdded={() => void load()} />
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {items === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {items && items.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}
      {items && items.length > 0 && (
        <ul className="space-y-2">
          {sortBuyItems(items).map((item) => (
            <BuyListRow key={item.id} item={item} onChanged={() => void load()} />
          ))}
        </ul>
      )}
    </div>
  )
}
