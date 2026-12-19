import { createHash } from 'node:crypto'

/**
 * Controle das migrations do banco. Cada mudança no banco é um arquivo SQL numerado em
 * `db/migrations` (001_inicial.sql, 002_..., 003_...). O banco anota, na tabela
 * `migrations`, quais já rodaram, e `npm run db:migrate` roda só as que faltam, em ordem.
 *
 * Duas regras, conferidas a cada vez:
 * - migration que já rodou não se edita (o banco guarda a soma do arquivo e compara);
 * - migration nova sempre leva um número maior que a última que rodou.
 */

export interface MigrationFile {
  name: string
  sql: string
}

export interface Applied {
  name: string
  checksum: string
}

/** O mínimo que o controle precisa de uma conexão com o banco (o `Client` do pg serve). */
export interface Db {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

const NAME = /^(\d{3})_[a-z0-9_]+\.sql$/

/** A soma de um arquivo. Fim de linha do Windows não conta como mudança. */
export function checksum(sql: string): string {
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex')
}

/**
 * O que falta rodar, em ordem. Lança erro, sem tocar no banco, se a pasta e o histórico
 * do banco não batem.
 */
export function pending(files: MigrationFile[], applied: Applied[]): MigrationFile[] {
  const sorted = [...files].sort((a, b) => (a.name < b.name ? -1 : 1))
  const numbers = new Set<string>()
  for (const file of sorted) {
    const number = NAME.exec(file.name)?.[1]
    if (!number) throw new Error(`Nome de migration inválido: ${file.name}. Use três dígitos e minúsculas, como 002_o_que_muda.sql.`)
    if (numbers.has(number)) throw new Error(`Há duas migrations com o número ${number}.`)
    numbers.add(number)
  }

  const byName = new Map(sorted.map((f) => [f.name, f]))
  for (const row of applied) {
    const file = byName.get(row.name)
    if (!file) throw new Error(`O banco já rodou ${row.name}, que não está mais em db/migrations.`)
    if (checksum(file.sql) !== row.checksum) {
      throw new Error(`${row.name} mudou depois de rodar no banco. Migration aplicada não se edita: crie uma nova.`)
    }
  }

  const done = new Set(applied.map((a) => a.name))
  const last = [...done].sort().at(-1)
  const todo = sorted.filter((f) => !done.has(f.name))
  for (const file of todo) {
    if (last && file.name < last) throw new Error(`${file.name} vem antes de ${last}, que já rodou. Dê a ela um número maior.`)
  }
  return todo
}

/** Um número qualquer, fixo: é a chave da trava que impede duas execuções ao mesmo tempo. */
const LOCK = 4_815_162_342

/**
 * Roda as migrations que faltam e devolve o nome das que rodaram. Cada uma vai numa
 * transação só dela: ou entra inteira (com a anotação de que rodou), ou não entra.
 *
 * A trava vale por transação, e não pela conexão, porque o endereço do Neon passa por um
 * pooler que pode trocar a conexão de verdade entre uma transação e outra.
 */
export async function migrate(db: Db, files: MigrationFile[]): Promise<string[]> {
  await db.query(
    `create table if not exists migrations (
       name text primary key,
       checksum text not null,
       applied_at timestamptz not null default now()
     )`,
  )
  const { rows } = await db.query('select name, checksum from migrations order by name')
  const todo = pending(files, rows as unknown as Applied[])

  const ran: string[] = []
  for (const file of todo) {
    await db.query('begin')
    try {
      await db.query('select pg_advisory_xact_lock($1)', [LOCK])
      // Outra execução pode ter rodado esta enquanto esperávamos a trava.
      const taken = await db.query('select 1 from migrations where name = $1', [file.name])
      if (!taken.rows.length) {
        await db.query(file.sql)
        await db.query('insert into migrations (name, checksum) values ($1, $2)', [file.name, checksum(file.sql)])
        ran.push(file.name)
      }
      await db.query('commit')
    } catch (error) {
      await db.query('rollback')
      throw new Error(`${file.name} falhou e foi desfeita: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
  }
  return ran
}
