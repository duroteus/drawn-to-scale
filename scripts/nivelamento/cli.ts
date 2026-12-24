import { availableParallelism } from 'node:os'
import { parseArgs } from 'node:util'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import type { Wire } from '../../src/engine/types.ts'
import type { GameLevel } from '../../src/game/levels.ts'
import { changes } from './changes.ts'
import { statementCheck, statementRow } from './enunciado.ts'
import { loadGame, placeOf, sheetById } from './game.ts'
import type { Game } from './game.ts'
import { laudoOf } from './laudo.ts'
import { causeLines, curveLines, heading, laudoLines, laudoTable, measureLines, openingLines, rehearsalLines, rulesLines, sheetLines, statementLines, statementTable } from './print.ts'
import type { CauseRow, CurveRow, LaudoRow } from './print.ts'
import { FULL, basics, causeMix, measure, passesWithOtherTraffic } from './probes.ts'
import { Sheet } from './sheet.ts'

const HELP = `Mede o nivelamento das pranchas do Drawn to Scale. Não muda nenhum arquivo.

  node scripts/nivelamento/cli.ts <comando>

  regras                      as peças, os preços e o que vale em todas as pranchas
  mudaram                     quais pranchas estão diferentes da versão publicada, e em quê
  ver <pranchas>              tudo o que o jogador lê, nos dois idiomas, e o que os dados dizem
  enunciado <pranchas>        só o que está na tela antes do primeiro ensaio, sem dicas nem lição
  entrega <pranchas>          o que cada trecho do texto cita da montagem que passa: peças, tamanhos e preços
  medir <pranchas>            as medidas de cada prancha: dificuldade, atalhos, quem cai, sorte e laudo
  curva <pranchas>            a dificuldade de várias pranchas lado a lado, na ordem do jogo
  causas <pranchas>           de que as reprovadas de cada prancha reprovam: a causa da primeira linha do laudo
  laudos <pranchas>           a conferência do laudo: nas reprovadas de cada prancha, fazer o que ele manda melhora?
  ensaiar <prancha> "<montagem>"
                              roda uma montagem e mostra o que o jogador veria no fim do ensaio

<pranchas>: um ou mais nomes, uma trilha (projeto, encurtador, notificacoes, video, loja, feed, api, avancado), "todas"
ou "mudaram", que é o que vale quando não se diz nada.

<montagem>: peças com o tamanho de cada uma, como "lb server(M+P) cache db(G)". No modo avançado, a
máquina e o algoritmo: "lb(least) server(C4+C2+C2) cache(G1) db(C2)". "worker(2)" são dois workers. As outras
escolhas que uma prancha tiver (o "ver" diz quais) vão do mesmo jeito, e com dois-pontos depois da máquina:
"client(wait) cache(G1:one)". O que já vem na folha pode ser omitido, e com ~ fica sem fio:
"server(C8+C2~+C2~)". A ordem é a que está escrita. Todas as ligações que as regras deixam são feitas.

Opções
  --jogo <pasta>              mede o jogo de outra pasta
  --base <versão>             em "mudaram", o que comparar no lugar de origin/main
  --idioma en                 em "ensaiar" e em "enunciado", os textos em inglês
  --queda <peça>              em "ensaiar", quem é atingido, no lugar da regra da prancha ("server-2")
  --sem-acidente              em "ensaiar", nada cai nem falha
  --sem-fio "<a>><b>"         em "ensaiar", tira uma ligação ("server-1>cache-1"); pode repetir
  --sorteios <n>              em "ensaiar", roda também com o tráfego sorteado de outros n jeitos`

const TRACKS: Record<string, (level: GameLevel) => boolean> = {
  projeto: (l) => l.kind === 'project',
  entrevistas: (l) => l.kind === 'case',
  avancado: (l) => l.kind === 'advanced',
}

interface Job {
  command: 'medir' | 'curva' | 'causas' | 'laudos'
  id: string
}

/** O trabalho de uma prancha. Roda numa linha de execução à parte: cada uma leva de um segundo a quase um minuto. */
/** A conferência do laudo de uma prancha: o bloco dela já escrito, e as contas pra tabela que junta todas. */
interface LaudoWork {
  lines: string[]
  row: LaudoRow
}

function work(game: Game, { command, id }: Job): string[] | CurveRow | CauseRow | LaudoWork {
  const level = sheetById(game, id)
  const sheet = new Sheet(game, level)
  if (command === 'medir') return [heading(game, level), ...measureLines(sheet, measure(sheet))]
  if (command === 'laudos') {
    const check = laudoOf(sheet, FULL.games, FULL.sample)
    return { lines: [heading(game, level), ...laudoLines(sheet, check)], row: { id, check } }
  }
  if (command === 'causas') return { id, place: placeOf(game, level), mix: causeMix(sheet, FULL.games) }
  const { chute, laudo, space, shortest } = basics(sheet, { games: FULL.games, climb: 1500 })
  // As montagens ficam aqui: a tabela só usa os números.
  const slim = { endings: [], failures: [] }
  return { id, place: placeOf(game, level), basics: { chute: { ...chute, ...slim }, laudo: { ...laudo, ...slim }, space }, decisions: shortest?.decisions.length ?? null }
}

/** Divide as pranchas entre os núcleos da máquina e devolve na ordem pedida. */
async function inThreads<T>(root: string, jobs: Job[]): Promise<T[]> {
  const out: T[] = []
  // As do modo avançado demoram mais: começam antes, pra nenhuma sobrar sozinha no fim.
  const queue = jobs.map((_, i) => i).reverse()
  const thread = () =>
    new Promise<void>((done, fail) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: root })
      const next = () => {
        const i = queue.shift()
        if (i === undefined) void worker.terminate().then(() => done())
        else worker.postMessage({ i, job: jobs[i] })
      }
      worker.on('message', ({ i, result }: { i: number; result: T }) => {
        out[i] = result
        next()
      })
      worker.on('error', fail)
      next()
    })
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, availableParallelism() - 1)) }, thread))
  return out
}

/** As pranchas pedidas na linha de comando, na ordem do jogo e sem repetir. */
async function chosen(game: Game, names: string[], base: string): Promise<GameLevel[]> {
  const wanted = new Set<string>()
  for (const name of names.length ? names : ['mudaram']) {
    const track = TRACKS[name] ?? (name === 'todas' ? () => true : (l: GameLevel) => l.kind === 'case' && l.case === name)
    const list = name === 'mudaram' ? (await changes(game, base)).filter((c) => c.why.length).map((c) => c.id) : game.SHEETS.filter(track).map((l) => l.id)
    for (const id of list.length || name === 'mudaram' ? list : [sheetById(game, name).id]) wanted.add(id)
  }
  return game.SHEETS.filter((l) => wanted.has(l.id))
}

function rehearse(game: Game, [id, text]: string[], options: { idioma?: string; queda?: string; 'sem-acidente'?: boolean; 'sem-fio'?: string[]; sorteios?: string }): string[] {
  if (!id || !text) throw new Error('Diga a prancha e a montagem: ensaiar embarque "lb server(C4) db(C2)".')
  const sheet = new Sheet(game, sheetById(game, id))
  const build = sheet.parse(text)
  const full = sheet.toDesign(build)
  const cut = options['sem-fio'] ?? []
  const named = (list: Wire[]) => list.map((w) => w.id).join(', ')
  for (const wire of cut) if (!full.wires.some((w) => w.id === wire)) throw new Error(`Não há o fio "${wire}". Os que há: ${named(full.wires)}.`)
  const design = { ...full, wires: full.wires.filter((w) => !cut.includes(w.id)) }
  if (options.queda && !design.nodes.some((n) => n.id === options.queda)) throw new Error(`Não há a peça "${options.queda}". As que há: ${design.nodes.map((n) => n.id).join(', ')}.`)
  const level: GameLevel = options['sem-acidente'] ? { ...sheet.level, events: [] } : options.queda ? sheet.aimedAt(options.queda) : sheet.level
  const draws = Number(options.sorteios ?? 0)
  const luck = draws > 0 ? { draws, passes: passesWithOtherTraffic(sheet, design, draws, level) } : null
  const notes = [cut.length ? `sem ${cut.join(', ')}` : '', options['sem-acidente'] ? 'sem o acidente' : options.queda ? `quem é atingido é ${options.queda}` : ''].filter(Boolean)
  return [heading(game, sheet.level, notes.length ? ` · ${notes.join(' · ')}` : ''), ...rehearsalLines(sheet, options.idioma === 'en' ? game.en : game.pt, { build, design, run: game.runTest(design, level), luck })]
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ajuda: { type: 'boolean', short: 'h' },
      jogo: { type: 'string' },
      base: { type: 'string', default: 'origin/main' },
      idioma: { type: 'string' },
      queda: { type: 'string' },
      'sem-acidente': { type: 'boolean' },
      'sem-fio': { type: 'string', multiple: true },
      sorteios: { type: 'string' },
    },
  })
  const [command, ...rest] = positionals
  const print = (lines: string[]) => console.log(lines.join('\n'))
  if (!command || values.ajuda) return print([HELP])
  const game = await loadGame(values.jogo)

  switch (command) {
    case 'regras':
      return print(rulesLines(game))
    case 'ensaiar':
      return print(rehearse(game, rest, values))
    case 'mudaram': {
      const list = await changes(game, values.base)
      const same = list.filter((c) => !c.why.length)
      const width = Math.max(...list.map((c) => c.id.length)) + 2
      return print([
        `Comparado com ${values.base}:`,
        ...list.filter((c) => c.why.length).map((c) => `  ${c.id.padEnd(width)}${c.why.join(', ')}`),
        `  ${same.length === list.length ? 'nenhuma prancha mudou' : `iguais: ${same.map((c) => c.id).join(', ') || 'nenhuma'}`}`,
      ])
    }
    case 'ver':
    case 'enunciado':
    case 'entrega':
    case 'medir':
    case 'curva':
      break
    case 'laudos':
      break
    case 'causas':
      if (!game.classified) throw new Error('Esta versão do jogo ainda não classifica as causas do laudo.')
      break
    default:
      throw new Error(`Não existe o comando "${command}".\n\n${HELP}`)
  }

  const levels = await chosen(game, rest, values.base)
  if (!levels.length) return print([`Nenhuma prancha está diferente de ${values.base}. Diga quais quer, ou "todas".`])
  if (levels.length > 1) print([`${levels.length} pranchas: ${levels.map((l) => l.id).join(', ')}`, ''])
  if (command === 'ver') return print(levels.flatMap((level) => [heading(game, level), ...sheetLines(new Sheet(game, level)), '']))
  if (command === 'enunciado') return print(levels.flatMap((level) => [heading(game, level), ...openingLines(new Sheet(game, level), values.idioma === 'en' ? 'en' : 'pt'), '']))
  if (command === 'entrega') {
    const checks = levels.map((level) => ({ level, sheet: new Sheet(game, level) })).map(({ level, sheet }) => ({ level, sheet, check: statementCheck(sheet) }))
    const blocks = checks.flatMap(({ level, sheet, check }) => [heading(game, level), ...statementLines(sheet, check), ''])
    return print([...blocks, ...(checks.length > 1 ? [...statementTable(checks.map(({ level, check }) => statementRow(level.id, check))), ''] : []), 'Toda montagem citada roda de novo com: node scripts/nivelamento/cli.ts ensaiar <prancha> "<montagem>"'])
  }
  const jobs = levels.map(({ id }) => ({ command, id }))
  if (command === 'curva') return print(curveLines(await inThreads<CurveRow>(game.root, jobs)))
  if (command === 'causas') return print(causeLines(await inThreads<CauseRow>(game.root, jobs)))
  if (command === 'laudos') {
    const done = await inThreads<LaudoWork>(game.root, jobs)
    const again = 'Toda montagem citada roda de novo com: node scripts/nivelamento/cli.ts ensaiar <prancha> "<montagem>"'
    return print([...done.flatMap(({ lines }) => [...lines, '']), ...(done.length > 1 ? [...laudoTable(done.map(({ row }) => row)), ''] : []), again])
  }
  const measured = await inThreads<string[]>(game.root, jobs)
  print([...measured.flatMap((lines) => [...lines, '']), 'Toda montagem citada roda de novo com: node scripts/nivelamento/cli.ts ensaiar <prancha> "<montagem>"'])
}

if (isMainThread) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
} else {
  const game = loadGame(workerData as string)
  parentPort!.on('message', async ({ i, job }: { i: number; job: Job }) => parentPort!.postMessage({ i, result: work(await game, job) }))
}
