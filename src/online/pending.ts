import type { Design } from '../engine/types.ts'
import { SHEETS } from '../game/levels.ts'
import { fingerprint, levelVersion, scoreDesign } from '../game/score.ts'

/**
 * O que falta levar pra galeria.
 *
 * Ao entrar, o jogo manda pra galeria as soluções aprovadas que a conta ainda não tem: as
 * feitas como visitante, ou em outro aparelho. Sem lembrar o que já foi, ele mandava tudo
 * de novo a cada visita, um envio por folha aprovada. O servidor aceita poucos envios por
 * minuto, então quem tinha aprovado muitas folhas esbarrava no limite só de abrir o jogo,
 * e a solução que aprovasse em seguida era recusada. Também ia junto o desenho de uma
 * versão antiga da folha, que o servidor recusa.
 *
 * A marca de um envio é a versão da folha junto com o desenho. Se a folha muda, ou se o
 * jogador acha uma solução melhor, a marca muda e o envio volta a valer.
 */

/** Quantas soluções guardadas vão de uma vez. O resto vai na próxima visita. */
export const AT_ONCE = 5

export interface Pending {
  levelId: string
  design: Design
  mark: string
}

/** A marca de uma solução: a versão da folha e o desenho. `null` se a folha não existe mais. */
export function markOf(levelId: string, design: Design): string | null {
  const level = SHEETS.find((l) => l.id === levelId)
  if (!level) return null
  try {
    return `${levelVersion(level)}:${fingerprint(design)}`
  } catch {
    // Desenho guardado num formato que não dá pra ler: não há o que mandar.
    return null
  }
}

/**
 * Separa as melhores soluções guardadas em duas: as que ainda têm que ir pra galeria
 * (`send`, no máximo `AT_ONCE`) e as que não adianta mandar (`drop`), porque o desenho não
 * vale mais pra folha de hoje ou não passa mais nela. `done` diz o que já foi resolvido
 * antes, folha por folha, pela marca do envio.
 */
export function pendingOf(bests: [levelId: string, design: Design][], done: Record<string, string>): { send: Pending[]; drop: Pending[] } {
  const send: Pending[] = []
  const drop: Pending[] = []
  for (const [levelId, design] of bests) {
    const mark = markOf(levelId, design)
    if (!mark || done[levelId] === mark) continue
    // A leva desta visita já está cheia: as outras esperam a próxima, sem nem rodar o ensaio.
    if (send.length >= AT_ONCE) continue
    if (scoreDesign(levelId, design)?.passed) send.push({ levelId, design, mark })
    else drop.push({ levelId, design, mark })
  }
  return { send, drop }
}
