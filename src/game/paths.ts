import { CASES, SHEETS } from './levels.ts'
import type { GameLevel } from './levels.ts'

/** Onde ficam as pranchas no endereço do site: /p/embarque. */
export const SHEET_ROOT = '/p/'

/**
 * O endereço de uma folha. As etapas de uma entrevista dividem um só, o da entrevista:
 * elas continuam o mesmo desenho, então não faz sentido chegar direto no meio.
 */
export function pathOf(level: GameLevel): string {
  return SHEET_ROOT + (level.kind === 'case' ? level.case : level.id)
}

/** A folha de um endereço (a primeira etapa, se for uma entrevista), `unknown` se ela não existe, ou `null` se o endereço não é de folha. */
export function levelAt(path: string): GameLevel | 'unknown' | null {
  if (!path.startsWith(SHEET_ROOT)) return null
  const clean = path.replace(/\/+$/, '')
  return SHEETS.find((l) => pathOf(l) === clean) ?? 'unknown'
}

/** As folhas que têm endereço próprio, uma por endereço. */
export const ADDRESSED: GameLevel[] = SHEETS.filter((l) => l.kind !== 'case' || l.id === CASES[l.case][0].id)
