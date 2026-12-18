// Cria as tabelas no banco de DATABASE_URL (db/schema.sql). Pode rodar de novo sem estragar nada.
import { readFileSync } from 'node:fs'
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('Defina DATABASE_URL (no .env.development.local, ou na linha de comando).')
  process.exit(1)
}
const client = new pg.Client({ connectionString: url })
await client.connect()
await client.query(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'))
await client.end()
console.log('Tabelas prontas.')
