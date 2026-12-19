import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checksum, migrate, pending } from './migrations.ts'
import type { Applied, Db, MigrationFile } from './migrations.ts'

const file = (name: string, sql = `-- ${name}`): MigrationFile => ({ name, sql })
const applied = (f: MigrationFile): Applied => ({ name: f.name, checksum: checksum(f.sql) })

const A = file('001_inicial.sql')
const B = file('002_notas.sql')
const C = file('003_perfil.sql')

describe('o que falta rodar', () => {
  it('num banco novo, roda tudo, em ordem', () => {
    expect(pending([C, A, B], []).map((f) => f.name)).toEqual([A.name, B.name, C.name])
  })

  it('roda só o que o banco ainda não tem', () => {
    expect(pending([A, B, C], [applied(A)])).toEqual([B, C])
    expect(pending([A, B, C], [applied(A), applied(B), applied(C)])).toEqual([])
  })

  it('recusa migration editada depois de rodar', () => {
    const edited = file(A.name, '-- outra coisa')
    expect(() => pending([edited, B], [applied(A)])).toThrow(/não se edita/)
  })

  it('não conta fim de linha do Windows como edição', () => {
    const unix = file(A.name, 'create table a ();\n')
    const windows = file(A.name, 'create table a ();\r\n')
    expect(pending([windows], [applied(unix)])).toEqual([])
  })

  it('recusa quando falta na pasta uma migration que o banco já rodou', () => {
    expect(() => pending([B], [applied(A)])).toThrow(/não está mais/)
  })

  it('recusa migration nova com número menor que a última que rodou', () => {
    expect(() => pending([A, B, C], [applied(A), applied(C)])).toThrow(/número maior/)
  })

  it('recusa nome fora do padrão e número repetido', () => {
    expect(() => pending([file('2_notas.sql')], [])).toThrow(/inválido/)
    expect(() => pending([file('002-Notas.sql')], [])).toThrow(/inválido/)
    expect(() => pending([B, file('002_outra.sql')], [])).toThrow(/duas migrations/)
  })
})

/** Um banco de mentira: guarda a tabela de controle e anota o que mandaram rodar. */
function fakeDb(history: Applied[] = [], failOn?: string) {
  const log: string[] = []
  let staged: Applied[] = []
  const db: Db = {
    async query(sql, params) {
      const text = sql.trim()
      log.push(text.split('\n')[0])
      if (text === 'begin') staged = []
      else if (text === 'commit') history.push(...staged)
      else if (text === 'rollback') staged = []
      else if (text.startsWith('select name, checksum')) return { rows: history.map((h) => ({ ...h })) }
      else if (text.startsWith('select 1 from migrations')) return { rows: history.some((h) => h.name === params?.[0]) ? [{}] : [] }
      else if (text.startsWith('insert into migrations')) staged.push({ name: params?.[0] as string, checksum: params?.[1] as string })
      else if (failOn && text === failOn) throw new Error('erro de sintaxe')
      return { rows: [] }
    },
  }
  return { db, log, history }
}

describe('rodar as migrations', () => {
  it('roda cada uma na própria transação e anota no banco', async () => {
    const { db, log, history } = fakeDb()
    expect(await migrate(db, [A, B])).toEqual([A.name, B.name])
    expect(history).toEqual([applied(A), applied(B)])
    const steps = log.filter((l) => ['begin', 'commit', A.sql, B.sql].includes(l))
    expect(steps).toEqual(['begin', A.sql, 'commit', 'begin', B.sql, 'commit'])
  })

  it('não roda de novo o que já rodou', async () => {
    const { db, log } = fakeDb([applied(A)])
    expect(await migrate(db, [A, B])).toEqual([B.name])
    expect(log).not.toContain(A.sql)
    expect(await migrate(db, [A, B])).toEqual([])
  })

  it('desfaz a que falhou, para ali e deixa as anteriores valendo', async () => {
    const { db, log, history } = fakeDb([], B.sql)
    await expect(migrate(db, [A, B, C])).rejects.toThrow(/002_notas\.sql falhou e foi desfeita: erro de sintaxe/)
    expect(history).toEqual([applied(A)])
    expect(log).toContain('rollback')
    expect(log).not.toContain(C.sql)
  })

  it('não toca no banco se o histórico não bate com a pasta', async () => {
    const { db, log } = fakeDb([applied(A)])
    await expect(migrate(db, [file(A.name, '-- editada')])).rejects.toThrow(/não se edita/)
    expect(log).not.toContain('begin')
  })
})

describe('a pasta db/migrations', () => {
  const dir = new URL('../db/migrations/', import.meta.url)
  const files = readdirSync(dir).map((name) => ({ name, sql: readFileSync(new URL(name, dir), 'utf8') }))

  it('tem só migrations com nome válido, numeradas sem repetir e sem pular', () => {
    const names = pending(files, []).map((f) => f.name)
    expect(names.length).toBeGreaterThan(0)
    names.forEach((name, i) => expect(name.slice(0, 3)).toBe(String(i + 1).padStart(3, '0')))
  })
})
