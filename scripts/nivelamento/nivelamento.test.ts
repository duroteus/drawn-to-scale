import { describe, expect, it, vi } from 'vitest'
import type { Cause, SimResult } from '../../src/engine/types.ts'
import type { GameLevel } from '../../src/game/levels.ts'
import { differences } from './changes.ts'
import { cites, statementCheck, statementRow } from './enunciado.ts'
import { loadGame, sheetById } from './game.ts'
import type { Game, SheetText } from './game.ts'
import { difficulty, understands } from './players.ts'
import { laudoCheck } from './laudo.ts'
import { laudoLines, laudoTable, numbersIn, openingLines, statementLines, statementTable } from './print.ts'
import { basics, causeMix, drawBuilds, reportCheck, whoFalls } from './probes.ts'
import { Sheet } from './sheet.ts'

/**
 * Quem mede também precisa de prova. Aqui os defeitos são plantados de propósito, em cópias
 * das pranchas, e o programa tem que achar cada um. Nada disto fala das pranchas de verdade.
 */

// Estes testes jogam partidas inteiras. Com o computador ocupado, alguns passam dos 5 s de costume.
vi.setConfig({ testTimeout: 30_000 })

const game = await loadGame()

/** Uma prancha igual a outra, com alguma coisa trocada. */
const planted = (id: string, change: (level: GameLevel) => Partial<GameLevel>): GameLevel => {
  const level = sheetById(game, id)
  return { ...level, ...change(level) } as GameLevel
}

/** O mesmo jogo, com o ensaio dizendo outra coisa. */
const lying = (twist: (run: SimResult) => SimResult): Game => ({ ...game, runTest: (design, level) => twist(game.runTest(design, level)) })

describe('a montagem escrita', () => {
  it('volta a ser a mesma depois de lida, em toda prancha', () => {
    for (const level of game.SHEETS) {
      const sheet = new Sheet(game, level)
      for (const build of [sheet.fromDesign(game.solve(level)), ...drawBuilds(sheet, 20)]) expect(sheet.say(sheet.parse(sheet.say(build))), level.id).toBe(sheet.say(build))
    }
  })

  it('dá o mesmo resultado que o desenho de verdade', () => {
    for (const level of game.SHEETS) {
      const sheet = new Sheet(game, level)
      const design = game.solve(level)
      const real = game.runTest(design, level).verdict
      const mine = sheet.run(sheet.fromDesign(design))
      expect([mine.passed, mine.cost, mine.total], level.id).toEqual([real.passed, real.cost, real.total])
    }
  })

  it('recusa o que a prancha não tem', () => {
    const sheet = new Sheet(game, sheetById(game, 'embarque'))
    expect(() => sheet.parse('lb server(C4) banco')).toThrow('Peça desconhecida')
    expect(() => sheet.parse('server(C4+C4+C4+C4+C4) db')).toThrow('só deixa acrescentar')
    expect(() => sheet.parse('server(P) db')).toThrow('não tem "P"')
    expect(() => sheet.parse('server(C4) db worker')).toThrow('não tem worker')
  })

  it('escreve a escolha de cada peça junto da máquina dela, e só onde a prancha abre', () => {
    const [results, score, other] = ['resultado', 'placar', 'embarque'].map((id) => new Sheet(game, sheetById(game, id)))
    const users = (sheet: Sheet, text: string) => sheet.toDesign(sheet.parse(text)).nodes.find((n) => n.kind === 'client')!
    expect(users(results, 'client(wait) server(C4) db').retry).toBe('wait')
    // Quem não escreve fica com a primeira opção, que é a da folha.
    expect(results.say(results.parse('server(C4) db(C2)'))).toBe('client(now) server(C4) db(C2)')
    const cache = score.toDesign(score.parse('server(C4) cache(M2:stale) db')).nodes.find((n) => n.kind === 'cache')
    expect(cache).toMatchObject({ machine: 'M2', refill: 'stale' })
    expect(score.say(score.parse('server(C4) cache(stale) db(C2)'))).toBe('server(C4) cache(G1:stale) db(C2)')
    expect(() => results.parse('client(sempre) server(C4) db')).toThrow('Aqui se escolhe entre now, never, wait')
    expect(() => other.parse('client(wait) server(C4) db')).toThrow('client não tem "wait"')
    expect(other.say(other.parse('server(C4) db(C2)'))).not.toContain('client')
  })
})

describe('quem lê o laudo', () => {
  it('entende todo conselho que tem alguma coisa pra fazer', () => {
    // Nestes, o próprio texto diz que não há o que mudar, ou o que falta é um fio (que aqui nunca falta).
    const nothing: Cause['reason'][] = ['limited', 'breaker-open', 'breaker-timeout', 'no-partner', 'no-handler', 'cdn-no-origin']
    const missed = new Set<string>()
    for (const level of game.SHEETS) {
      const sheet = new Sheet(game, level)
      difficulty(sheet, 'laudo', 5)
      for (const { build, result } of [...sheet.seen.values()]) {
        const design = sheet.toDesign(build)
        for (const cause of result.causes) {
          const { fix } = game.pt.advise(cause, design, game.scopeOf(level, design))
          // "Não dá pra zerar", sem nada depois que diminua a perda. Ou o servidor lotou com o estoque
          // todo na folha e nada pra tirar dele: a saída está no conselho de outra causa.
          if (nothing.includes(cause.reason) || understands(fix) || /já diminui a perda|a troca leva esse tempo|não tem desvio|o que está segurando as vagas/.test(fix)) continue
          missed.add(`${cause.reason}: ${fix}`)
        }
      }
    }
    expect([...missed]).toEqual([])
  })
})

describe('a tabela de causas', () => {
  const mix = (id: string) => causeMix(new Sheet(game, sheetById(game, id)), 12)

  it('conta cada reprovada numa classe só, a da primeira linha do laudo', () => {
    const { of, classes } = mix('feed-1')
    const counted = Object.values(classes).reduce((sum, n) => sum + n, 0)
    expect(counted).toBeGreaterThan(3)
    // O que falta pro total reprovou sem perder pedido: só estourou o orçamento.
    expect(counted).toBeLessThanOrEqual(of)
  })

  it('acha em cada prancha a causa que ela ensina', () => {
    // Feed 1: o servidor lota esperando o banco. Parceiro travou: esperando o serviço de fora.
    expect(mix('feed-1').classes['espera-banco']).toBeGreaterThan(0)
    expect(mix('parceiro-travou').classes['espera-parceiro']).toBeGreaterThan(0)
    // Pane às seis: a peça cai. Sem nada de fora, ninguém espera parceiro.
    const crash = mix('pane-as-seis').classes
    expect(crash.queda).toBeGreaterThan(0)
    expect(crash['espera-parceiro']).toBe(0)
  })

  it('aponta a peça que não ajudou: na etapa 2 da loja, o limitador sem robô pra cortar', () => {
    const sheet = new Sheet(game, sheetById(game, 'loja-2'))
    expect(sheet.test(sheet.parse('cdn limiter lb server(5) cache db queue worker(2) partner')).result.useless).toEqual(['limiter'])
    expect(sheet.test(sheet.parse('cdn lb server(5) cache db queue worker(2) partner')).result.useless).toEqual([])
  })
})

describe('a conferência do laudo', () => {
  const check = (from: Game, id: string) => {
    const sheet = new Sheet(from, sheetById(from, id))
    return laudoCheck(sheet, difficulty(sheet, 'laudo', 10).failures, 60)
  }
  const share = (t: { count: number; of: number }) => t.count / t.of

  it('no jogo de verdade, quase todo conselho melhora e nenhuma reprovada fica sem saída', () => {
    const honest = check(game, 'saiu-no-jornal')
    expect(honest.sample).toBeGreaterThan(10)
    expect(honest.lines.of).toBeGreaterThan(10)
    expect(share(honest.lines)).toBeLessThan(0.2)
    expect(share(honest.deadEnds)).toBeLessThan(0.1)
    expect(honest.noClue.count).toBe(0)
    expect(honest.toRead.length).toBeGreaterThan(0)
    expect(honest.toRead.length).toBeLessThanOrEqual(3)
  })

  it('acha o conselho que não serve: o laudo que só manda pôr uma CDN onde não há arquivo pra entregar', () => {
    // Robô na porta tem CDN no estoque e só consulta no ensaio: a CDN não muda nada.
    const useless: Game = { ...game, pt: { ...game.pt, advise: () => ({ fix: 'Pra evitar, uma CDN entrega os arquivos sem passar pelo servidor.', note: '' }) } }
    const wrong = check(useless, 'robo-na-porta')
    expect(wrong.lines.of).toBeGreaterThan(5)
    expect(share(wrong.lines)).toBeGreaterThan(0.9)
    expect(share(wrong.deadEnds)).toBeGreaterThan(0.9)
    expect(share(check(game, 'robo-na-porta').lines)).toBeLessThan(0.3)
  })

  it('acha o laudo que abre pelo que não tem conserto', () => {
    // Uma linha de corte de limitador na frente de todas: o conselho dela diz que não há o que fazer.
    const first: Cause = { reason: 'limited', node: 0, count: 999, job: false }
    const opened = check(lying((run) => ({ ...run, verdict: { ...run.verdict, causes: run.verdict.causes.length ? [first, ...run.verdict.causes] : [] } })), 'saiu-no-jornal')
    expect(opened.first.of).toBeGreaterThan(10)
    expect(share(opened.first)).toBeGreaterThan(0.8)
    const honest = check(game, 'saiu-no-jornal').first
    expect(honest.of === 0 || share(honest) < 0.2).toBe(true)
  })

  it('acha o número da linha que não bate com o que a peça mostra', () => {
    const inflated = check(lying((run) => ({ ...run, stats: run.stats.map((s) => ({ ...s, rejected: s.rejected * 3 + 5 })) })), 'saiu-no-jornal')
    expect(inflated.counts.of).toBeGreaterThan(10)
    expect(share(inflated.counts)).toBeGreaterThan(0.9)
    expect(share(check(game, 'saiu-no-jornal').counts)).toBeLessThan(0.1)
  })

  it('acha a peça apontada como sobra que faz falta', () => {
    // No Cardápio o cache é a ideia da prancha: um laudo que chama ele de sobra está errado.
    const blind: Game = {
      ...game,
      unhelpful: (_run, design) => design.nodes.flatMap((n, node) => (n.kind === 'cache' ? [{ node, why: 'no-hit' as const, hits: 0, of: 100 }] : [])),
    }
    const wrong = check(blind, 'cardapio')
    expect(wrong.useless.of).toBeGreaterThan(3)
    expect(share(wrong.useless)).toBeGreaterThan(0.5)
    expect(check(game, 'cardapio').useless.count).toBe(0)
  })

  it('não quebra na prancha em que ninguém reprova: não há laudo pra conferir', () => {
    // A primeira do tutorial passa do jeito que vem.
    const none = check(game, 'no-ar')
    expect(none).toMatchObject({ sample: 0, toRead: [] })
    expect(laudoLines(new Sheet(game, sheetById(game, 'no-ar')), none).join(' ')).toContain('não há laudo pra conferir')
  })

  it('escreve o bloco de cada prancha e a tabela que junta todas', () => {
    const sheet = new Sheet(game, sheetById(game, 'saiu-no-jornal'))
    const row = { id: 'saiu-no-jornal', check: check(game, 'saiu-no-jornal') }
    const block = laudoLines(sheet, row.check)
    expect(block[0]).toMatch(/^CONFERÊNCIA DO LAUDO \(reprovadas conferidas: \d+\)$/)
    for (const question of ['1. Culpa a peça certa?', '2. O conselho funciona?', '3. A primeira linha é a que importa?', '4. Deixa sem saída?', '5. Os números batem?']) expect(block.join('\n')).toContain(question)
    const table = laudoTable([row, row])
    expect(table[0]).toMatch(/^prancha\s+reprovadas\s+culpa/)
    expect(table[3]).toMatch(new RegExp(`^todas juntas\\s+${row.check.sample * 2}\\s`))
  })
})

describe('defeitos plantados', () => {
  it('acha a prancha que não pede nada', () => {
    const easy = planted('embarque', () => ({ requirements: [{ type: 'success', min: 0.01 }, { type: 'budget', max: 2000 }] }))
    const { chute, opens } = basics(new Sheet(game, easy), { games: 10, climb: 0 })
    expect(opens.first).toBe(true)
    expect(chute).toMatchObject({ median: 1, rate: 1 })
  })

  it('acha a montagem feita pra uma queda que dá pra prever, e não acusa quando qualquer uma cai', () => {
    const target = (pick: 'busiest' | 'each') => planted('ultimo-dia', (l) => ({ events: l.events.map((e) => ({ ...e, target: { kind: 'server', pick } })) }))
    const check = (level: GameLevel) => {
      const sheet = new Sheet(game, level)
      return whoFalls(sheet, difficulty(sheet, 'laudo', 15).endings, 50)!
    }
    const known = check(target('busiest'))
    expect(known.endings.lucky).toBeGreaterThan(known.endings.checked / 2)
    expect(known.bestLucky).not.toBeNull()
    expect(check(target('each'))).toMatchObject({ rule: 'each', lucky: 0, bestLucky: null })
  })

  it('acha o laudo que culpa a peça errada', () => {
    const level = sheetById(game, 'saiu-no-jornal')
    const againstDb = (from: Game) => {
      const sheet = new Sheet(from, level)
      return reportCheck(sheet, difficulty(sheet, 'laudo', 10).failures, 60).accusations.find((a) => a.kind === 'db')!
    }
    const honest = againstDb(game)
    expect(honest.innocent / honest.accused).toBeLessThan(0.1)
    // Toda culpa de um servidor cheio vai pro banco, que é o último do desenho.
    const swap = (causes: Cause[], db: number) => causes.map((c) => (c.reason === 'overload' ? { ...c, node: db } : c))
    const framed = againstDb(lying((run) => ({ ...run, verdict: { ...run.verdict, causes: swap(run.verdict.causes, run.stats.length - 1) } })))
    expect(framed.innocent / framed.accused).toBeGreaterThan(0.5)
    expect(framed.culprits.server).toBeGreaterThan(0)
  })

  it('acha o laudo que reprova pela demora sem dizer onde ela está', () => {
    const level = sheetById(game, 'ultimo-dia')
    const check = (from: Game) => {
      const sheet = new Sheet(from, level)
      return reportCheck(sheet, difficulty(sheet, 'laudo', 10).failures, 60).silentAlone
    }
    expect(check(game)).toMatchObject({ count: 0, example: null })
    const mute = check(lying((run) => ({ ...run, verdict: { ...run.verdict, causes: run.verdict.causes.filter((c) => c.reason !== 'late') } })))
    expect(mute.count / mute.of).toBeGreaterThan(0.5)
  })

  it('acha o laudo que manda dividir melhor quando não há folga nenhuma', () => {
    const level = sheetById(game, 'ultimo-dia')
    const check = (from: Game) => {
      const sheet = new Sheet(from, level)
      return reportCheck(sheet, difficulty(sheet, 'laudo', 10).failures, 60).noRoom
    }
    const honest = check(game)
    expect(honest.of).toBeGreaterThan(20)
    expect(honest.count / honest.of).toBeLessThan(0.1)
    // Toda fila vira problema de divisão, com um vizinho qualquer de álibi.
    const blind = (causes: Cause[]) => causes.map((c) => (c.reason === 'timeout' || c.reason === 'late' ? { ...c, spare: 0 } : c))
    const wrong = check(lying((run) => ({ ...run, verdict: { ...run.verdict, causes: blind(run.verdict.causes) } })))
    expect(wrong.count / wrong.of).toBeGreaterThan(0.25)
  })

  it('acha o laudo que põe a culpa na repetição quando ela não era o problema', () => {
    const sheet = new Sheet(game, sheetById(game, 'resultado'))
    const { failures } = difficulty(sheet, 'laudo', 10)
    const check = (list: typeof failures) => reportCheck(sheet, list, 60).noWaste
    const honest = check(failures)
    expect(honest.of).toBeGreaterThan(5)
    expect(honest.count / honest.of).toBeLessThan(0.2)
    // Toda peça cheia vira repetição, até com o aplicativo esperando ou sem insistir.
    const blame = (causes: Cause[]) => causes.map((c): Cause => (c.node > 0 ? { ...c, waste: { kind: 'again', count: 9, of: 10 } } : c))
    const wrong = check(failures.map((t) => ({ ...t, result: { ...t.result, causes: blame(t.result.causes), shown: t.result.shown.map((line) => ({ ...line, cause: blame([line.cause])[0] })) } })))
    expect(wrong.count / wrong.of).toBeGreaterThan(0.4)
  })
})

describe('a conferência do enunciado', () => {
  /** O mesmo jogo, com outro texto numa prancha. */
  const rewritten = (id: string, change: (text: SheetText) => Partial<SheetText>, locale: 'pt' | 'en' = 'pt'): Game => {
    const texts = game[locale]
    return { ...game, [locale]: { ...texts, levels: { ...texts.levels, [id]: { ...texts.levels[id], ...change(texts.levels[id]) } } } }
  }
  const checked = (from: Game, id: string) => {
    const check = statementCheck(new Sheet(from, sheetById(from, id)))
    return { check, row: statementRow(id, check) }
  }
  const SITUATION = { ask: 'Projete a venda de passagens.', story: ['Uma companhia aérea vende passagens. No pico são 400 buscas por segundo, e hoje tudo roda num servidor só.'], scenario: 'O movimento sobe até 400 buscas por segundo.' }

  it('não acusa a história que só conta a situação', () => {
    const { check, row } = checked(rewritten('embarque', () => SITUATION), 'embarque')
    expect(row).toMatchObject({ told: [], outside: [], sizes: [] })
    expect(check.sentences).toEqual([])
  })

  it('acha a história que dá a peça, o tamanho, a quantidade e o preço da saída', () => {
    const told = rewritten('embarque', () => ({ ...SITUATION, story: [...SITUATION.story, 'O servidor se resolve com uma máquina de 2 núcleos. O banco C8 custa R$ 720, e o Cache resolve com dois servidores. A fila não ajuda.'] }))
    const { check, row } = checked(told, 'embarque')
    expect(row.told).toEqual(['cache'])
    expect(row.outside).toEqual(['queue'])
    expect(row.sizes).toEqual(expect.arrayContaining(['2 núcleos', 'C8', 'R$ 720', 'dois servidores']))
    expect(check.sentences.map((s) => s.passage)).toEqual(['história', 'história', 'história'])
    expect(statementLines(new Sheet(told, sheetById(told, 'embarque')), check).join('\n')).toContain('"O servidor se resolve com uma máquina de 2 núcleos."')
  })

  it('não conta o orçamento repetido, "um servidor" nem o 4 de "1,4 núcleo" como máquina de 4', () => {
    const sheet = new Sheet(game, sheetById(game, 'embarque'))
    const money = game.pt.format.money(sheet.budget)
    expect(cites(`Custar até ${money} por mês, com um servidor só.`, 'pt', sheet).sizes).toEqual([])
    expect(cites('O banco fica com 1,4 núcleo.', 'pt', sheet).sizes).toEqual(['1,4 núcleo'])
    expect(cites('São 400 leituras por segundo e 5 MB por pedido.', 'pt', sheet).sizes).toEqual([])
  })

  it('lê o inglês do mesmo jeito', () => {
    const sheet = new Sheet(game, sheetById(game, 'embarque'))
    expect(cites('A 4-core database costs $720, and two servers behind a load balancer are enough.', 'en', sheet)).toEqual({ pieces: ['lb', 'server', 'db'], sizes: ['4-core', 'two servers', '$720'] })
  })

  it('avisa quando só um dos idiomas cita uma peça', () => {
    const { check } = checked(rewritten('embarque', (t) => ({ hints: [`${t.hints[0]} A CDN would not help.`, ...t.hints.slice(1)] }), 'en'), 'embarque')
    expect(check.passages.find((p) => p.name === 'dica 1')!.onlyIn).toEqual({ pt: [], en: ['cdn'] })
  })

  it('numa entrevista, só conta como peça a pôr a que a etapa anterior não tinha', () => {
    const first = game.SHEETS.find((l) => l.kind === 'case' && l.number === 1)!
    const second = game.trackOf(first)[1]
    const had = new Set(game.solve(first).nodes.map((n) => n.kind))
    const { check } = checked(game, second.id)
    expect(check.previous).toBe(first.id)
    // O que a etapa anterior já tinha só volta a ser "a pôr" se esta pedir mais do mesmo.
    const count = (level: GameLevel, kind: string) => game.solve(level).nodes.filter((n) => n.kind === kind).length
    for (const kind of check.toAdd) expect(!had.has(kind) || count(second, kind) > count(first, kind), kind).toBe(true)
    expect(checked(game, first.id).check.previous).toBeNull()
  })

  it('mostra só o que está na tela antes do primeiro ensaio', () => {
    for (const locale of ['pt', 'en'] as const) {
      const level = sheetById(game, 'embarque')
      const text = game[locale].levels[level.id]
      const shown = openingLines(new Sheet(game, level), locale).join('\n')
      expect(shown).toContain(text.story[0])
      expect(shown).toContain(text.scenario)
      for (const hidden of [...text.hints, text.lesson.body, text.lesson.title]) expect(shown).not.toContain(hidden)
    }
  })

  it('roda em toda prancha, e a tabela tem uma linha pra cada', () => {
    const rows = game.SHEETS.map((level) => statementRow(level.id, statementCheck(new Sheet(game, level))))
    const table = statementTable(rows)
    for (const level of game.SHEETS) expect(table.some((line) => line.trimStart().startsWith(`${level.id} `)), level.id).toBe(true)
  })
})

describe('o que mudou', () => {
  const level = sheetById(game, 'pane-as-seis')
  const others = game.SHEETS.filter((l) => l.id !== level.id)
  const before = (change: Partial<Game>): string[] => differences(game, level, { ...game, ...change })

  it('não acusa a prancha que continua igual', () => {
    expect(before({})).toEqual([])
  })

  it('diz se foram os dados, os textos, o motor ou o laudo', () => {
    expect(before({ SHEETS: others })).toEqual(['prancha nova'])
    expect(before({ SHEETS: [...others, { ...level, seed: level.seed + 1 } as GameLevel] })).toEqual(['os dados'])
    const story = { ...game.en.levels[level.id], ask: 'Something else.' }
    expect(before({ en: { ...game.en, levels: { ...game.en.levels, [level.id]: story } } })).toEqual(['os textos'])
    expect(before({ runTest: lying((run) => ({ ...run, verdict: { ...run.verdict, ok: run.verdict.ok - 1 } })).runTest })).toEqual(['o resultado do mesmo desenho'])
    expect(before({ pt: { ...game.pt, explain: () => 'Outra explicação.' } })).toEqual(['o laudo'])
  })
})

it('lê os números de um texto do mesmo jeito nos dois idiomas', () => {
  expect(numbersIn('Custa R$ 1.500 e leva 2,5 s, com 3 vagas.', 'pt')).toEqual(numbersIn('It costs $1,500 and takes 2.5 s, with 3 slots.', 'en'))
  expect(numbersIn('São 86.400 segundos.', 'pt')).toEqual(['86400'])
})
