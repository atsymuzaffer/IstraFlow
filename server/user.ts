import { createUser } from './auth.ts'
import { openDatabase } from './database.ts'
import { text } from 'node:stream/consumers'

process.umask(0o077)
const [login, name, role] = process.argv.slice(2)
if (!role || process.stdin.isTTY) {
  throw new Error('Provide login, display name, role and pipe password via stdin')
}
const db = openDatabase()
try {
  const password = (await text(process.stdin)).replace(/\r?\n$/, '')
  await createUser(db, { login, name, role, password })
  console.log('Account created.')
} finally {
  db.close()
}
