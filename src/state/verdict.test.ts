import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { solveById } from '../game/solutions.ts'
import { replay, skipToEnd, stopClock } from './clock.ts'
import { backToDrawing, connect, game, openSheet, place, runSheet, unlockEverything, watchCase } from './game.ts'
import { beginTutorial, endTutorial } from './tutorial.ts'
import { closeVerdict, verdictOpen } from './verdict.ts'

const original = game.get()

/** Põe na folha a solução de referência da prancha aberta. */
function solve(): void {
  const s = game.get()
  game.set({ ...s, designs: { ...s.designs, [s.levelId]: solveById(s.levelId) } })
}

function open(id: string): void {
  unlockEverything()
  openSheet(id)
}

describe('o laudo em janela', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    game.set(original)
  })
  afterEach(() => {
    endTutorial()
    stopClock()
    closeVerdict()
    vi.unstubAllGlobals()
  })

  it('abre quando o ensaio chega ao fim, aprovado ou reprovado, e não antes', () => {
    open('saiu-no-jornal')
    runSheet()
    expect(verdictOpen.get()).toBe(false)
    skipToEnd()
    expect(game.get().result?.verdict.passed).toBe(false)
    expect(verdictOpen.get()).toBe(true)

    backToDrawing()
    expect(verdictOpen.get()).toBe(false)
    solve()
    runSheet()
    skipToEnd()
    expect(game.get().result?.verdict.passed).toBe(true)
    expect(verdictOpen.get()).toBe(true)
  })

  it('fecha ao rever o ensaio e não volta a abrir no fim da repetição', () => {
    open('saiu-no-jornal')
    solve()
    runSheet()
    skipToEnd()
    expect(verdictOpen.get()).toBe(true)
    replay()
    expect(verdictOpen.get()).toBe(false)
    skipToEnd()
    expect(verdictOpen.get()).toBe(false)
  })

  it('fechada pelo jogador, continua fechada até o próximo ensaio', () => {
    open('saiu-no-jornal')
    runSheet()
    skipToEnd()
    closeVerdict()
    // Qualquer mudança de estado com o mesmo laudo na tela não reabre.
    game.set((s) => ({ ...s, note: null, peek: 'server' }))
    expect(verdictOpen.get()).toBe(false)
    backToDrawing()
    runSheet()
    skipToEnd()
    expect(verdictOpen.get()).toBe(true)
  })

  it('fecha ao seguir pra próxima prancha e ao voltar pro desenho no meio do ensaio', () => {
    open('saiu-no-jornal')
    solve()
    runSheet()
    skipToEnd()
    expect(verdictOpen.get()).toBe(true)
    openSheet('pane-as-seis')
    expect(verdictOpen.get()).toBe(false)

    runSheet()
    backToDrawing()
    expect(game.get().revealed).toBe(true)
    expect(verdictOpen.get()).toBe(false)
  })

  it('fecha ao assistir a outro ensaio da lista e não reabre quando ele termina', () => {
    open('embarque')
    solve()
    runSheet()
    skipToEnd()
    expect(game.get().result?.cases?.all.length).toBeGreaterThan(1)
    expect(verdictOpen.get()).toBe(true)
    watchCase(0)
    expect(verdictOpen.get()).toBe(false)
    skipToEnd()
    expect(verdictOpen.get()).toBe(false)
  })

  it('no tutorial, abre só na aprovação: a reprovação é a aula, e o guia explica na faixa dele', () => {
    beginTutorial()
    place('server')
    place('db')
    connect('client-1', 'server-1')
    connect('server-1', 'db-1')
    runSheet()
    skipToEnd()
    expect(game.get().result?.verdict.passed).toBe(true)
    expect(verdictOpen.get()).toBe(true)

    openSheet('maquina-maior')
    runSheet()
    skipToEnd()
    expect(game.get().result?.verdict.passed).toBe(false)
    expect(verdictOpen.get()).toBe(false)
  })
})
