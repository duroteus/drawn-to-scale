// Roda no banco de DATABASE_URL as migrations de db/migrations que ele ainda não tem.
// Pode rodar quantas vezes quiser: o que já rodou não roda de novo.
//
//   npm run db:migrate                          banco local (.env.development.local)
//   DATABASE_URL=<a do Neon> npm run db:migrate  banco de produção
import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'
import { migrate } from '../server/migrations.ts'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('Defina DATABASE_URL (no .env.development.local, ou na linha de comando).')
  process.exit(1)
}

const dir = new URL('../db/migrations/', import.meta.url)
const files = readdirSync(dir)
  .filter((name) => name.endsWith('.sql'))
  .map((name) => ({ name, sql: readFileSync(new URL(name, dir), 'utf8') }))

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  const ran = await migrate(client, files)
  if (ran.length) console.log(`Migrations aplicadas: ${ran.join(', ')}.`)
  else console.log('Nada pra rodar: o banco já está em dia.')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await client.end()
}
