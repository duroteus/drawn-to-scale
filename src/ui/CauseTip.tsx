import type { Cause, Design } from '../engine/types.ts'
import { scopeOf } from '../game/scope.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import { game, levelOf } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { tell } from './causeTip.ts'

/**
 * O que a dica diz sobre as causas de uma peça, cada uma em até quatro partes:
 * o que aconteceu (só no desenho, onde o recado é curto; no laudo a linha já diz),
 * por que isso acontece, o que evitaria, e um aviso quando a saída é uma peça que a
 * prancha não tem.
 */
export function CauseTip({ causes, design, titled = false }: { causes: readonly Cause[]; design: Design; titled?: boolean }) {
  const level = useStore(game, levelOf)
  const t = useT()
  const told = tell(t, causes, design, scopeOf(level, design))
  return told.map(({ why, fix, note }, i) => (
    <p key={i} className="hint__case">
      {titled && <strong>{t.cause(causes[i], design, wordsOf(t, level).requests)}</strong>}
      <span>{why}</span>
      {fix && <span>{fix}</span>}
      {note && <small>{note}</small>}
    </p>
  ))
}
