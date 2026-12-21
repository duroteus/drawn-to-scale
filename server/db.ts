import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'

/**
 * A conexão com o Postgres (o Neon, em produção; um contêiner Docker, no desenvolvimento).
 * Uma pool por instância da função: a Vercel reaproveita a instância entre pedidos, e
 * `attachDatabasePool` solta as conexões paradas antes de ela dormir.
 */
let pool: pg.Pool | null = null

/**
 * A URL do Neon vem com `sslmode=require`. O `pg` de hoje já trata isso como `verify-full`
 * (confere o certificado e o nome do servidor), mas avisa em toda instância que na próxima
 * versão maior `require` passa a conferir menos, e a Vercel mostra o aviso como erro. Pedir
 * `verify-full` por extenso mantém a conferência de hoje, agora e depois, e cala o aviso.
 * URL sem `sslmode` (o Postgres local) e URL que pede a semântica do libpq ficam como estão.
 */
export function strictSsl(url: string): string {
  if (/[?&]uselibpqcompat=/.test(url)) return url
  return url.replace(/([?&]sslmode=)(?:prefer|require|verify-ca)(?=&|$)/, '$1verify-full')
}

export function db(): pg.Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL não configurada')
    pool = new pg.Pool({ connectionString: strictSsl(url), max: 5 })
    attachDatabasePool(pool)
  }
  return pool
}
