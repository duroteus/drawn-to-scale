import type { Cause, Design } from '../engine/types.ts'
import { scopeOf } from '../game/scope.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import { game, levelOf } from '../state/game.ts'
import { useStore } from '../state/store.ts'

/**
 * O que a dica diz sobre uma causa, em até quatro partes:
 * o que aconteceu (só no desenho, onde o recado é curto; no laudo a linha já diz),
 * por que isso acontece, o que evitaria, e um aviso quando a saída é uma peça que a
 * prancha não tem.
 */
export function CauseTip({ cause, design, titled = false }: { cause: Cause; design: Design; titled?: boolean }) {
  const level = useStore(game, levelOf)
  const t = useT()
  const scope = scopeOf(level, design)
  const { fix, note } = t.advise(cause, design, scope)
  return (
    <p className="hint__case">
      {titled && <strong>{t.cause(cause, design, wordsOf(t, level).requests)}</strong>}
      <span>{t.explain(cause, design, scope)}</span>
      {fix && <span>{fix}</span>}
      {note && <small>{note}</small>}
    </p>
  )
}
