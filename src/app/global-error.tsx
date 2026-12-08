'use client'

import { Icon } from '@/components/icon'
import './globals.css'
import { Button } from '@/components/ui/button'
import { th } from '@/lib/th'

// Replaces the root layout when the layout itself fails, so it renders its own <html>.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="th" className="dark h-full antialiased">
      <head>
        <title>{th.appTitle}</title>
      </head>
      <body className="min-h-full flex flex-col">
        <main className="flex flex-1 items-center justify-center p-4">
          <div role="alert" className="w-full max-w-sm space-y-4 text-center">
            <h1 className="text-2xl font-semibold">{th.pageError.title}</h1>
            <p className="text-sm text-muted-foreground">{th.pageError.message}</p>
            <Button onClick={reset}><Icon name="arrow-clockwise" />{th.pageError.retry}</Button>
          </div>
        </main>
      </body>
    </html>
  )
}
