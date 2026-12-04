// Creates (or confirms) the single login user. Uses the service-role key from env or a prompt only.
// Usage: node --env-file=.env.local scripts/create-user.mjs [email] [password]
//   Values missing from argv/env are asked for in the terminal. The service-role key and the
//   password are typed without echo, so they never land in the shell history (unlike values
//   written on the command line). Without a terminal (CI, npm run db:reset) nothing is asked and
//   everything must come from env/argv.
// Never import this file from src/.
import { Writable } from 'node:stream'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    let muted = false
    const out = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding)
        callback()
      },
    })
    const rl = createInterface({ input: process.stdin, output: out, terminal: true })
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    })
    muted = hidden // the prompt text is already written; mute what the user types
  })
}

const interactive = Boolean(process.stdin.isTTY)
const need = async (value, question, options) => value || (interactive ? ask(question, options) : undefined)

const url = await need(process.env.NEXT_PUBLIC_SUPABASE_URL, 'Project URL: ')
const serviceKey = await need(process.env.SUPABASE_SERVICE_ROLE_KEY, 'service_role key (hidden): ', { hidden: true })
const email = await need(process.argv[2] ?? process.env.TEST_USER_EMAIL, 'Email: ')
const password = await need(process.argv[3] ?? process.env.TEST_USER_PASSWORD, 'Password (hidden): ', { hidden: true })

if (!url || !serviceKey || !email || !password) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, email or password')
  process.exit(1)
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })

if (error && !/already|registered|exists/i.test(error.message)) {
  console.error(error.message)
  process.exit(1)
}
console.log(error ? `User already exists: ${email}` : `Created user: ${email}`)
