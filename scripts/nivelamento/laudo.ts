import type { Design } from '../../src/engine/types.ts'
import type { GameLevel } from '../../src/game/levels.ts'
import { adviceFor, difficulty } from './players.ts'
import { failedOnly, note, reportCheck, sampled, tally } from './probes.ts'
import type { Tally } from './probes.ts'
import { Sheet, debt } from './sheet.ts'
import type { Build, Result, Tried } from './sheet.ts'

/**
 * A conferência do laudo: nas montagens reprovadas de uma prancha, o que o laudo diz serve?
 * Cada medida responde uma pergunta da régua de qualidade, sempre do mesmo jeito: faz o que o
 * laudo manda e vê se o ensaio melhora. Só conta; quem julga é quem lê.
 */
export interface LaudoCheck {
  /** Montagens reprovadas conferidas: as que quem lê o laudo achou no caminho. */
  sample: number
  /** 1. Culpa a peça certa? Acusações de falta de força em que a peça, 16 vezes mais forte, não muda nada. */
  blame: Tally
  /** 2. O conselho funciona? Linhas com saída em que nenhuma das saídas melhora o ensaio. */
  lines: Tally
  /** 2. Saídas sugeridas, uma a uma, que não melhoram. */
  ways: Tally
  /** 2. Saídas que melhoram, mas tiram do orçamento uma montagem que cabia nele. */
  pricey: Tally
  /** 3. A primeira linha é a que importa? A primeira não melhora nada, e uma das seguintes melhora. */
  first: Tally
  /** 4. Deixa sem saída? Nenhuma saída de nenhuma linha melhora. */
  deadEnds: Tally
  /** 4. Nenhuma linha sugere nada que dê pra fazer na prancha. */
  noClue: Tally
  /** 4. Reprovou só no custo, e o laudo não aponta nenhuma peça que não ajudou. */
  budgetOnly: Tally
  /** 5. Os números batem? As linhas mostradas somam menos da metade do que se perdeu. */
  hidden: Tally
  /** 5. A linha diz "recusou N" e a peça, na folha, mostra pelo menos o dobro. */
  counts: Tally
  /** A peça apontada como sobra faz falta: sem ela o ensaio piora. */
  useless: Tally
  /** Três reprovadas pra ler no lugar do jogador: do começo, do meio e do fim do caminho. */
  toRead: Build[]
}

/** Quanto falta pra aprovar, sem contar o custo: é o que o conselho do laudo tenta diminuir. */
const short = (result: Result): number => debt(result, false)
const EPS = 1e-9

export function laudoCheck(sheet: Sheet, failing: Tried[], limit: number): LaudoCheck {
  const { game } = sheet
  // Muito acima do orçamento ninguém está mais olhando o laudo: está cortando custo.
  const sample = sampled(failing.filter(({ result }) => result.cost <= sheet.budget * 1.3), limit)
  const base = reportCheck(sheet, failing, limit)
  const blame = tally()
  for (const a of base.accusations) {
    blame.of += a.accused
    blame.count += a.innocent
    if (a.innocent && a.example) blame.example ??= a.example.build
  }
  const out: LaudoCheck = {
    sample: sample.length,
    blame,
    lines: tally(),
    ways: tally(),
    pricey: tally(),
    first: tally(),
    deadEnds: base.deadEnds,
    noClue: tally(),
    budgetOnly: tally(),
    hidden: tally(),
    counts: tally(),
    useless: tally(),
    toRead: [...new Set([0, Math.floor((sample.length - 1) / 2), sample.length - 1])].filter((i) => i >= 0 && i < sample.length).map((i) => sample[i].build),
  }

  for (const { build, result } of sample) {
    const design = sheet.toDesign(build)
    const run = game.runTest(design, sheet.level)
    // Compara sempre com a mesma peça caindo: senão a troca mudaria também o acidente.
    const victim = sheet.victimOf(design, run)
    const level: GameLevel = victim ? sheet.aimedAt(victim) : sheet.level
    const before = sheet.read(run, design)
    const again = (next: Design): Result => sheet.read(game.runTest(next, level), next)
    const onlyCost = failedOnly(result, 'budget')

    if (onlyCost) {
      note(out.budgetOnly, result.useless.length === 0, build)
      continue
    }

    // Cada linha mostrada, com as saídas que o conselho dela sugere e o quanto cada uma aproxima da aprovação.
    const lines = result.shown.map(({ cause }) =>
      adviceFor(sheet, build, cause).map((options) => {
        const tried = options.map((next) => again(sheet.toDesign(next)))
        const gain = Math.max(...tried.map((after) => short(before) - short(after)))
        // A saída estoura: a montagem cabia no orçamento, e toda opção que melhora deixa de caber.
        const helping = tried.filter((after) => short(before) - short(after) > EPS)
        return { gain, pricey: result.cost <= sheet.budget && helping.length > 0 && helping.every((after) => after.cost > sheet.budget) }
      }),
    )
    note(out.noClue, result.shown.length > 0 && lines.every((ways) => ways.length === 0), build)
    for (const ways of lines) {
      if (!ways.length) continue
      note(out.lines, !ways.some((w) => w.gain > EPS), build)
      for (const w of ways) {
        note(out.ways, w.gain <= EPS, build)
        note(out.pricey, w.pricey, build)
      }
    }
    // A primeira linha é a que o jogador lê primeiro: se ela não tem saída que melhore (ou não
    // tem saída nenhuma) e uma das de baixo tem, o laudo abriu pelo que não era o caso.
    const best = lines.map((ways) => Math.max(0, ...ways.map((w) => w.gain)))
    if (best.length > 1) note(out.first, best[0] <= EPS && best.slice(1).some((gain) => gain > EPS), build)

    // Os números: quanto do que se perdeu aparece nas linhas, e se o "recusou N" bate com o que a peça mostra.
    const all = result.causes.reduce((sum, c) => sum + c.count, 0)
    if (all > 0) note(out.hidden, result.shown.reduce((sum, line) => sum + line.total, 0) < all / 2, build)
    for (const { cause } of result.shown) {
      // As linhas que dizem "recusou N": por vagas cheias ou por memória cheia.
      if (cause.reason !== 'overload' && cause.reason !== 'memory') continue
      const refused = run.stats[cause.node].rejected
      note(out.counts, refused >= cause.count * 2 && refused - cause.count >= 3, build)
    }

    // A peça apontada como sobra: tirando ela, o ensaio não pode ficar mais longe de aprovar.
    for (const kind of new Set(result.useless)) {
      const count = (list: Build) => list.filter((p) => p.kind === kind).length
      const without = sheet.moves(build).filter((next) => next.length === build.length - 1 && count(next) === count(build) - 1)
      if (without.length) note(out.useless, !without.some((next) => short(again(sheet.toDesign(next))) <= short(before) + EPS), build)
    }
  }
  return out
}

/** A conferência do laudo de uma prancha, com as reprovadas que quem lê o laudo acha no caminho. */
export function laudoOf(sheet: Sheet, games: number, limit: number): LaudoCheck {
  return laudoCheck(sheet, difficulty(sheet, 'laudo', games).failures, limit)
}
