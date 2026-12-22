import type { Cause, Design } from '../engine/types.ts'
import type { Scope } from '../game/scope.ts'
import type { Messages } from '../i18n/types.ts'

/** O que a dica diz sobre uma causa: por que acontece, o que evitaria, e o aviso de que falta a peça. */
export interface Telling {
  why: string
  fix: string
  note: string
}

/**
 * O texto de cada causa de uma peça, na ordem em que a dica mostra. O vizinho com folga e a
 * repetição são da peça, não da causa: contados uma vez, valem pras seguintes. O conselho que
 * já apareceu também não se repete.
 */
export function tell(t: Messages, causes: readonly Cause[], design: Design, scope: Scope): Telling[] {
  return causes.map((cause, i) => {
    const before = causes.slice(0, i)
    const fresh: Cause = {
      ...cause,
      spare: before.some((c) => c.spare !== undefined) ? undefined : cause.spare,
      waste: before.some((c) => c.waste) ? undefined : cause.waste,
    }
    const advice = t.advise(cause, design, scope)
    const known = advice.fix !== '' && before.some((c) => t.advise(c, design, scope).fix === advice.fix)
    return { why: t.explain(fresh, design, scope), ...(known ? { fix: t.report.sameWay, note: '' } : advice) }
  })
}
