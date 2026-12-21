import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ADVANCED, LEVELS, levelById } from '../game/levels.ts'
import { advancedOpen, chooseMachine, connect, designOf, dragEnd, dragTo, furthestOpen, game, isUnlocked, openSheet, place, relock, undo, unlockEverything } from './game.ts'

// O relógio da reprodução usa o quadro de animação do navegador; aqui ele não precisa rodar.
vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

describe('destravar e voltar a seguir a ordem', () => {
  beforeEach(() => {
    game.set((s) => ({ ...s, levelId: 'no-ar', unlockAll: false, progress: {} }))
  })

  it('sem progresso, só a primeira folha de cada trilha abre', () => {
    const s = game.get()
    expect(isUnlocked(s, levelById('no-ar'))).toBe(true)
    expect(isUnlocked(s, levelById('maquina-maior'))).toBe(false)
    expect(isUnlocked(s, levelById('encurtador-1'))).toBe(true)
    expect(isUnlocked(s, levelById('encurtador-2'))).toBe(false)
  })

  it('a folha mais adiantada é a seguinte à última aprovada', () => {
    const s = { ...game.get(), progress: { 'no-ar': { passed: true }, 'maquina-maior': { passed: true } } }
    expect(furthestOpen(s, levelById('foto-de-pao')).id).toBe('saiu-no-jornal')
    expect(furthestOpen(s, levelById('encurtador-3')).id).toBe('encurtador-1')
  })

  it('voltar a seguir a ordem tira o jogador de uma folha que ficou trancada', () => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'foto-de-pao', progress: { 'no-ar': { passed: true } } }))
    relock()
    const s = game.get()
    expect(s.unlockAll).toBe(false)
    expect(s.levelId).toBe('maquina-maior')
  })

  it('e não mexe na folha aberta quando ela continua liberada', () => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'maquina-maior', progress: { 'no-ar': { passed: true } } }))
    relock()
    expect(game.get().levelId).toBe('maquina-maior')
  })
})

describe('modo avançado', () => {
  const first = ADVANCED[0]
  const allPassed = Object.fromEntries(LEVELS.map((l) => [l.id, { passed: true }]))

  beforeEach(() => {
    game.set((s) => ({ ...s, levelId: 'no-ar', mode: 'edit', unlockAll: false, progress: {} }))
  })

  it('fica trancado até as nove pranchas do projeto estarem aprovadas', () => {
    expect(advancedOpen(game.get())).toBe(false)
    expect(isUnlocked(game.get(), first)).toBe(false)

    const almost = { ...allPassed, 'dia-das-maes': { passed: false } }
    expect(isUnlocked({ ...game.get(), progress: almost }, first)).toBe(false)
    expect(isUnlocked({ ...game.get(), progress: allPassed }, first)).toBe(true)
  })

  it('abre junto com tudo quando o jogador destrava as pranchas', () => {
    unlockEverything()
    expect(isUnlocked(game.get(), first)).toBe(true)
  })

  it('progresso que aponta pra uma prancha avançada trancada volta pras pranchas do projeto', () => {
    const s = { ...game.get(), progress: { 'no-ar': { passed: true } } }
    expect(furthestOpen(s, first).id).toBe('maquina-maior')
  })

  it('troca a máquina de uma peça só numa prancha avançada', () => {
    place('server')
    const basic = designOf(game.get())
    chooseMachine('server-1', 'C4')
    expect(designOf(game.get())).toBe(basic)

    unlockEverything()
    openSheet(first.id)
    place('server')
    chooseMachine('server-1', 'C4')
    expect(designOf(game.get()).nodes.find((n) => n.id === 'server-1')?.machine).toBe('C4')
  })
})

describe('arrastar uma peça', () => {
  const room = { left: 40, top: 20, right: 60, bottom: 30 }
  const server = () => designOf(game.get()).nodes.find((n) => n.id === 'server-1')

  beforeEach(() => {
    game.set((s) => ({ ...s, levelId: 'no-ar', unlockAll: false, progress: {}, mode: 'edit', past: [], future: [], designs: { ...s.designs, 'no-ar': structuredClone(levelById('no-ar').preset) } }))
    place('server')
    connect('client-1', 'server-1')
  })

  it('na mão, fica exatamente onde o cursor leva, sem pular pra linha da malha', () => {
    dragTo('server-1', 333, 217)
    expect(server()).toMatchObject({ x: 333, y: 217 })
  })

  it('ao soltar, encaixa na linha mais próxima, e conta como uma ação só', () => {
    const steps = game.get().past.length
    dragTo('server-1', 333, 217)
    dragTo('server-1', 349, 231)
    dragEnd()
    expect(server()).toMatchObject({ x: 340, y: 240 })
    expect(game.get().past.length).toBe(steps + 1)
  })

  it('solta a menos de meia casa de onde estava: volta pro lugar e não entra no histórico', () => {
    const before = { x: server()!.x, y: server()!.y }
    const steps = game.get().past.length
    dragTo('server-1', before.x + 7, before.y - 6)
    dragEnd()
    expect(server()).toMatchObject(before)
    expect(game.get().past.length).toBe(steps)
  })

  it('sem folga, não sai da folha', () => {
    dragTo('server-1', -80, 9000)
    expect(server()).toMatchObject({ x: 0, y: 480 })
  })

  it('com folga, sai da folha até a margem (o caminho da lixeira) e volta pra dentro ao soltar', () => {
    dragTo('server-1', 5000, 5000, room)
    expect(server()).toMatchObject({ x: 980 + 60, y: 480 + 30 })
    dragEnd()
    expect(server()).toMatchObject({ x: 980, y: 480 })
  })

  it('soltar na lixeira tira a peça e os fios, e desfazer traz tudo de volta no lugar de antes', () => {
    const before = structuredClone(designOf(game.get()))
    dragTo('server-1', 1030, 505, room)
    dragEnd('remove')
    expect(server()).toBeUndefined()
    expect(designOf(game.get()).wires).toHaveLength(0)
    undo()
    expect(designOf(game.get())).toEqual(before)
  })

  it('arrasto cancelado deixa tudo como estava', () => {
    const before = structuredClone(designOf(game.get()))
    dragTo('server-1', 1030, 505, room)
    dragEnd('cancel')
    expect(designOf(game.get())).toEqual(before)
  })
})

describe('soltar uma peça em cima de um fio', () => {
  const wires = () => designOf(game.get()).wires.map((w) => w.id).sort()

  // A prancha 11 já vem com o servidor ligado nos clientes: é o fio em que o balanceador entra.
  beforeEach(() => {
    game.set((s) => ({ ...s, levelId: 'dia-das-maes', unlockAll: true, mode: 'edit', past: [], future: [], designs: { ...s.designs, 'dia-das-maes': structuredClone(levelById('dia-das-maes').preset) } }))
  })

  it('da bancada: a peça fica onde foi solta e entra no fio, numa ação só', () => {
    const before = structuredClone(designOf(game.get()))
    const steps = game.get().past.length
    place('lb', { x: 200, y: 300 }, 'client-1>server-1')
    expect(wires()).toContain('client-1>lb-1')
    expect(wires()).toContain('lb-1>server-1')
    expect(wires()).not.toContain('client-1>server-1')
    expect(designOf(game.get()).nodes.find((n) => n.id === 'lb-1')).toMatchObject({ x: 200, y: 300 })
    expect(game.get().past.length).toBe(steps + 1)
    undo()
    expect(designOf(game.get())).toEqual(before)
  })

  it('da bancada, num fio em que ela não entra: pousa ao lado, sem ligar nada', () => {
    place('cache', { x: 200, y: 300 }, 'client-1>server-1')
    expect(wires()).toContain('client-1>server-1')
    const cache = designOf(game.get()).nodes.find((n) => n.kind === 'cache')
    expect(cache).toBeDefined()
    expect(cache).not.toMatchObject({ x: 200, y: 300 })
    expect(wires().some((id) => id.includes('cache'))).toBe(false)
  })

  it('peça solta que já estava na folha: arrastar pra cima do fio liga, e um Desfazer volta tudo', () => {
    place('lb')
    const before = structuredClone(designOf(game.get()))
    const steps = game.get().past.length
    dragTo('lb-1', 201, 303)
    dragEnd('move', 'client-1>server-1')
    expect(wires()).toContain('client-1>lb-1')
    expect(wires()).toContain('lb-1>server-1')
    expect(game.get().past.length).toBe(steps + 1)
    undo()
    expect(designOf(game.get())).toEqual(before)
  })
})
