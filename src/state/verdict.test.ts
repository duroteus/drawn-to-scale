import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { solveById } from '../game/solutions.ts'
import { clock, clockView, replay, seek, skipToEnd, stopClock } from './clock.ts'
import {
  backToDrawing, choose, connect, designOf, disconnect, game, hasReport, nudge, openSheet, place,
  runSheet, shownRun, undo, unlockEverything, watchCase,
} from './game.ts'
import { beginTutorial, endTutorial } from './tutorial.ts'
import { closeVerdict, openVerdict, verdictOpen } from './verdict.ts'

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

  it('o atalho só abre depois do resultado e pausa a repetição no instante atual', () => {
    open('saiu-no-jornal')
    runSheet()
    openVerdict()
    expect(verdictOpen.get()).toBe(false)
    expect(clockView.get().playing).toBe(true)
    skipToEnd()
    closeVerdict()
    openVerdict()
    expect(verdictOpen.get()).toBe(true)

    watchCase(null)
    expect(verdictOpen.get()).toBe(false)
    expect(clockView.get().playing).toBe(true)
    seek(3500, false)
    openVerdict()
    expect(verdictOpen.get()).toBe(true)
    expect(clockView.get().playing).toBe(false)
    expect(clock.t).toBe(3500)
  })

  it('permite rever o ensaio ou outro cenário a partir do desenho sem contar uma nova tentativa', () => {
    open('embarque')
    solve()
    runSheet()
    skipToEnd()
    const { result, revisions, progress } = game.get()
    for (const index of [0, null]) {
      backToDrawing()
      openVerdict()
      expect(verdictOpen.get()).toBe(true)
      watchCase(index)
      expect(verdictOpen.get()).toBe(false)
      expect(game.get().mode).toBe('play')
      expect(shownRun(game.get())).toBe(index === null ? result : result?.cases?.all[index].run)
      skipToEnd()
      expect(verdictOpen.get()).toBe(false)
      expect(game.get().revisions).toBe(revisions)
      expect(game.get().progress).toBe(progress)
    }
  })

  it('mover uma peça preserva o laudo, trocar o algoritmo o invalida e desfazer o recupera', () => {
    open('matricula')
    solve()
    runSheet()
    skipToEnd()
    backToDrawing()
    const design = designOf(game.get())
    nudge('lb-1', 20, 0)
    expect(designOf(game.get())).not.toEqual(design)
    expect(hasReport(game.get())).toBe(true)
    choose('lb-1', 'balance', 'round')
    expect(hasReport(game.get())).toBe(false)
    openVerdict()
    watchCase(null)
    expect(verdictOpen.get()).toBe(false)
    expect(game.get().mode).toBe('edit')
    undo()
    openVerdict()
    expect(verdictOpen.get()).toBe(true)
  })

  it('não reproduz os pedidos em fios trocados ao refazer uma ligação em outra ordem', () => {
    open('no-ar')
    solve()
    runSheet()
    skipToEnd()
    backToDrawing()
    const first = designOf(game.get()).wires[0]
    disconnect(first.id)
    expect(connect(first.from, first.to)).toBe(true)
    expect(designOf(game.get()).wires.at(-1)?.id).toBe(first.id)
    expect(hasReport(game.get())).toBe(false)
    watchCase(null)
    expect(game.get().mode).toBe('edit')
    undo()
    undo()
    expect(hasReport(game.get())).toBe(true)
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
