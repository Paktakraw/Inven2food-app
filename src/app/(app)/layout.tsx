import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Notifier } from '@/components/notify'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/icon'
import { createClient } from '@/lib/supabase/server'
import { th } from '@/lib/th'

const NAV: { href: string; label: string; icon: string }[] = [
  { href: '/', label: th.nav.home, icon: 'house' },
  { href: '/ingredients', label: th.nav.ingredients, icon: 'basket' },
  { href: '/purchase', label: th.nav.purchase, icon: 'cart-check' },
  { href: '/pantry', label: th.nav.pantry, icon: 'box-seam' },
  { href: '/menus', label: th.nav.menus, icon: 'journal-text' },
  { href: '/recipes', label: th.nav.recipes, icon: 'journal-bookmark' },
]

async function signOut() {
  'use server'
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-1 p-2">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="inline-flex items-center rounded-md px-3 py-2 text-sm hover:bg-muted">
              <Icon name={item.icon} className="mr-1.5" />
              {item.label}
            </Link>
          ))}
          <form action={signOut} className="ml-auto">
            <Button type="submit" variant="outline" size="sm"><Icon name="box-arrow-right" />{th.common.signOut}</Button>
          </form>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 p-4">{children}</main>
      <Notifier />
    </div>
  )
}
