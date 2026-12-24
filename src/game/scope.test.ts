import { describe, expect, it } from 'vitest'
import { ADVANCED, CASES, LEVELS, levelById } from './levels.ts'
import { scopeOf } from './scope.ts'

describe('o que cada prancha põe na mão do jogador', () => {
  it('na primeira prancha só tem servidor e banco: o resto vem mais adiante', () => {
    const level = LEVELS[0]
    const scope = scopeOf(level, level.preset)
    expect(scope.has('server')).toBe('here')
    expect(scope.has('db')).toBe('here')
    for (const later of ['lb', 'cache', 'queue', 'worker', 'cdn', 'replica', 'resize'] as const) {
      expect(scope.has(later), later).toBe('later')
    }
  })

  it('peça que já vem desenhada conta, mesmo sem ter outra pra acrescentar', () => {
    const level = levelById('parceiro-travou')
    expect(level.inventory.partner).toBeUndefined()
    const scope = scopeOf(level, level.preset)
    expect(scope.has('partner')).toBe('here')
    // A fila não está nesta, mas volta na prancha seguinte.
    expect(scope.has('queue')).toBe('later')
  })

  it('na última prancha, o que ela não tem não vem mais', () => {
    const last = LEVELS[LEVELS.length - 1]
    const scope = scopeOf(last, last.preset)
    for (const kind of ['cdn', 'lb', 'server', 'db', 'replica', 'cache', 'queue', 'worker'] as const) {
      expect(scope.has(kind), kind).not.toBe('later')
    }
  })

  it('uma peça posta pelo jogador também conta', () => {
    const level = LEVELS[0]
    const withLb = { ...level.preset, nodes: [...level.preset.nodes, { id: 'lb-9', kind: 'lb' as const, tag: '', x: 0, y: 0 }] }
    expect(scopeOf(level, withLb).has('lb')).toBe('here')
  })

  it('as etapas de uma entrevista dividem as mesmas peças: nada fica pra depois', () => {
    for (const stages of Object.values(CASES)) {
      const scope = scopeOf(stages[0], stages[0].preset)
      for (const kind of ['cdn', 'lb', 'server', 'db', 'replica', 'cache', 'queue', 'worker', 'resize'] as const) {
        expect(scope.has(kind), kind).not.toBe('later')
      }
    }
  })

  it('no modo avançado, trocar de máquina é sempre uma saída', () => {
    for (const level of ADVANCED) expect(scopeOf(level, level.preset).has('resize'), level.id).toBe('here')
  })

  it('sabe quantas tentativas o aplicativo tem, onde a prancha deixa escolher o que ele faz sem resposta', () => {
    for (const stage of CASES.api) expect(scopeOf(stage, stage.preset).tries, stage.id).toBe(3)
    expect(scopeOf(levelById('resultado'), levelById('resultado').preset).tries).toBe(4)
    // Onde não há essa escolha, o laudo não fala dela.
    expect(scopeOf(levelById('parceiro-travou'), levelById('parceiro-travou').preset).tries).toBeUndefined()
    expect(scopeOf(CASES.loja[2], CASES.loja[2].preset).tries).toBeUndefined()
  })

  it('sabe quando o serviço de fora fica lento no ensaio', () => {
    const stalls = (id: string) => scopeOf(levelById(id), levelById(id).preset).stalls
    expect(['parceiro-travou', 'loja-3', 'api-3'].map(stalls)).toEqual([true, true, true])
    // O banco lento do modo avançado não é serviço de fora, e nas outras etapas da API a operadora não trava.
    expect(['resultado', 'loja-1', 'api-1', 'api-2', 'no-ar'].map(stalls)).toEqual([false, false, false, false, false])
  })

  it('sabe que tipos de pedido o ensaio manda', () => {
    const first = scopeOf(LEVELS[0], LEVELS[0].preset)
    expect(first.sends('read')).toBe(true)
    expect(first.sends('job')).toBe(false)
    const invoices = levelById('nota-fiscal')
    expect(scopeOf(invoices, invoices.preset).sends('job')).toBe(true)
  })
})
