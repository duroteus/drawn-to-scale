import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { GameLevel } from '../../src/game/levels.ts'
import { HOME, loadGame, requestsOf } from './game.ts'
import type { Game } from './game.ts'
import { difficulty } from './players.ts'
import { drawBuilds } from './probes.ts'
import { Sheet } from './sheet.ts'
import type { Build } from './sheet.ts'

export interface Change {
  id: string
  /** O que está diferente. Vazio quando a prancha é a mesma. */
  why: string[]
}

/** O jogo como ele era numa versão do git. */
async function gameAt(root: string, version: string): Promise<Game> {
  const dir = mkdtempSync(join(tmpdir(), 'nivelamento-'))
  try {
    const files = execFileSync('git', ['-C', root, 'archive', version, 'src', 'package.json'], { maxBuffer: 2 ** 29, stdio: ['ignore', 'pipe', 'ignore'] })
    execFileSync('tar', ['-xf', '-', '-C', dir], { input: files })
    // O jogo importa bibliotecas (o estado usa o React): a cópia da versão antiga acha elas pelas desta pasta.
    const libraries = [join(root, 'node_modules'), join(HOME, 'node_modules')].find((path) => existsSync(path))
    if (libraries) symlinkSync(libraries, join(dir, 'node_modules'))
    return await loadGame(dir)
  } catch (cause) {
    throw new Error(`Não deu pra ler a versão "${version}" no git de ${root}. Diga quais pranchas quer, ou "todas".`, { cause })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Montagens de todo tipo: a folha vazia, a referência, as que aparecem jogando e umas sorteadas. */
function samples(sheet: Sheet): Build[] {
  difficulty(sheet, 'laudo', 4)
  const played = [...sheet.seen.values()].map((t) => t.build).slice(0, 25)
  return [sheet.start, sheet.fromDesign(sheet.game.solve(sheet.level)), ...played, ...drawBuilds(sheet, 15)]
}

/** O que o jogador vê no fim de um ensaio: os números, e o laudo nos dois idiomas. */
function seenBy(sheet: Sheet, build: Build): { numbers: string; report: string } {
  const { game, level } = sheet
  const design = sheet.toDesign(build)
  const { causes: _all, shown, useless: _useless, ...numbers } = sheet.read(game.runTest(design, level), design)
  const scope = game.scopeOf(level, design)
  const texts = [game.pt, game.en].flatMap((t) => shown.map(({ cause: c }) => [t.cause(c, design, requestsOf(t, level)), t.explain(c, design, scope), t.advise(c, design, scope)]))
  return { numbers: JSON.stringify(numbers), report: JSON.stringify(texts) }
}

const textsOf = (game: Game, level: GameLevel): string =>
  JSON.stringify([game.pt, game.en].map((t) => [t.levels[level.id], level.kind === 'case' ? t.cases[level.case] : null, level.kind === 'advanced' ? t.advanced[level.id] : null]))

/** O que mudou nesta prancha de um jogo pro outro. */
export function differences(game: Game, level: GameLevel, old: Game): string[] {
  const before = old.SHEETS.find((l) => l.id === level.id)
  if (!before) return ['prancha nova']
  const why: string[] = []
  if (JSON.stringify(level) !== JSON.stringify(before)) why.push('os dados')
  else if (game.levelVersion(level) !== old.levelVersion(before)) why.push('os números das peças')
  if (textsOf(game, level) !== textsOf(old, before)) why.push('os textos')
  // Com os mesmos dados, o mesmo desenho tem que dar no mesmo: se não dá, mudou o motor ou o laudo.
  if (JSON.stringify(level) === JSON.stringify(before)) {
    const [now, then] = [new Sheet(game, level), new Sheet(old, before)]
    const pairs = samples(now).map((build) => [seenBy(now, build), seenBy(then, build)])
    if (pairs.some(([a, b]) => a.numbers !== b.numbers)) why.push('o resultado do mesmo desenho')
    if (pairs.some(([a, b]) => a.report !== b.report)) why.push('o laudo')
  }
  return why
}

/** Compara cada prancha com a de uma versão do git: os dados, os textos e o que um mesmo desenho dá. */
export async function changes(game: Game, version: string): Promise<Change[]> {
  const old = await gameAt(game.root, version)
  return game.SHEETS.map((level) => ({ id: level.id, why: differences(game, level, old) }))
}
