import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PieceKind } from '../engine/types.ts'
import { connect, connectMarked, connectRest, designOf, disconnectSimilar, game, openSheet, pickEndpoint, place, resetSheet, restOf, select, similarTo, undo, unlockEverything } from './game.ts'

// O relógio da reprodução usa o quadro de animação do navegador; aqui ele não precisa rodar.
vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

const wires = (): string[] => designOf(game.get()).wires.map((w) => w.id)
const offer = () => restOf(designOf(game.get()), game.get().lastWires)
const SERVERS = ['server-1', 'server-2', 'server-3', 'server-4']

/** A prancha do parceiro: usuários e parceiro já na folha; no estoque, disjuntor, balanceador, quatro servidores, cache e banco. */
function stock(...kinds: PieceKind[]): void {
  for (const kind of kinds) place(kind)
}

describe('ligar e desligar várias peças de uma vez', () => {
  beforeEach(() => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'no-ar', mode: 'edit', selection: null, lastWires: [] }))
    openSheet('parceiro-travou')
    resetSheet()
    stock('lb', 'server', 'server', 'server', 'server', 'db', 'cache', 'breaker')
    game.set((s) => ({ ...s, past: [], future: [], lastWires: [] }))
  })

  it('depois de ligar o balanceador num servidor, oferece os outros, e liga todos de uma vez', () => {
    connect('lb-1', 'server-1')
    expect(offer()).toEqual({ kind: 'server', count: 3, pairs: [['lb-1', 'server-2'], ['lb-1', 'server-3'], ['lb-1', 'server-4']] })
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

describe('ligar em várias segurando Ctrl ou Cmd', () => {
  const marked = () => game.get().selection?.marked ?? []

  beforeEach(() => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'no-ar', mode: 'edit', selection: null, lastWires: [], note: null }))
    openSheet('parceiro-travou')
    resetSheet()
    stock('lb', 'server', 'server', 'server', 'server', 'db', 'cache', 'breaker')
    game.set((s) => ({ ...s, past: [], future: [], lastWires: [] }))
  })

  it('com a tecla apertada o toque só marca, e soltar liga em todas de uma vez', () => {
    pickEndpoint('lb-1')
    pickEndpoint('server-1', true)
    pickEndpoint('server-3', true)
    pickEndpoint('server-4', true)
    // Nada ligado ainda: a primeira ponta continua escolhida, com as outras marcadas.
    expect(wires()).toEqual([])
    expect(game.get().selection).toEqual({ type: 'link', id: 'lb-1', marked: ['server-1', 'server-3', 'server-4'] })
    connectMarked()
    expect(wires().sort()).toEqual(['lb-1>server-1', 'lb-1>server-3', 'lb-1>server-4'])
    expect(game.get().selection).toBeNull()
    // Um Desfazer só tira os três.
    undo()
    expect(wires()).toEqual([])
  })

  it('o fio sai no sentido certo, mesmo começando pela peça que é chamada', () => {
    pickEndpoint('cache-1')
    pickEndpoint('server-1', true)
    pickEndpoint('server-2', true)
    connectMarked()
    expect(wires().sort()).toEqual(['server-1>cache-1', 'server-2>cache-1'])
  })

  it('um segundo toque com a tecla apertada desmarca', () => {
    pickEndpoint('lb-1')
    pickEndpoint('server-1', true)
    pickEndpoint('server-2', true)
    pickEndpoint('server-1', true)
    expect(marked()).toEqual(['server-2'])
    connectMarked()
    expect(wires()).toEqual(['lb-1>server-2'])
  })

  it('peça que não pode ligar avisa e não entra nas marcadas', () => {
    pickEndpoint('lb-1')
    pickEndpoint('server-1', true)
    pickEndpoint('db-1', true)
    expect(marked()).toEqual(['server-1'])
    expect(game.get().note?.notice.type).toBe('wire-refused')
  })

  it('soltar a tecla sem nada marcado não muda nada: a primeira ponta continua escolhida', () => {
    pickEndpoint('lb-1')
    connectMarked()
    expect(wires()).toEqual([])
    expect(game.get().selection).toEqual({ type: 'link', id: 'lb-1' })
    // E o toque comum continua ligando na hora.
    pickEndpoint('server-2')
    expect(wires()).toEqual(['lb-1>server-2'])
  })

  it('com a tecla apertada, tocar de novo na primeira ponta não cancela as marcadas', () => {
    pickEndpoint('lb-1')
    pickEndpoint('server-1', true)
    pickEndpoint('lb-1', true)
    expect(game.get().selection).toEqual({ type: 'link', id: 'lb-1', marked: ['server-1'] })
    // Sem a tecla, cancela tudo.
    pickEndpoint('lb-1')
    expect(game.get().selection).toBeNull()
    expect(wires()).toEqual([])
  })

  it('se o aviso de soltar a tecla não chegou, o próximo toque fecha o lote com a peça tocada junto', () => {
    pickEndpoint('lb-1')
    pickEndpoint('server-1', true)
    pickEndpoint('server-2')
    expect(wires().sort()).toEqual(['lb-1>server-1', 'lb-1>server-2'])
    expect(game.get().selection).toBeNull()
  })

  it('depois do lote, a folha oferece a mesma ligação nas peças que sobraram', () => {
    pickEndpoint('lb-1')
    pickEndpoint('server-1', true)
    pickEndpoint('server-2', true)
    connectMarked()
    expect(offer()?.pairs).toEqual([['lb-1', 'server-3'], ['lb-1', 'server-4']])
  })

  it('um servidor ligado em várias peças de uma vez: repetir nos outros servidores liga todas elas', () => {
    pickEndpoint('server-1')
    pickEndpoint('db-1', true)
    pickEndpoint('cache-1', true)
    pickEndpoint('breaker-1', true)
    connectMarked()
    // Cada um dos outros três servidores conta uma vez, mesmo ganhando três fios.
    expect(offer()).toMatchObject({ kind: 'server', count: 3 })
    expect(offer()?.pairs).toHaveLength(9)
    connectRest()
    for (const s of SERVERS) for (const to of ['db-1', 'cache-1', 'breaker-1']) expect(wires()).toContain(`${s}>${to}`)
    // Um Desfazer volta só a repetição: o lote do primeiro servidor fica.
    undo()
    expect(wires().filter((w) => w.startsWith('server-1>'))).toHaveLength(3)
    expect(wires().filter((w) => w.startsWith('server-2>'))).toEqual([])
  })

  it('ligar no disjuntor em lote tira os fios diretos pro parceiro, e avisa quantos', () => {
    for (const s of SERVERS) connect(s, 'partner-1')
    connect('breaker-1', 'partner-1')
    pickEndpoint('breaker-1')
    for (const s of SERVERS) pickEndpoint(s, true)
    connectMarked()
    for (const s of SERVERS) {
      expect(wires()).toContain(`${s}>breaker-1`)
      expect(wires()).not.toContain(`${s}>partner-1`)
    }
    expect(game.get().note?.notice).toMatchObject({ type: 'path-swapped', count: 4 })
  })
})
