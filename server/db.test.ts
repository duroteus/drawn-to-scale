import pg from 'pg'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { strictSsl } from './db.ts'

describe('a URL do banco', () => {
  afterEach(() => vi.restoreAllMocks())

  it('pede verify-full por extenso onde o Neon manda require', () => {
    expect(strictSsl('postgres://u:p@host/db?sslmode=require')).toBe('postgres://u:p@host/db?sslmode=verify-full')
    expect(strictSsl('postgres://u:p@host/db?sslmode=require&channel_binding=require')).toBe('postgres://u:p@host/db?sslmode=verify-full&channel_binding=require')
    expect(strictSsl('postgres://u:p@host/db?options=x&sslmode=prefer')).toBe('postgres://u:p@host/db?options=x&sslmode=verify-full')
  })

  it('não mexe no Postgres local, nem em quem já escolheu o modo', () => {
    for (const url of [
      'postgres://u:p@localhost:5432/db',
      'postgres://u:p@host/db?sslmode=verify-full',
      'postgres://u:p@host/db?sslmode=disable',
      'postgres://u:p@host/db?sslmode=no-verify',
      'postgres://u:p@host/db?uselibpqcompat=true&sslmode=require',
    ])
      expect(strictSsl(url), url).toBe(url)
  })

  it('a conexão fica a mesma de antes, e o pg para de avisar', () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => {})
    // Criar o cliente só lê a URL: ninguém conecta aqui.
    const ssl = (url: string) => (new pg.Client({ connectionString: url }) as unknown as { ssl: unknown }).ssl
    const url = 'postgres://u:p@host/db?sslmode=require'
    const strict = ssl(strictSsl(url))
    expect(warn).not.toHaveBeenCalled()
    // Confere o certificado e o nome do servidor: `ssl` ligado, sem nenhuma exceção.
    expect(strict).toEqual({})
    expect(ssl(url)).toEqual(strict)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
