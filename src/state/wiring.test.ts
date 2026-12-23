import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PieceKind } from '../engine/types.ts'
import { connect, connectRest, designOf, disconnectSimilar, game, openSheet, place, resetSheet, restOf, select, similarTo, undo, unlockEverything } from './game.ts'

// O relógio da reprodução usa o quadro de animação do navegador; aqui ele não precisa rodar.
vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

const wires = (): string[] => designOf(game.get()).wires.map((w) => w.id)
const offer = () => restOf(designOf(game.get()), game.get().lastWire)
const SERVERS = ['server-1', 'server-2', 'server-3', 'server-4']

/** A prancha do parceiro: usuários e parceiro já na folha; no estoque, disjuntor, balanceador, quatro servidores, cache e banco. */
function stock(...kinds: PieceKind[]): void {
  for (const kind of kinds) place(kind)
}

describe('ligar e desligar várias peças de uma vez', () => {
  beforeEach(() => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'no-ar', mode: 'edit', selection: null, lastWire: null }))
    openSheet('parceiro-travou')
    resetSheet()
    stock('lb', 'server', 'server', 'server', 'server', 'db', 'cache', 'breaker')
    game.set((s) => ({ ...s, past: [], future: [], lastWire: null }))
  })

  it('depois de ligar o balanceador num servidor, oferece os outros, e liga todos de uma vez', () => {
    connect('lb-1', 'server-1')
    expect(offer()).toEqual({ kind: 'server', pairs: [['lb-1', 'server-2'], ['lb-1', 'server-3'], ['lb-1', 'server-4']] })
    connectRest()
    for (const s of SERVERS) expect(wires()).toContain(`lb-1>${s}`)
    // Não sobra nada pra oferecer, e um Desfazer só tira os três de uma vez.
    expect(offer()).toBeNull()
    undo()
    expect(wires()).toEqual(['lb-1>server-1'])
  })

  it('depois de ligar um servidor numa peça, oferece a mesma ligação nos outros servidores', () => {
    connect('server-2', 'cache-1')
    expect(offer()?.pairs).toEqual([['server-1', 'cache-1'], ['server-3', 'cache-1'], ['server-4', 'cache-1']])
    connectRest()
    expect(wires().filter((id) => id.endsWith('>cache-1'))).toHaveLength(4)
  })

  it('só oferece o que ainda falta', () => {
    connect('server-1', 'db-1')
    connect('server-3', 'db-1')
    expect(offer()?.pairs).toEqual([['server-2', 'db-1'], ['server-4', 'db-1']])
  })

  it('a oferta some quando o desenho muda de outro jeito, e não aparece pra ligação que é uma só', () => {
    connect('server-1', 'db-1')
    expect(offer()).not.toBeNull()
    connect('client-1', 'lb-1')
    // O fio dos usuários é um só: não há "outros" pra ligar.
    expect(offer()).toBeNull()
    connect('breaker-1', 'partner-1')
    expect(offer()).toBeNull()
  })

  it('ligar o servidor no disjuntor tira o fio direto dele pro parceiro, numa ação só', () => {
    connect('breaker-1', 'partner-1')
    for (const s of SERVERS) connect(s, 'partner-1')
    connect('server-1', 'breaker-1')
    expect(wires()).toContain('server-1>breaker-1')
    expect(wires()).not.toContain('server-1>partner-1')
    expect(game.get().note?.notice).toMatchObject({ type: 'path-swapped', count: 1, direct: false })
    // Os outros três de uma vez: saem os três fios diretos junto.
    connectRest()
    for (const s of SERVERS) {
      expect(wires()).toContain(`${s}>breaker-1`)
      expect(wires()).not.toContain(`${s}>partner-1`)
    }
    expect(game.get().note?.notice).toMatchObject({ type: 'path-swapped', count: 3, direct: false })
    undo()
    expect(wires()).toContain('server-2>partner-1')
    expect(wires()).not.toContain('server-2>breaker-1')
    undo()
    expect(wires()).toContain('server-1>partner-1')
    expect(wires()).not.toContain('server-1>breaker-1')
  })

  it('e o caminho de volta: ligar direto no parceiro tira o fio do disjuntor', () => {
    connect('server-1', 'breaker-1')
    connect('server-1', 'partner-1')
    expect(wires()).toContain('server-1>partner-1')
    expect(wires()).not.toContain('server-1>breaker-1')
    expect(game.get().note?.notice).toMatchObject({ type: 'path-swapped', direct: true })
  })

  it('com um fio escolhido, acha os iguais e tira todos de uma vez', () => {
    for (const s of SERVERS) connect(s, 'db-1')
    connect('server-1', 'cache-1')
    expect(similarTo(designOf(game.get()), 'server-2>db-1').sort()).toEqual(['server-1>db-1', 'server-3>db-1', 'server-4>db-1'])
    // Fio que é um só não tem iguais.
    expect(similarTo(designOf(game.get()), 'server-1>cache-1')).toEqual([])
    select({ type: 'wire', id: 'server-2>db-1' })
    disconnectSimilar()
    expect(wires()).toEqual(['server-1>cache-1'])
    expect(game.get().selection).toBeNull()
    undo()
    expect(wires().filter((id) => id.endsWith('>db-1'))).toHaveLength(4)
  })

  it('os fios do balanceador pros servidores também são iguais entre si', () => {
    for (const s of SERVERS) connect('lb-1', s)
    expect(similarTo(designOf(game.get()), 'lb-1>server-3')).toHaveLength(3)
  })
})
