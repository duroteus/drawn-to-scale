import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'

/**
 * A conexão com o Postgres (o Neon, em produção; um contêiner Docker, no desenvolvimento).
 * Uma pool por instância da função: a Vercel reaproveita a instância entre pedidos, e
 * `attachDatabasePool` solta as conexões paradas antes de ela dormir.
 */
let pool: pg.Pool | null = null

export function db(): pg.Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL não configurada')
    pool = new pg.Pool({ connectionString: url, max: 5 })
    attachDatabasePool(pool)
  }
  return pool
}
