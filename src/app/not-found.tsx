import { Icon } from '@/components/icon'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { th } from '@/lib/th'

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 text-center">
        <h1 className="text-2xl font-semibold">{th.pageNotFound.title}</h1>
        <p className="text-sm text-muted-foreground">{th.pageNotFound.message}</p>
        <Link href="/" className={buttonVariants()}><Icon name="house" />{th.pageNotFound.backHome}</Link>
      </div>
    </main>
  )
}
