'use client'

import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { th } from '@/lib/th'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div role="alert" className="w-full max-w-sm space-y-4 text-center">
        <h1 className="text-2xl font-semibold">{th.pageError.title}</h1>
        <p className="text-sm text-muted-foreground">{th.pageError.message}</p>
        <div className="flex justify-center gap-2">
          <Button onClick={reset}>{th.pageError.retry}</Button>
          <Link href="/" className={buttonVariants({ variant: 'outline' })}>{th.pageError.backHome}</Link>
        </div>
      </div>
    </main>
  )
}
