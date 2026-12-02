'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ResultDialog } from '@/components/result-dialog'
import { CookDialog, type DialogMenu, type IngredientInfo } from '@/components/cook-dialog'
import { rpc, throwIfError, thaiError } from '@/lib/db'
import { formatBaht, formatThaiDate, todayBangkok } from '@/lib/format'
import { createClient } from '@/lib/supabase/client'
import { th } from '@/lib/th'

const t = th.cookingHistory
const selectClass = 'h-8 w-full rounded-lg border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

type Log = { id: string; qty: number; note: string | null; status: 'done' | 'cancelled'; total_cost: number | null; made_at: string; menuName: string }

export default function CookingHistoryPage() {
  const [logs, setLogs] = useState<Log[] | null>(null)
  const [menus, setMenus] = useState<DialogMenu[]>([])
  const [ingredients, setIngredients] = useState<IngredientInfo[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pickedId, setPickedId] = useState('')
  const [cooking, setCooking] = useState<DialogMenu | null>(null)
  const [toCancel, setToCancel] = useState<Log | null>(null)
  const [cancelledName, setCancelledName] = useState<string | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const mine = ++seq.current
    try {
      const sb = createClient()
      const [l, m, ing] = await Promise.all([
        // No archived filter on the join: an archived menu still shows its name.
        sb.from('cooking_logs').select('id,qty,note,status,total_cost,made_at,created_at,menus(name)').order('made_at', { ascending: false }).order('created_at', { ascending: false }),
        sb.from('menus').select('id,name').eq('archived', false).order('name'),
        sb.from('ingredients').select('id,name,base_unit').order('name'),
      ])
      throwIfError(l.error)
      throwIfError(m.error)
      throwIfError(ing.error)
      if (mine !== seq.current) return
      setLogs(
        ((l.data ?? []) as unknown as Array<Omit<Log, 'menuName'> & { menus: { name: string } | null }>).map((x) => ({
          id: x.id,
          qty: Number(x.qty),
          note: x.note,
          status: x.status,
          total_cost: x.total_cost === null ? null : Number(x.total_cost),
          made_at: x.made_at,
          menuName: x.menus?.name ?? '',
        })),
      )
      setMenus((m.data ?? []) as DialogMenu[])
      setIngredients((ing.data ?? []) as IngredientInfo[])
      setLoadError(null)
    } catch (e) {
      if (mine !== seq.current) return
      setLoadError(thaiError(e))
    }
  }, [])

  useEffect(() => {
    // Initial fetch from the database; state is set after the awaited response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
    const ref = seq
    return () => {
      ref.current++
    }
  }, [load])

  async function cancelLog() {
    if (!toCancel) return
    await rpc('cancel_cooking', { p_cooking_log_id: toCancel.id })
    setCancelledName(toCancel.menuName)
    setToCancel(null)
    await load()
  }

  const picked = menus.find((m) => m.id === pickedId) ?? null

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.heading}</h1>

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (picked && !cooking) setCooking(picked)
        }}
      >
        <div className="min-w-48 flex-1 space-y-1">
          <Label htmlFor="cook-menu">{th.nav.menus}</Label>
          <select id="cook-menu" className={selectClass} value={pickedId} onChange={(e) => setPickedId(e.target.value)}>
            <option value="">{t.pickMenu}</option>
            {menus.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
        <Button type="submit" disabled={!picked || cooking !== null}>{t.recordButton}</Button>
      </form>

      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {logs === null && !loadError && <p className="text-sm text-muted-foreground">{th.common.loading}</p>}
      {logs && logs.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}

      <ul className="space-y-2">
        {logs?.map((l) => (
          <li key={l.id} className="rounded-xl border p-3" data-testid="cook-log">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-lg font-medium">{l.menuName}</span>
              <span className="text-sm">{t.plates(String(l.qty))}</span>
              <span className="text-sm text-muted-foreground" data-testid="log-cost">{l.total_cost === null ? th.common.none : t.cost(formatBaht(l.total_cost))}</span>
              <span className="text-sm text-muted-foreground">{formatThaiDate(todayBangkok(new Date(l.made_at)))}</span>
              <span className="ml-auto text-sm font-medium" data-testid="log-status">{l.status === 'done' ? t.statusDone : t.statusCancelled}</span>
            </div>
            {l.note && <p className="mt-1 text-sm text-muted-foreground">{t.noteLabel(l.note)}</p>}
            {l.status === 'done' && (
              <div className="mt-2">
                <Button variant="outline" size="sm" aria-label={`${t.cancelButton} ${l.menuName}`} onClick={() => setToCancel(l)}>{t.cancelButton}</Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {cooking && <CookDialog menu={cooking} ingredients={ingredients} onClose={() => setCooking(null)} onDone={() => void load()} />}

      <ConfirmDialog
        open={toCancel !== null}
        title={t.cancelTitle}
        message={toCancel ? t.cancelMessage(toCancel.menuName, t.plates(String(toCancel.qty))) : ''}
        confirmLabel={t.cancelButton}
        cancelLabel={th.common.close}
        destructive
        onConfirm={cancelLog}
        onCancel={() => setToCancel(null)}
      />
      <ResultDialog
        open={cancelledName !== null}
        title={t.cancelDoneTitle}
        message={cancelledName ? t.cancelDoneMessage(cancelledName) : ''}
        okLabel={th.common.ok}
        onClose={() => setCancelledName(null)}
      />
    </div>
  )
}
