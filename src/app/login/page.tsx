'use client'

import { Icon } from '@/components/icon'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createClient } from '@/lib/supabase/client'
import { errorMessage, th } from '@/lib/th'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    // checked here, not by the browser, so the message is always Thai
    if (email.trim() === '' || password === '') {
      setError(th.login.required)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { error: authError } = await createClient().auth.signInWithPassword({ email, password })
      if (authError) {
        // older auth servers omit the error code, so also recognise the 400 "invalid login credentials" reply
        const badLogin = authError.code === 'invalid_credentials' || (authError.status === 400 && /invalid login credentials/i.test(authError.message))
        setError(errorMessage(badLogin ? 'INVALID_CREDENTIALS' : 'UNKNOWN'))
        setBusy(false)
        return
      }
    } catch {
      setError(errorMessage('UNKNOWN'))
      setBusy(false)
      return
    }
    router.replace('/')
    router.refresh()
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <form onSubmit={onSubmit} noValidate className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-semibold">{th.login.title}</h1>
        <div className="space-y-2">
          <Label htmlFor="email">{th.login.email}</Label>
          <Input id="email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">{th.login.password}</Label>
          <Input id="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">
          <Icon name="box-arrow-in-right" />
          {busy ? th.login.submitting : th.login.submit}
        </Button>
      </form>
    </main>
  )
}
