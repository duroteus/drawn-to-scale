import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { KIND_ORDER as PIECES } from '../game/catalog.ts'
import { en } from './en.ts'
import { ALIASES, PROVIDERS, allowMask, setProvider } from './provider.ts'
import { pt } from './pt.ts'

beforeEach(() => allowMask(true))
afterEach(() => setProvider(null))

const server = { kind: 'server', tag: 'A' } as const
const queue = { kind: 'queue', tag: '' } as const

describe('a máscara de nomes dos provedores', () => {
  it('sem máscara, os nomes são os do jogo', () => {
    expect(pt.pieceName(server)).toBe('Servidor A')
    expect(pt.pieces.db.name).toBe('Banco de dados')
    expect(pt.board.alias('server')).toBeNull()
  })

  it('com a máscara, a peça leva o nome do serviço e a ficha diz de que peça é', () => {
    setProvider('aws')
    expect(pt.pieceName(server)).toBe('EC2 A')
    expect(pt.pieces.db.name).toBe('Amazon RDS')
    expect(en.pieces.replica.label).toBe('RDS replica')
    expect(pt.board.alias('queue')).toBe('É a Fila do jogo, com o nome que tem na AWS.')
    expect(en.board.alias('server')).toBe("The game's Server, under its AWS name.")
    // O que não é serviço de prateleira fica com o nome do jogo.
    expect(pt.pieces.worker.name).toBe('Worker')
    expect(pt.board.alias('worker')).toBeNull()
  })

  it('numa frase, a palavra do jogo acompanha o nome, e a concordância continua certa', () => {
    setProvider('aws')
    expect(pt.notice({ type: 'fixed', piece: server })).toContain('EC2 A já fazia parte')
    expect(pt.notice({ type: 'size-limit', piece: server, max: true })).toBe('O servidor EC2 A já é do maior tamanho que existe.')
    expect(pt.notice({ type: 'size-limit', piece: queue, max: true })).toBe('A fila SQS já é do maior tamanho que existe.')
    expect(pt.notice({ type: 'size-limit', piece: { kind: 'replica', tag: 'A' }, max: true })).toBe('A Réplica RDS A já é do maior tamanho que existe.')
    setProvider('gcp')
    expect(en.notice({ type: 'size-limit', piece: queue, max: true })).toContain('The Cloud Tasks queue')
  })

  it('fora do modo avançado a escolha fica guardada, mas os nomes são os do jogo', () => {
    setProvider('aws')
    allowMask(false)
    expect(pt.pieceName(server)).toBe('Servidor A')
    expect(pt.board.alias('server')).toBeNull()
    allowMask(true)
    expect(pt.pieceName(server)).toBe('EC2 A')
  })

  it('todo nome é de uma peça que existe, e nenhum fica vazio', () => {
    for (const p of PROVIDERS) {
      setProvider(p)
      for (const kind of Object.keys(ALIASES[p])) {
        expect(PIECES).toContain(kind)
        for (const m of [pt, en]) {
          expect(m.pieces[kind as keyof typeof m.pieces].label.trim()).not.toBe('')
          expect(m.pieces[kind as keyof typeof m.pieces].name.trim()).not.toBe('')
        }
      }
    }
  })
})
