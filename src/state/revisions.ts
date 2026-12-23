import type { Measure } from '../i18n/types.ts'
import type { Progress, Revision } from './game.ts'

/** Uma linha da lista de revisões da prancha. */
export interface RevisionRow {
  /** `null`: a melhor aprovação, de uma revisão que não se sabe o número. */
  n: number | null
  passed: boolean
  main: Measure | null
  cost: number
  /** Modo avançado: a nota, quando se sabe. */
  points: number | null
  /** É a melhor aprovação da prancha. */
  best: boolean
  /** O que pedir a `openRevision` pra pôr este desenho na folha. `null`: ele não ficou guardado. */
  open: number | 'best' | null
}

/**
 * As linhas da lista: as últimas revisões, com a melhor aprovação marcada. Se ela é mais
 * antiga que as revisões guardadas, entra em primeiro, numa linha própria: o desenho dela
 * fica sempre guardado, mesmo depois de a revisão sair da lista.
 */
export function revisionRows(list: Revision[], progress: Progress | undefined): RevisionRow[] {
  const rows: RevisionRow[] = list.map((r) => ({ n: r.n, passed: r.passed, main: r.main, cost: r.cost, points: r.points ?? null, best: false, open: r.design ? r.n : null }))
  if (!progress?.passed || progress.bestCost == null) return rows

  // Sem o número guardado (progresso antigo, ou vindo de outro aparelho), vale a primeira
  // aprovação com o mesmo resultado: é ela que o jogo guardou como melhor.
  const same = (r: RevisionRow) =>
    r.passed && r.cost === progress.bestCost && (progress.bestPoints == null || r.points === progress.bestPoints)
  const hit = progress.bestRev != null ? rows.find((r) => r.n === progress.bestRev) : rows.find(same)
  if (hit) {
    hit.best = true
    if (hit.open === null && progress.best) hit.open = 'best'
    return rows
  }
  return [
    {
      n: progress.bestRev ?? null,
      passed: true,
      main: progress.bestSuccess != null ? { type: 'success', value: progress.bestSuccess } : null,
      cost: progress.bestCost,
      points: progress.bestPoints ?? null,
      best: true,
      open: progress.best ? 'best' : null,
    },
    ...rows,
  ]
}
